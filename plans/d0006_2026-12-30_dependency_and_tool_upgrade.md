# 依存パッケージ，ツール，PostgreSQL の更新（2026-12-30）

`facbdc8` 時点から，Node.js，pnpm，依存パッケージ，GitHub Actions，PostgreSQL を最新の安定版へ上げた作業の記録．
上げたもの，据え置いたもの，作業中にわかった問題をまとめる．

## 結果

| commit | 内容 |
| :--- | :--- |
| `f89ef46` | Next.js 16.4.6 → 16.5.3．`error.tsx` と `global-error.tsx` は pino をやめて `console.error` を使う（UPG-5） |
| `355f3b6` | TypeScript 7.0.2 → 7.1.2 |
| `ce3ca3b` | Radix UI 一式，Biome 2.6.12，Playwright 1.66.1，lucide-react，recharts，vite などのパッチ版とマイナー版．`biome.json` の `$schema` と `tailwind-merge` の override の下限を合わせた |
| `d59155a` | Node.js 24.22.3 → 26.15.1（Active LTS）．`node:26.15.1-slim` は Debian 13（trixie）．後に `b057843` で 24.24.0 にした（UPG-9） |
| `0024a79` | pnpm 12.23.0 → 12.31.0（`package.json`，`mise.toml`，`Dockerfile` の版と digest） |
| `828e4cc` | `jdx/mise-action` v5.3.0 → v5.8.0．他の Actions と binfmt はすでに最新 |
| `7d6a1f6` | PostgreSQL 16.16 → 18.7．移行スクリプト，デプロイの安全装置，README の手順 |

据え置いたもの（ユーザーの決定）:
- Prisma 7.9.1．理由は UPG-6 を参照．
- Prisma 8．8 は CLI のリポジトリから別の製品になり，`@prisma/client` の 8 系の安定版もないので，移行は別の計画で扱う．

本番（ktak-dev）の DB は 2026-12-30 21:13 JST に 18.7 へ移した．退避した `my-assets_postgres_data_pg16_backup` と `data/backups/my-assets-pg16-upgrade-20261230-211328.dump` は残してある．

## 確認したこと

- Node 26.15.1 で次が通る: `pnpm install --frozen-lockfile`，`prisma generate`，`biome ci ./src`，`tsc --noEmit`，`pnpm test`（125 件），`pnpm build`．lockfile の全 `engines` の範囲（40 種類）が 26.15.1 を含む．
- lockfile の `snapshots:` を `facbdc8` と比べ，メジャー版が下がった依存の組がない（d0003 の UPG-2 と同じ確認）．
- 開発機（arm64）で `docker build` が通る．イメージは Node v26.15.1，Debian 13，Prisma 7.9.1，Playwright の Chromium を含む．
- 使い捨ての 16 の DB（マイグレーション 20 件，seed，取引 50,000 件）に移行スクリプトを実行し，次を確かめた:
  - 全テーブルの行数と中身の md5，インデックスの数（53），照合順序が 16 と一致する．
  - `prisma migrate status` に未適用のものがなく，`scripts/db-check.ts` で読める．
  - README の切り戻しの手順で 16 に戻る．
  - 退避用の volume がすでにある場合，スクリプトは何も変えずに止まる．
  - デプロイの安全装置は，16 の volume で失敗し，18 の volume で通る．
- 本番での確認:
  - スクリプトの行数の照合が通った．
  - 退避した volume の複製で起動した 16 と比べ，全 16 テーブルの行数と中身の md5 が一致した．
  - デプロイの安全装置が通った．`migrate status` は最新である．app は healthy で，DB を読むページが 200 を返した．
  - 再起動後の app と db のログに ERROR はない．
- まだ確かめていないこと:
  - amd64 のイメージのビルドと，`mise-action` v5.8.0 の動作．どちらも push 後の CI でしか確かめられない．
  - Radix UI などの更新による画面の見た目は確かめていない．

## わかったこと

### UPG-5（High，対応済み）: Next.js 16.5 では Client Component から pino を読むと build が失敗する

- **事実**: `error.tsx` と `global-error.tsx` は `"use client"` で，`@/lib/logger`（`pino-pretty` の worker transport を使う）を import していた．16.5.3 の `next build` は，`/_global-error` の prerender で `unable to determine transport target for "pino-pretty"` を出して失敗する．16.4.6 では通る．
- **対応**: 2 つのファイルは `console.error` を直接呼ぶ．ブラウザの pino（`browser.js`）も `console.error` に出していたので，ブラウザでの出力は変わらない．
- **確認方法**: `pnpm build` が通ること．

### UPG-6（Medium，据え置き）: `prisma` 7.10.x の CLI には provenance がない

- **事実**: `prisma` 7.9.1 は GitHub Actions の OIDC（trusted publishing）で公開され，provenance がある．7.10.0 と 7.10.1 は `prismabot` のトークンで公開され，provenance がない．`@prisma/client` と `@prisma/adapter-pg` の 7.10.1，互換パッケージ `@prisma/prisma7` の 7.10.1 には provenance がある．ただし `@prisma/prisma7` は `prisma@7.10.1` に依存する．
- **影響**: `pnpm-workspace.yaml` の `trustPolicy: no-downgrade` が `High-risk trust downgrade for "prisma@7.10.1"` で拒否する．
- **対応**: 例外を設けず，Prisma の 3 つのパッケージを 7.9.1 に据え置いた．`prisma` の 7 系に provenance のある版が出たら上げる．

### UPG-7（Medium，対応済み）: 18 のイメージは volume の mount 先が変わり，16 のデータでは起動しない

- **事実**: `postgres:18.7-alpine` は `PGDATA=/var/lib/postgresql/18/docker`，`VOLUME /var/lib/postgresql` である．entrypoint は，`/var/lib/postgresql` などに古い `PG_VERSION` を見つけると，初期化せずに `exit 1` する．
- **影響**: image を変えただけの compose でデプロイすると，`docker compose up -d --wait db` が 16 のコンテナを 18 で作り直し，その 18 が起動しないので DB が止まる．
- **対応**: 次の 2 つで防ぐ．
  - デプロイは，`up --wait db` の前に volume の直下の `PG_VERSION` を調べ，あれば止める（`.github/workflows/ci-cd.yml`）．
  - 移行は `scripts/upgrade-postgres-major.sh` で行う（README の「PostgreSQL のメジャー版の更新」）．

### UPG-8（Low）: TypeScript を上げると `prisma generate` をやり直す必要がある

- **事実**: `@prisma/client` は `typescript` を peer dependency に持つので，TypeScript を上げると pnpm のインストール先のパスが変わる．generate するまで，`tsc` は `Module '"@prisma/client"' has no exported member 'PrismaClient'` などを 168 件出す．
- **対応**: CI と `mise run check` は先に `prisma generate` を実行するので，影響は手元の作業だけである．

### その他

- `pnpm add <pkg>@<version>` は範囲指定の `^` を外すので，元の範囲指定の形に戻した．
- `packageManager` を変えた後は，sandbox の中の `pnpm view` も pnpm 本体の取得のためにストアのロックを必要とする．
- 開発機の `my-assets_postgres_data` はまだ 16 のままである．18 の compose ファイルで `mise run dev` を実行する前に，移行スクリプトを実行する必要がある．
- 本番の app のログには，移行の前（2026-12-10〜17）の LLM 分析とスクレイピングの失敗が残っている．今回の変更とは関係ない．

### UPG-9（High，対応済み）: Node 26 は QEMU の arm64 エミュレーションで壊れた結果を返す

- **事実**: self-hosted runner（amd64）で arm64 のイメージを QEMU（`tonistiigi/binfmt` の `qemu-v10.2.3`．安定版の最新）で build すると，Node 26.15.1 の `prisma generate` が `Unable to parse JSON` で失敗する．JSON が切れる位置は実行ごとに違い，3 回とも失敗した．同じマシンと QEMU で `node:24.22.3-slim` にすると 3 回とも成功した．V8 のフラグ（`--liftoff-only`，`--no-liftoff`，`--no-opt`，`--no-sparkplug --no-maglev`，`--single-threaded` など）では直らなかった．GitHub のホスト型 runner の QEMU と Node 24 の組み合わせでは，これまで問題なく build できていた．
- **影響**: build が失敗する．壊れる位置が毎回違うので，他の build の成果物が気づかれないまま壊れるおそれもある．
- **対応**: `b057843` で Node.js 24.24.0（24 系の最新．Maintenance LTS で 2028-04-30 まで）に戻した．`node:24.24.0-slim` は Debian 12 である．runner で amd64 と arm64 の build が通り，ローカルでも検査，テスト，`next build` が通る．
- **Node 26 に上げる条件**: arm64 を QEMU なしで build できるようになること（arm64 のネイティブの builder），または QEMU か Node の修正で上の再現の手順が通るようになること．
