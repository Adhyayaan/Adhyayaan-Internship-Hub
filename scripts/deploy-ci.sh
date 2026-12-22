#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd /etc/apps/Adhyayaan-Internship-Hub
previous=${1:?Previous deployed commit required}
[[ "$previous" =~ ^[a-f0-9]{40}$ ]]
target=$(git rev-parse HEAD)
for cmd in pnpm node pg_dump pg_restore rsync curl timeout; do command -v "$cmd" >/dev/null; done
backup_dir="$HOME/adhyayaan-backups"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
state=$(mktemp -d "$backup_dir/.deploy-XXXXXX")
schema_started=0
load_env() {
  set -a
  source /dev/stdin <<< "$(sudo -n cat /etc/adhyayaan/app.env)"
  set +a
  : "${DATABASE_URL:?Missing DATABASE_URL}"
}
schema_dump() (
  load_env
  pg_dump --dbname="$DATABASE_URL" --schema-only --no-password --restrict-key=AdhyayaanSchemaComparison2026
)
build() {
  pnpm install --frozen-lockfile &&
  PORT=5173 BASE_PATH=/ pnpm --filter @workspace/adhyayaan build &&
  pnpm --filter @workspace/api-server build
}
publish() {
  sudo -n install -d -o www-data -g www-data /var/www/demo-v1.adhyayaan.com &&
  sudo -n rsync -a --delete --chown=www-data:www-data artifacts/adhyayaan/dist/public/ /var/www/demo-v1.adhyayaan.com/ &&
  sudo -n systemctl restart adhyayaan.service
}
health() {
  local status
  for attempt in {1..20}; do
    if curl -fsS --max-time 5 http://127.0.0.1:3000/api/healthz >/dev/null; then break; fi
    sleep 3
  done
  sudo -n systemctl is-active --quiet adhyayaan.service &&
  curl -fsS --max-time 10 http://127.0.0.1:3000/api/healthz >/dev/null &&
  curl -fsS --max-time 15 https://demo-v1.adhyayaan.com/ >/dev/null &&
  curl -fsS --max-time 15 https://demo-v1.adhyayaan.com/api/healthz >/dev/null || return 1
  status=$(curl -sS --http1.1 --max-time 15 -o /dev/null -w '%{http_code}' -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Origin: https://demo-v1.adhyayaan.com' https://demo-v1.adhyayaan.com/ws) || return 1
  [[ "$status" = 401 ]]
}
rollback() {
  local rc=$1
  trap - EXIT
  set +e
  echo "Deployment failed ($rc); previous=$previous target=$target" >&2
  if (( schema_started )); then
    if ! schema_dump > "$state/schema.after" || ! cmp -s "$state/schema.before" "$state/schema.after"; then
      echo "Database schema changed or could not be verified. Automatic rollback blocked; manual recovery required. Evidence: $state" >&2
      exit "$rc"
    fi
  fi
  if git checkout --detach "$previous" && build && publish && health; then
    echo "Application rollback verified: $previous" >&2
    rm -rf -- "$state"
  else
    echo "Rollback failed; manual recovery required. Evidence: $state" >&2
  fi
  exit "$rc"
}
trap 'rc=$?; if (( rc != 0 )); then rollback "$rc"; fi' EXIT
build
schema_dump > "$state/schema.before"
backup="$backup_dir/db-$(date -u +%Y%m%dT%H%M%S)-${target:0:12}.dump"
(
  load_env
  pg_dump --dbname="$DATABASE_URL" --format=custom --no-password --file="$state/backup.tmp"
  pg_restore --list "$state/backup.tmp" >/dev/null
  mv "$state/backup.tmp" "$backup"
)
schema_started=1
(
  load_env
  timeout 300 pnpm --filter @workspace/db run push </dev/null
  # Adds content documents the database lacks; never overwrites content edited in the database.
  timeout 120 pnpm --filter @workspace/scripts run content:seed
)
publish
health
trap - EXIT
rm -rf -- "$state"
echo "Deployment verified: $target"
# Prune only after successful deployment; retain newest seven regardless of age.
if ! python3 scripts/prune-db-backups.py "$backup_dir"; then
  echo "Warning: backup retention failed; inspect disk usage" >&2
fi
