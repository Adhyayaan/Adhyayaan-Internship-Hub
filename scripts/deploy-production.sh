#!/usr/bin/env bash
# Deploys one commit of the new architecture to its own production installation (docs/production-deployment.md):
# /etc/apps/Adhyayaan-Production, settings /etc/adhyayaan-production, units adhyayaan-prod-*, https://app.adhyayaan.com.
# The existing installation (/etc/apps/Adhyayaan-Internship-Hub, adhyayaan.service, its database) is never touched.
#
#   scripts/deploy-production.sh <40-character commit sha>
#
# Run on the host by the deploy user (sudoers: docs/production-deployment.md, step 5), by hand or by CI's
# deploy-production job after approval. It never changes a database schema: it refuses to deploy while
# tools/migrate.mts reports pending migrations, which an operator reviews and applies first.
set -Eeuo pipefail
# Group-readable: the service users (group adhyayaan-prod) run what is built here.
umask 027
# CI's key is restricted on the host (authorized_keys) to
#   command="/etc/apps/Adhyayaan-Production/scripts/deploy-production.sh --from-ssh",no-port-forwarding,no-pty ssh-ed25519 ...
# so the only thing it can send is a commit sha, read here from SSH_ORIGINAL_COMMAND.
sha="${1:-}"
[[ "$sha" == --from-ssh ]] && sha="${SSH_ORIGINAL_COMMAND:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "Usage: $0 <40-character commit sha>" >&2; exit 2; }
APP=/etc/apps/Adhyayaan-Production
ETC=/etc/adhyayaan-production
WEB=/var/www/app.adhyayaan.com
ORIGIN=https://app.adhyayaan.com
ROOT=/usr/local/sbin/adhyayaan-prod-deploy-root
SERVICES=(courses profile reels learning projects communication ai jobhunt)
trap 'echo "Deployment of $sha failed at line $LINENO. The previous release keeps running unless the restart had begun; see journalctl -u adhyayaan-prod-gateway." >&2' ERR

for cmd in git pnpm node curl rsync timeout; do command -v "$cmd" >/dev/null; done
[[ -d "$APP/.git" ]] || { echo "$APP is missing: run deploy/production/bootstrap.sh first." >&2; exit 1; }
cd "$APP"
[[ -x "$ROOT" ]] || { echo "$ROOT is missing: run deploy/production/bootstrap.sh first." >&2; exit 1; }
sudo -n "$ROOT" check-settings

echo "Checking out $sha..."
git fetch --quiet origin
git cat-file -e "$sha^{commit}"
git checkout --quiet --detach "$sha"

echo "Installing and building..."
pnpm install --frozen-lockfile
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/adhyayaan build
pnpm --filter @workspace/api-server build

echo "Checking the database migrations (never applied here)..."
if ! sudo -n "$ROOT" check-migrations; then
  echo "This commit needs migrations that are not applied. An operator reviews and applies them first:" >&2
  echo "  sudo $APP/scripts/production-migrations.sh plan" >&2
  echo "  sudo $APP/scripts/production-migrations.sh apply --approve <plan hash> --by \"<name>\"" >&2
  exit 1
fi

echo "Backing up the service databases..."
stamp="$(date -u +%Y%m%dT%H%M%S)-$(git rev-parse --short HEAD)"
backup_dir="$(sudo -n "$ROOT" backup "$stamp")"

# Content is data, not schema: adds study books and images the Courses database lacks, never overwrites edits.
echo "Adding new course content (as Courses' own user)..."
sudo -n -u adhyayaan-prod-courses "$APP/scripts/production-migrations.sh" content

echo "Publishing the web app and checking file ownership..."
# The public web build, world-readable for Nginx: the deploy user is not in www-data, so it cannot give new
# files that group (a 0640 file it creates is unreadable to Nginx). -p re-applies the modes to existing files.
# Symlinks are skipped, certbot's challenge kept.
rsync -rtp --delete --exclude=/.well-known/ --chmod=D0755,F0644 "$APP/artifacts/adhyayaan/dist/public/" "$WEB/"
sudo -n "$ROOT" users

healthy() {
  for _ in $(seq 40); do sudo -n "$ROOT" health "$1" 2>/dev/null && return 0; sleep 1; done
  return 1
}
fail() { echo "$1 did not become healthy." >&2; sudo -n "$ROOT" journal "$1" >&2 || true; exit 1; }

echo "Restarting (Courses first: the others copy the catalogue from it)..."
sudo -n "$ROOT" restart courses
healthy courses || fail courses
for service in "${SERVICES[@]:1}" jobhunt-worker; do sudo -n "$ROOT" restart "$service"; done
for service in "${SERVICES[@]:1}"; do healthy "$service" || fail "$service"; done
sudo -n systemctl is-active --quiet adhyayaan-prod@jobhunt-worker.service || fail jobhunt-worker
sudo -n "$ROOT" restart gateway
for _ in $(seq 30); do curl -fsS --max-time 2 http://127.0.0.1:3400/api/healthz >/dev/null 2>&1 && break; sleep 1; done
curl -fsS --max-time 5 http://127.0.0.1:3400/api/healthz >/dev/null || fail gateway

echo "Checking $ORIGIN..."
curl -fsS --max-time 15 "$ORIGIN/" >/dev/null
curl -fsS --max-time 15 "$ORIGIN/api/healthz" >/dev/null
status=$(curl -sS --http1.1 --max-time 15 -o /dev/null -w '%{http_code}' -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H "Origin: $ORIGIN" "$ORIGIN/ws")
test "$status" = 401
echo "Deployed and verified: $sha on $ORIGIN (backups in $backup_dir)"
