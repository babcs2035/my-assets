# syntax=docker/dockerfile:1

# ==============================================================================
# Base Stage
# ==============================================================================
FROM node:24.24.0-slim AS base
ARG TARGETARCH
ARG PNPM_VERSION=12.31.0
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME/bin:$PNPM_HOME:$PATH"
ENV PNPM_CONFIG_NODE_LINKER=hoisted
RUN <<'SH'
set -eu
case "$TARGETARCH" in
  amd64) pnpm_arch=x64; digest=d944b01e5fd762fef32b70e8ffcfbf52ff59d3c4d68f3c0b0122a4d24ca07c6a ;;
  arm64) pnpm_arch=arm64; digest=5bc2b54b4840527a9490445953c73c15613042f90a17a046aa80d01ea7677327 ;;
  *) exit 1 ;;
esac
node --input-type=module - "https://github.com/pnpm/pnpm/releases/download/v$PNPM_VERSION/pnpm-linux-$pnpm_arch.tar.gz" <<'JS'
import { writeFileSync } from "node:fs";

const response = await fetch(process.argv[2]);
if (!response.ok) throw new Error(`pnpm download failed: ${response.status}`);
writeFileSync("/tmp/pnpm.tar.gz", Buffer.from(await response.arrayBuffer()));
JS
printf '%s  /tmp/pnpm.tar.gz\n' "$digest" | sha256sum -c -
mkdir -p "$PNPM_HOME"
tar -xzf /tmp/pnpm.tar.gz -C "$PNPM_HOME"
rm /tmp/pnpm.tar.gz
SH
WORKDIR /app

# ==============================================================================
# Stage 1: Install dependencies
# ==============================================================================
FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store HUSKY=0 pnpm install --frozen-lockfile

# ==============================================================================
# Stage 2: Development and application build
# ==============================================================================
FROM deps AS development
# 手動同期でも本番と同じ Chromium を使う．任意のホスト UID から読み込める場所に置く．
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
RUN pnpm exec playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*
# pnpm のキャッシュに別の OpenSSL 向けのエンジンがある場合も，実行環境用のエンジンを用意する．
RUN pnpm exec prisma --version
# prisma generate は開発コンテナでホストと同じ UID を使う．
RUN mkdir -m 1777 /app/node_modules/.prisma

FROM development AS build-cache
ARG DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"
ENV DATABASE_URL=${DATABASE_URL}
WORKDIR /app
COPY . .

# Build Next.js application
RUN --mount=type=cache,id=nextjs,target=/app/.next/cache pnpm build

# ==============================================================================
# Stage 3: Production runner
# ==============================================================================
FROM base AS runner

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV TZ=Asia/Tokyo
ENV PLAYWRIGHT_BROWSERS_PATH=/home/nextjs/.cache/ms-playwright
ENV PATH="/app/node_modules/.bin:$PATH"

RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs nextjs

# 層の順序: lockfile が変わったときだけ変わる層を先に，commit ごとに変わるアプリの成果物を後に置く．
# ソースだけの変更では，QEMU で遅い arm64 の apt-get と install-deps の層もキャッシュから読める．

# node_modules for the prisma CLI (migrate deploy), tsx (seed), and the prisma/config imports of prisma.config.ts.
# Taken from development, which comes before COPY . ., so the layer is reused until the lockfile changes
COPY --from=development --chown=nextjs:nodejs /app/node_modules ./node_modules
# Copy Playwright binaries
COPY --from=development --chown=nextjs:nodejs /opt/playwright /home/nextjs/.cache/ms-playwright

# ロックファイルと同じ Playwright で Chromium のシステム依存関係を入れる．
RUN apt-get update && apt-get install -y tzdata openssl \
    && ./node_modules/.bin/playwright install-deps chromium \
    && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

# Setup permissions
# The COPY --chown above already gave the files to nextjs. Only fix directories created as root
# (WORKDIR, .cache, and the parents COPY made for the Playwright cache); chown -R would duplicate ~2 GB of layers
RUN mkdir -p .cache \
    && chown nextjs:nodejs /app /app/.cache /home/nextjs /home/nextjs/.cache

# Copy standalone build. Its traced node_modules files are the same files as above
COPY --from=build-cache --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build-cache --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build-cache --chown=nextjs:nodejs /app/public ./public
COPY --from=build-cache --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=build-cache --chown=nextjs:nodejs /app/prisma.config.ts ./
# prisma generate in pnpm build writes only node_modules/.prisma; seed needs the whole generated client
COPY --from=build-cache --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma

# Switch to non-root user
USER nextjs

EXPOSE 3000

CMD ["/bin/sh", "-c", "prisma migrate deploy 2>&1 && tsx prisma/seed.ts && exec node server.js"]
