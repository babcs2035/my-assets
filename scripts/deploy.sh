#!/usr/bin/env bash
# Deploys my-assets on the deploy host. The deploy job of .github/workflows/ci-cd.yml uploads
# docker-compose.production.yml and scripts/ to DEPLOY_TARGET and runs this script there over SSH.
#
# Usage (in DEPLOY_TARGET; .env must hold POSTGRES_PASSWORD and OP_SERVICE_ACCOUNT_TOKEN):
#   IMAGE_TAG=<commit SHA> REGISTRY_USER=<user> REGISTRY_TOKEN=<token> bash scripts/deploy.sh
#
# Steps: log in to GHCR, write the 1Password secrets, pull, back up the database, apply the
# migrations, and re-create the app container, waiting until it is healthy.
set -euo pipefail

REGISTRY="ghcr.io"
APP_IMAGE="$REGISTRY/babcs2035/my-assets"
BACKUP_DIR="data/backups"
DEPLOY_BACKUPS_TO_KEEP=10
# The app healthcheck has start_period 120s, and migrate deploy and seed run before the server starts
APP_WAIT_TIMEOUT_SECONDS=240

cd "$(dirname "$0")/.."

: "${IMAGE_TAG:?IMAGE_TAG (commit SHA of the image) is required}"
: "${REGISTRY_USER:?REGISTRY_USER is required}"
: "${REGISTRY_TOKEN:?REGISTRY_TOKEN is required}"
# Keep the tag from the job: .env is sourced below and must not change it
deploy_tag="$IMAGE_TAG"

# ------------------------------------------------------------------------------
# Check the host
# ------------------------------------------------------------------------------
if [ ! -f .env ]; then
  echo ".env is missing in deploy target: $PWD" >&2
  exit 1
fi
# DATABASE_URL is not checked: docker-compose.yml builds it from POSTGRES_*
if [ -z "$(grep '^POSTGRES_PASSWORD=' .env | tail -n1 | cut -d= -f2-)" ]; then
  echo "POSTGRES_PASSWORD is required in deploy .env." >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
. ./.env
set +a
# Run the image built from this commit; latest may already point at another push
export IMAGE_TAG="$deploy_tag"

if [ -z "${OP_SERVICE_ACCOUNT_TOKEN:-}" ]; then
  echo "OP_SERVICE_ACCOUNT_TOKEN is required in deploy .env." >&2
  exit 1
fi
if ! command -v op >/dev/null 2>&1; then
  echo "op command not found on deploy host. Install 1Password CLI on host." >&2
  exit 1
fi

printf '%s' "$REGISTRY_TOKEN" | docker login "$REGISTRY" -u "$REGISTRY_USER" --password-stdin
# A re-run of this script after a successful deploy finds no new compose file, and keeps the current one
if [ -f docker-compose.production.yml ]; then
  mv docker-compose.production.yml docker-compose.yml
fi

# ------------------------------------------------------------------------------
# Secrets and images
# ------------------------------------------------------------------------------
python3 scripts/extract-op-secrets.py
docker compose pull --quiet

# PostgreSQL 16 kept its data at the volume root. The 18 image refuses to start on such a volume,
# and up --wait db below would already have replaced the running 16 container, so stop here instead
if ! docker compose run --rm --no-deps -T --entrypoint sh db -c 'test ! -s /var/lib/postgresql/PG_VERSION'; then
  echo "ERROR: postgres_data still holds PostgreSQL 16 data. Run scripts/upgrade-postgres-major.sh in $PWD first (see README)." >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# Back up the database
# ------------------------------------------------------------------------------
# The postgres_data volume is the only copy of the data, and migrate deploy cannot roll back a failed
# migration. up --wait starts db on the first deploy, re-creates it when its compose definition changed,
# and waits for its healthcheck. The dump holds transaction data: the directory is 0700, the file 0600
echo "Backing up the database..."
docker compose up -d --wait db
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
backup_path="$BACKUP_DIR/my-assets-deploy-$(date +%Y%m%d-%H%M%S)-$(printf '%s' "$IMAGE_TAG" | cut -c1-7).dump"
# -Fc compresses without a pipe, so the exit status is pg_dump's own
if ! (umask 077 && docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$backup_path.tmp"); then
  rm -f "$backup_path.tmp"
  echo "ERROR: Database backup failed. Aborting deploy." >&2
  exit 1
fi
mv "$backup_path.tmp" "$backup_path"
# Keep the newest deploy dumps. Dumps with other names (daily cron, PostgreSQL upgrade) are left alone.
# ls is safe here: this script names the files from a date and a commit SHA, with no spaces
# shellcheck disable=SC2012
ls -1t "$BACKUP_DIR"/my-assets-deploy-*.dump | tail -n +"$((DEPLOY_BACKUPS_TO_KEEP + 1))" | xargs -r rm --
echo "Database backed up to $backup_path."

# ------------------------------------------------------------------------------
# Migrate and start the app
# ------------------------------------------------------------------------------
# Apply the migrations before replacing the app, so a failure leaves the running app in place
echo "Applying database migrations..."
if ! docker compose run --rm app prisma migrate deploy; then
  echo "ERROR: Database migration failed. Aborting deploy." >&2
  exit 1
fi

# --force-recreate: a re-run with the same image must still mount the new op-secrets.json inode.
# --no-deps keeps db as it is; it was already brought up to date above.
# App logs are not printed on failure: they contain transaction data
echo "Starting the app and waiting until it is healthy..."
if ! docker compose up -d --no-deps --force-recreate --remove-orphans \
  --wait --wait-timeout "$APP_WAIT_TIMEOUT_SECONDS" app; then
  echo "my-assets-app did not become healthy. Check docker compose logs app on the host." >&2
  docker compose ps
  exit 1
fi
echo "my-assets-app is healthy: $APP_IMAGE:$IMAGE_TAG"
