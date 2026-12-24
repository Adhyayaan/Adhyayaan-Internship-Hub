#!/usr/bin/env bash
# The only root actions a deploy may take, installed root-owned outside the checkout as
# /usr/local/sbin/adhyayaan-prod-deploy-root by deploy/production/bootstrap.sh (so the deploy user, who owns the
# checkout, cannot change what runs as root). Units and this helper change only when an operator reruns the bootstrap.
#
#   adhyayaan-prod-deploy-root check-settings          refuse while app.env still has REPLACE values
#   adhyayaan-prod-deploy-root check-migrations        exit 1 unless every service's ledger matches the checkout's migrations
#   adhyayaan-prod-deploy-root backup <stamp>          pg_dump of the nine service databases into /var/backups/adhyayaan-production/<stamp>
#   adhyayaan-prod-deploy-root users                   file ownership (the root-owned copy of install-users.sh)
#   adhyayaan-prod-deploy-root health <service>        a service's health over mutual TLS
#   adhyayaan-prod-deploy-root restart <process>       gateway, or one of the services, or jobhunt-worker
#   adhyayaan-prod-deploy-root journal <process>       its last 60 log lines
#
# The checkout is the deploy user's, so nothing here runs, sources or copies from it: check-migrations only reads
# its migration files as data (hash and compare); applying them stays with an operator (production-migrations.sh).
set -Eeuo pipefail
umask 077
cd /
APP=/etc/apps/Adhyayaan-Production
ETC=/etc/adhyayaan-production
DOMAIN=prod.adhyayaan.internal
NODE=@NODE@  # a root-owned node, set by bootstrap.sh when it installs this helper
declare -A PORTS=([profile]=3401 [courses]=3402 [reels]=3403 [learning]=3404 [projects]=3405 [communication]=3406 [ai]=3407 [jobhunt]=3408)
unit_of() {
  case "$1" in
    gateway) echo adhyayaan-prod-gateway.service ;;
    profile|courses|reels|learning|projects|communication|ai|jobhunt|jobhunt-worker) echo "adhyayaan-prod@$1.service" ;;
    *) echo "Unknown process $1" >&2; exit 2 ;;
  esac
}
case "${1:-}" in
  check-settings)
    ! grep -q REPLACE "$ETC/app.env" || { echo "$ETC/app.env still has REPLACE values." >&2; exit 1; } ;;
  check-migrations)
    # Same rule as tools/migrate.mts: the ledger must hold exactly the checkout's migrations, by tag and sha256.
    status=0
    for service in identity profile courses reels learning projects communication ai jobhunt; do
      db="adhyayaan_prod_$service"
      applied=""
      if [[ "$(sudo -u postgres psql -XAtq -d "$db" -c "SELECT to_regclass('adhyayaan_ops.schema_migrations') IS NOT NULL")" == t ]]; then
        applied="$(sudo -u postgres psql -XAtq -d "$db" -c "SELECT tag || ' ' || sha256 FROM adhyayaan_ops.schema_migrations WHERE service = '$service' ORDER BY tag")"  # from the fixed list above
      fi
      # Regular files only, and no error text from their contents (the deploy user could point a symlink anywhere).
      expected="$(/usr/bin/env -i "$NODE" -e '
        const fs = require("fs"), crypto = require("crypto"), dir = process.argv[1];
        const read = (file) => { if (!fs.lstatSync(file).isFile()) throw 0; return fs.readFileSync(file, "utf8"); };
        try {
          const { entries } = JSON.parse(read(dir + "/meta/_journal.json"));
          for (const { tag } of [...entries].sort((a, b) => a.idx - b.idx)) {
            if (!/^[0-9]{4}_[a-z0-9_]+$/.test(tag)) throw 0;
            console.log(tag + " " + crypto.createHash("sha256").update(read(dir + "/" + tag + ".sql")).digest("hex"));
          }
        } catch { process.exit(2); }' "$APP/deploy/migrations/$service" 2>/dev/null | sort; exit "${PIPESTATUS[0]}")" \
        || { echo "$service: cannot read this commit's migrations" >&2; status=1; continue; }
      if [[ "$applied" != "$expected" ]]; then
        echo "$service: the database's migrations differ from this commit's:" >&2
        diff <(echo "$applied") <(echo "$expected") | sed -n 's/^</  applied only:/p; s/^>/  pending:/p' >&2 || true
        status=1
      fi
    done
    exit "$status" ;;
  backup)
    stamp="${2:-}"; [[ "$stamp" =~ ^[0-9]{8}T[0-9]{6}-[0-9a-f]{7,12}$ ]] || { echo "Invalid stamp" >&2; exit 2; }
    dir="/var/backups/adhyayaan-production/$stamp"
    install -d -m 0700 "$dir"
    for service in identity profile courses reels learning projects communication ai jobhunt; do
      sudo -u postgres pg_dump --format=custom --dbname="adhyayaan_prod_$service" > "$dir/adhyayaan_prod_$service.dump"
      sudo -u postgres pg_restore --list < "$dir/adhyayaan_prod_$service.dump" >/dev/null
    done
    echo "$dir" ;;
  users)
    ADHYAYAAN_ETC="$ETC" LOCAL_STORAGE_ROOT=/var/lib/adhyayaan-production/storage ADHYAYAAN_USER_PREFIX=adhyayaan-prod \
      ADHYAYAAN_GATEWAY_UNIT=adhyayaan-prod-gateway.service /usr/local/sbin/adhyayaan-prod-install-users ;;
  health)
    service="${2:-}"; port="${PORTS[$service]:-}"; [[ -n "$port" ]] || { echo "Unknown service" >&2; exit 2; }
    curl -fsS --max-time 2 --cacert "$ETC/tls/ca.crt" --cert "$ETC/tls/gateway.crt" --key "$ETC/tls/gateway.key" \
      "https://$service.$DOMAIN:$port/api/healthz" >/dev/null ;;
  restart) systemctl restart "$(unit_of "${2:-}")" ;;
  journal) journalctl -u "$(unit_of "${2:-}")" -n 60 --no-pager ;;
  *) echo "Usage: $0 check-settings|check-migrations|backup <stamp>|users|health <service>|restart <process>|journal <process>" >&2; exit 2 ;;
esac
