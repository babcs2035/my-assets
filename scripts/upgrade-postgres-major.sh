#!/usr/bin/env bash
# Moves the data of the my-assets database from PostgreSQL 16 to 18 by dump and restore,
# keeping the name of the Docker volume.
#
# Usage (in the directory that holds docker-compose.yml, before deploying the 18 image):
#   bash scripts/upgrade-postgres-major.sh
#
# The script stops the app, dumps the running 16 database, copies the whole volume to
# <volume>_pg16_backup, initializes PostgreSQL 18 in the emptied volume, restores the dump,
# and compares the row count of every table. It never deletes the backup volume or the dump.
# After it succeeds, start the stack with the compose file that uses the 18 image.
#
# Environment variables (defaults match docker-compose*.yml):
#   DB_CONTAINER   container of the running PostgreSQL 16 (my-assets-db)
#   APP_CONTAINER  app container to stop before the dump (my-assets-app; skipped if absent)
#   BACKUP_DIR     directory for the dump and row counts (data/backups)
set -euo pipefail

OLD_IMAGE="postgres:16.16-alpine"
NEW_IMAGE="postgres:18.7-alpine"
OLD_MAJOR="16"
# The 16 image keeps PGDATA at the volume root; the 18 image mounts the volume one level up
# and keeps PGDATA in 18/docker, which is what the compose files mount from now on
OLD_MOUNT="/var/lib/postgresql/data"
NEW_MOUNT="/var/lib/postgresql"

DB_CONTAINER="${DB_CONTAINER:-my-assets-db}"
APP_CONTAINER="${APP_CONTAINER:-my-assets-app}"
BACKUP_DIR="${BACKUP_DIR:-data/backups}"
UPGRADE_CONTAINER="${DB_CONTAINER}-pg18-upgrade"
READY_TIMEOUT_SECONDS=120

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# Prints the exact row count of every table in the public schema, one "table|count" per line.
# count(*) per table instead of pg_class.reltuples, which is only an estimate
count_rows() {
  local container="$1"
  docker exec -i "$container" sh -c 'psql -X -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT table_name || '|' || (xpath('/row/c/text()',
  query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;
SQL
}

# Waits until the server in the container accepts connections after its first-start initialization.
# pg_isready alone is not enough: the entrypoint runs a temporary server during initdb
wait_until_ready() {
  local container="$1"
  for _ in $(seq 1 "$READY_TIMEOUT_SECONDS"); do
    # Process substitution instead of a pipe: under pipefail, grep -q exiting early can fail docker logs with SIGPIPE
    if grep -q 'PostgreSQL init process complete' < <(docker logs "$container" 2>&1) \
      && docker exec "$container" sh -c 'pg_isready -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"'; then
      return 0
    fi
    if [ "$(docker inspect --format '{{.State.Running}}' "$container")" != "true" ]; then
      docker logs --tail 30 "$container" >&2
      fail "$container stopped during initialization."
    fi
    sleep 1
  done
  fail "$container did not become ready in ${READY_TIMEOUT_SECONDS}s."
}

# Printed when the script exits with an error after the volume is emptied, so the operator can put 16 back
print_rollback_on_failure() {
  local status=$?
  [ "$status" -eq 0 ] && return 0
  cat >&2 <<EOF

The upgrade did not finish. The PostgreSQL 16 data is untouched in volume ${BACKUP_VOLUME:-?}
and in ${DUMP_PATH:-the dump}. To go back to 16:
  docker rm -f ${UPGRADE_CONTAINER}
  docker run --rm -v ${VOLUME:-?}:/to -v ${BACKUP_VOLUME:-?}:/from:ro ${OLD_IMAGE} sh -c 'find /to -mindepth 1 -delete && cp -a /from/. /to/'
  docker start ${DB_CONTAINER}
  docker start ${APP_CONTAINER}
EOF
  return "$status"
}

# ------------------------------------------------------------------------------
# Preconditions
# ------------------------------------------------------------------------------
[ "$(docker inspect --format '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null)" = "true" ] \
  || fail "$DB_CONTAINER is not running. Start the PostgreSQL 16 database first."

VOLUME="$(docker inspect --format "{{range .Mounts}}{{if eq .Destination \"$OLD_MOUNT\"}}{{.Name}}{{end}}{{end}}" "$DB_CONTAINER")"
[ -n "$VOLUME" ] || fail "$DB_CONTAINER has no volume at $OLD_MOUNT. Is it already on PostgreSQL 18?"
BACKUP_VOLUME="${VOLUME}_pg${OLD_MAJOR}_backup"

server_major="$(docker exec "$DB_CONTAINER" sh -c 'cat "$PGDATA/PG_VERSION"')"
[ "$server_major" = "$OLD_MAJOR" ] || fail "$DB_CONTAINER runs PostgreSQL $server_major, expected $OLD_MAJOR."

if docker volume inspect "$BACKUP_VOLUME" >/dev/null 2>&1; then
  fail "Volume $BACKUP_VOLUME already exists. Check whether an earlier upgrade ran before removing it."
fi
if docker container inspect "$UPGRADE_CONTAINER" >/dev/null 2>&1; then
  fail "Container $UPGRADE_CONTAINER already exists from an earlier run. Remove it first."
fi

# Read the credentials from the running container, so they match the data and never pass through a file or the log
POSTGRES_USER="$(docker exec "$DB_CONTAINER" printenv POSTGRES_USER)"
POSTGRES_DB="$(docker exec "$DB_CONTAINER" printenv POSTGRES_DB)"
POSTGRES_PASSWORD="$(docker exec "$DB_CONTAINER" printenv POSTGRES_PASSWORD)"
DB_TZ="$(docker exec "$DB_CONTAINER" printenv TZ || echo Asia/Tokyo)"
export POSTGRES_USER POSTGRES_DB POSTGRES_PASSWORD

log "Volume: $VOLUME (PostgreSQL $server_major). Backup volume: $BACKUP_VOLUME"
docker pull -q "$NEW_IMAGE" >/dev/null

# ------------------------------------------------------------------------------
# 1. Stop the app and dump the 16 database
# ------------------------------------------------------------------------------
if [ "$(docker inspect --format '{{.State.Running}}' "$APP_CONTAINER" 2>/dev/null)" = "true" ]; then
  log "Stopping $APP_CONTAINER so no write lands after the dump..."
  docker stop "$APP_CONTAINER" >/dev/null
fi

# The dump holds transaction data: the directory is 0700 and umask 077 makes the files 0600
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
DUMP_PATH="$BACKUP_DIR/my-assets-pg${OLD_MAJOR}-upgrade-$stamp.dump"
COUNTS_BEFORE="$BACKUP_DIR/my-assets-pg${OLD_MAJOR}-upgrade-$stamp.counts-before.txt"
COUNTS_AFTER="$BACKUP_DIR/my-assets-pg${OLD_MAJOR}-upgrade-$stamp.counts-after.txt"

log "Counting rows and dumping the database to $DUMP_PATH..."
(umask 077 && count_rows "$DB_CONTAINER" > "$COUNTS_BEFORE")
(umask 077 && docker exec "$DB_CONTAINER" sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$DUMP_PATH.tmp")
mv "$DUMP_PATH.tmp" "$DUMP_PATH"
# Reading the table of contents back catches a truncated archive before any data is touched
docker exec -i "$DB_CONTAINER" pg_restore --list < "$DUMP_PATH" > /dev/null
log "Dumped $(wc -l < "$COUNTS_BEFORE" | tr -d ' ') tables."

# ------------------------------------------------------------------------------
# 2. Copy the whole 16 volume to the backup volume and verify the copy
# ------------------------------------------------------------------------------
log "Stopping $DB_CONTAINER..."
docker stop "$DB_CONTAINER" >/dev/null

log "Copying $VOLUME to $BACKUP_VOLUME..."
docker volume create "$BACKUP_VOLUME" >/dev/null
docker run --rm --network none -v "$VOLUME:/from:ro" -v "$BACKUP_VOLUME:/to" "$OLD_IMAGE" \
  sh -c 'cp -a /from/. /to/'
# Compare a checksum of every file, so the volume is emptied only after an exact copy exists
docker run --rm --network none -v "$VOLUME:/from:ro" -v "$BACKUP_VOLUME:/to:ro" "$OLD_IMAGE" sh -ec '
  (cd /from && find . -type f -exec md5sum {} + | sort) > /tmp/from.md5
  (cd /to && find . -type f -exec md5sum {} + | sort) > /tmp/to.md5
  cmp -s /tmp/from.md5 /tmp/to.md5
  test -s /tmp/from.md5
' || fail "The copy in $BACKUP_VOLUME differs from $VOLUME. Nothing was deleted; start $DB_CONTAINER and $APP_CONTAINER again."
log "Backup volume verified."

# ------------------------------------------------------------------------------
# 3. Re-create the volume contents as PostgreSQL 18 and restore the dump
# ------------------------------------------------------------------------------
trap print_rollback_on_failure EXIT

log "Emptying $VOLUME and initializing PostgreSQL 18..."
docker run --rm --network none -v "$VOLUME:/v" "$OLD_IMAGE" find /v -mindepth 1 -delete
# No network: the restore runs through the container's Unix socket
docker run -d --name "$UPGRADE_CONTAINER" --network none \
  -e POSTGRES_USER -e POSTGRES_PASSWORD -e POSTGRES_DB -e TZ="$DB_TZ" \
  -v "$VOLUME:$NEW_MOUNT" "$NEW_IMAGE" >/dev/null
wait_until_ready "$UPGRADE_CONTAINER"

log "Restoring the dump..."
# initdb already created the empty database and the role that owns the objects.
# --single-transaction leaves nothing behind if any statement fails
docker exec -i "$UPGRADE_CONTAINER" sh -c \
  'pg_restore --exit-on-error --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$DUMP_PATH"
# pg_restore does not carry planner statistics from a 16 dump
docker exec "$UPGRADE_CONTAINER" sh -c 'vacuumdb --analyze-only --quiet -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

# ------------------------------------------------------------------------------
# 4. Compare the row counts
# ------------------------------------------------------------------------------
(umask 077 && count_rows "$UPGRADE_CONTAINER" > "$COUNTS_AFTER")
if ! diff -u "$COUNTS_BEFORE" "$COUNTS_AFTER" >&2; then
  fail "Row counts differ after the restore (see the diff above)."
fi
new_version="$(docker exec "$UPGRADE_CONTAINER" sh -c 'psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SHOW server_version"')"

docker stop "$UPGRADE_CONTAINER" >/dev/null
docker rm "$UPGRADE_CONTAINER" >/dev/null
trap - EXIT

log "Done: PostgreSQL $new_version holds the same row counts in all $(wc -l < "$COUNTS_AFTER" | tr -d ' ') tables."
cat <<EOF

Next steps:
  - Start the stack with the compose file that mounts $VOLUME at $NEW_MOUNT with $NEW_IMAGE.
    $DB_CONTAINER still has the 16 definition, so compose re-creates it.
  - Keep $BACKUP_VOLUME and $DUMP_PATH until the app has run on 18 for a while; then remove them by hand:
      docker volume rm $BACKUP_VOLUME
EOF
