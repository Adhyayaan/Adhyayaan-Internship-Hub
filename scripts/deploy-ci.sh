#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd /etc/apps/Adhyayaan-Internship-Hub
trap 'echo "Deployment failed at line $LINENO; inspect service and database before retrying." >&2' ERR
for cmd in pnpm node pg_dump pg_restore rsync curl timeout; do
  command -v "$cmd" >/dev/null
done
pnpm install --frozen-lockfile
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/adhyayaan build
pnpm --filter @workspace/api-server build
(
  set -a
  env_contents=$(sudo -n cat /etc/adhyayaan/app.env)
  source /dev/stdin <<< "$env_contents"
  unset env_contents
  set +a
  : "${DATABASE_URL:?Missing DATABASE_URL}"
  mkdir -p "$HOME/adhyayaan-backups"
  chmod 700 "$HOME/adhyayaan-backups"
  backup="$HOME/adhyayaan-backups/db-$(date -u +%Y%m%dT%H%M%S)-$(git rev-parse --short HEAD).dump"
  pg_dump --dbname="$DATABASE_URL" --format=custom --no-password --file="$backup.tmp"
  pg_restore --list "$backup.tmp" >/dev/null
  mv "$backup.tmp" "$backup"
  timeout 300 pnpm --filter @workspace/db run push </dev/null
  # Adds content documents the database lacks; never overwrites content edited in the database.
  timeout 120 pnpm --filter @workspace/scripts run content:seed
)
sudo -n install -d -o www-data -g www-data /var/www/demo-v1.adhyayaan.com
sudo -n rsync -a --delete --chown=www-data:www-data artifacts/adhyayaan/dist/public/ /var/www/demo-v1.adhyayaan.com/
services_mode=false
if [[ -f /etc/systemd/system/adhyayaan.service.d/gateway.conf ]]; then
  services_mode=true
  sudo -n install -m 644 deploy/systemd/adhyayaan-svc@.service /etc/systemd/system/adhyayaan-svc@.service
  # Users and ownership of any secrets added since the last deploy.
  sudo -n deploy/systemd/install-users.sh
  sudo -n systemctl daemon-reload
fi
# In services mode the service instances are PartOf adhyayaan.service, so this restarts them too.
sudo -n systemctl restart adhyayaan.service
for attempt in {1..20}; do
  if curl -fsS --max-time 5 http://127.0.0.1:3000/api/healthz >/dev/null; then
    break
  fi
  sleep 3
done
sudo -n systemctl is-active --quiet adhyayaan.service
if [[ "$services_mode" == true ]]; then
  # Over mutual TLS when INTERNAL_TLS=on.
  scripts/services-mode.sh wait
fi
curl -fsS --max-time 10 http://127.0.0.1:3000/api/healthz >/dev/null
curl -fsS --max-time 15 https://demo-v1.adhyayaan.com/ >/dev/null
curl -fsS --max-time 15 https://demo-v1.adhyayaan.com/api/healthz >/dev/null
status=$(curl -sS --http1.1 --max-time 15 -o /dev/null -w '%{http_code}' -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Origin: https://demo-v1.adhyayaan.com' https://demo-v1.adhyayaan.com/ws)
test "$status" = 401
echo "Deployment verified: $(git rev-parse HEAD)"
