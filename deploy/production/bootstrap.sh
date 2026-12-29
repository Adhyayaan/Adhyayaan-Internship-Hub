#!/usr/bin/env bash
# One-time (idempotent) setup of the new architecture's production installation on the Ubuntu host
# (docs/production-deployment.md). Run as root. It creates only new things and never modifies the existing
# installation: /etc/apps/Adhyayaan-Internship-Hub, /etc/adhyayaan, adhyayaan.service, its database and its Nginx site.
#
#   sudo deploy/production/bootstrap.sh --ref <git ref to check out, e.g. feat/microservices> [--shared-db-login <login>]
#
# --shared-db-login: the nine adhyayaan_prod_<service> databases already exist, owned by that login, and every process
# uses it (create-databases.sh --shared-login) instead of a login of its own per service.
#
#   /etc/apps/Adhyayaan-Production          the checkout (deploys move it to the released commit)
#   /etc/adhyayaan-production               app.env, <process>.db.env, db/, keys/, tls/, pki/, kafka/, kafka-users/, redis/
#   /var/lib/adhyayaan-production           storage/, kafka/, redis/, tempo/
#   /var/www/app.adhyayaan.com              the built web app
#   adhyayaan-prod.target                   gateway :3400, services :3401-3408 (gRPC :4400-4408), worker, Kafka :9192,
#                                           Redis :6390, Tempo :4328 (all loopback); Nginx serves app.adhyayaan.com
# It does not apply database migrations, start the application or obtain the TLS certificate: those are the
# operator-approved steps that follow (the runbook lists them; the script prints them at the end).
set -Eeuo pipefail
umask 027
[[ "$(id -u)" == 0 ]] || { echo "Run as root." >&2; exit 1; }
ref="" shared_login=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref) ref="$2"; shift 2 ;;
    --shared-db-login) shared_login="$2"; shift 2 ;;
    *) echo "Usage: $0 --ref <git ref> [--shared-db-login <login>]" >&2; exit 2 ;;
  esac
done
[[ -n "$ref" ]] || { echo "Usage: $0 --ref <git ref>" >&2; exit 2; }

APP=/etc/apps/Adhyayaan-Production
ETC=/etc/adhyayaan-production
VAR=/var/lib/adhyayaan-production
WEB=/var/www/app.adhyayaan.com
DOMAIN=prod.adhyayaan.internal
EXISTING=/etc/apps/Adhyayaan-Internship-Hub
SERVICES=(profile courses reels learning projects communication ai jobhunt)
step() { printf '\n== %s\n' "$*"; }

step "Prerequisites"
for cmd in git node pnpm psql redis-server nginx openssl rsync curl; do command -v "$cmd" >/dev/null || { echo "Missing: $cmd" >&2; exit 1; }; done
[[ -x /opt/kafka/bin/kafka-server-start.sh ]] || { echo "Install Kafka 4.1 to /opt/kafka first (docs/kafka-operations.md, step 1)." >&2; exit 1; }
[[ -x /usr/local/bin/tempo ]] || { echo "Install Grafana Tempo to /usr/local/bin/tempo first (docs/kafka-operations.md, \"Tracing\")." >&2; exit 1; }
node_major="$(node -p 'process.versions.node.split(".")[0]')"
(( node_major >= 24 )) || { echo "Node 24 or newer is required (found $(node --version))." >&2; exit 1; }
node_dir="$(dirname "$(command -v node)")"

step "Checkout $ref into $APP"
# The deploy user owns the checkout and runs git and pnpm in it (git refuses a root command in another user's
# repository, and package install scripts should not run as root). This script still runs the checkout's tools as
# root below, so run it only at a commit you have reviewed.
deploy_user="$(stat -c %U "$EXISTING" 2>/dev/null || echo root)"
as_deploy() { if [[ "$deploy_user" == root ]]; then "$@"; else sudo -u "$deploy_user" -H env PATH="$PATH" "$@"; fi; }
getent group adhyayaan-prod >/dev/null || groupadd --system adhyayaan-prod
if [[ ! -d "$APP/.git" ]]; then
  origin="$(as_deploy git -C "$EXISTING" remote get-url origin 2>/dev/null || true)"
  [[ -n "$origin" ]] || { echo "Cannot read the repository URL from $EXISTING; clone it to $APP yourself and rerun." >&2; exit 1; }
  install -d -m 0750 -o "$deploy_user" -g adhyayaan-prod "$APP"
  as_deploy git clone --quiet "$origin" "$APP"
fi
as_deploy git -C "$APP" fetch --quiet origin
as_deploy git -C "$APP" checkout --quiet --detach "origin/$ref" 2>/dev/null || as_deploy git -C "$APP" checkout --quiet --detach "$ref"
[[ -z "$(as_deploy git -C "$APP" status --porcelain)" ]] || { echo "$APP has local changes; review them before running this as root." >&2; exit 1; }
# The service users read the checkout through the group (new directories inherit it).
chown -R "$deploy_user:adhyayaan-prod" "$APP"
chmod -R g+rX,g-w,o-rwx "$APP"
find "$APP" -type d -exec chmod g+s {} +
cd "$APP"

step "Users and directories"
getent group adhyayaan-prod >/dev/null || groupadd --system adhyayaan-prod
for user in adhyayaan-prod-kafka adhyayaan-prod-redis adhyayaan-prod-tempo; do
  id -u "$user" >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$user"
done
install -d -m 0750 -o root -g adhyayaan-prod "$ETC" "$ETC/keys" "$ETC/tls" "$ETC/kafka-users"
install -d -m 0700 "$ETC/pki" "$ETC/db"
install -d -m 0750 -o root -g adhyayaan-prod-kafka "$ETC/kafka"
install -d -m 0750 -o root -g adhyayaan-prod-redis "$ETC/redis"
install -d -m 0750 -o root -g adhyayaan-prod "$VAR" "$VAR/storage"
install -d -m 0750 -o adhyayaan-prod-kafka -g adhyayaan-prod-kafka "$VAR/kafka" /var/log/adhyayaan-production/kafka
install -d -m 0750 -o adhyayaan-prod-redis -g adhyayaan-prod-redis "$VAR/redis"
install -d -m 0750 -o adhyayaan-prod-tempo -g adhyayaan-prod-tempo "$VAR/tempo"
# Deploys publish the web app as the deploy user; Nginx (www-data) reads it through the group.
install -d -m 2750 -o "$deploy_user" -g www-data "$WEB"
if [[ ! -f "$ETC/app.env" ]]; then
  install -m 0640 -o root -g adhyayaan-prod deploy/production/app.env.example "$ETC/app.env"
  echo "Wrote $ETC/app.env from the template: fill in every REPLACE value before the first deploy."
fi

step "Internal names (/etc/hosts)"
if ! grep -q "# adhyayaan-production" /etc/hosts; then
  names="$(printf '%s.'"$DOMAIN"' ' identity gateway "${SERVICES[@]}" kafka redis)"
  echo "127.0.0.1 $names # adhyayaan-production" >> /etc/hosts
fi

step "Service signing keys"
as_deploy pnpm install --frozen-lockfile --silent
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tools/service-keys.mts init --dir "$ETC/keys"

step "Internal certificate authority and certificates"
[[ -f "$ETC/pki/ca.key" ]] || deploy/pki/internal-ca.sh init --pki "$ETC/pki"
issue() { [[ -f "$ETC/tls/$1.crt" ]] || deploy/pki/internal-ca.sh issue --pki "$ETC/pki" --out "$ETC/tls" --name "$1" --dns "$2" --ip 127.0.0.1 "${@:3}"; }
issue gateway "gateway.$DOMAIN,identity.$DOMAIN,localhost"
for name in "${SERVICES[@]}" jobhunt-worker; do issue "$name" "$name.$DOMAIN,localhost"; done
issue kafka "kafka.$DOMAIN,localhost" --bundle

if [[ -n "$shared_login" ]]; then
  step "Databases (existing, owned by $shared_login)"
  deploy/production/create-databases.sh --shared-login "$shared_login"
else
  step "Databases (new ones only)"
  deploy/production/create-databases.sh
fi

step "Kafka (this installation's broker)"
if [[ ! -s "$ETC/kafka/admin.password" ]]; then LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 40 > "$ETC/kafka/admin.password"; fi
chmod 0600 "$ETC/kafka/admin.password"
admin_pw="$(cat "$ETC/kafka/admin.password")"
{ cat deploy/production/kafka.env; echo "KAFKA_ADMIN_PASSWORD=$admin_pw"; } > "$ETC/kafka/kafka.env"
deploy/kafka/render.sh "$ETC/kafka/kafka.env" > "$ETC/kafka/server.properties"
cat > "$ETC/kafka/admin.properties" <<EOF
security.protocol=SASL_PLAINTEXT
sasl.mechanism=SCRAM-SHA-512
sasl.jaas.config=org.apache.kafka.common.security.scram.ScramLoginModule required username="admin" password="$admin_pw";
EOF
chown root:adhyayaan-prod-kafka "$ETC/kafka/server.properties" "$ETC/kafka/kafka.env" "$ETC/kafka/admin.properties"
chmod 0640 "$ETC/kafka/server.properties" "$ETC/kafka/kafka.env" "$ETC/kafka/admin.properties"
[[ -s "$ETC/kafka/cluster.id" ]] || /opt/kafka/bin/kafka-storage.sh random-uuid > "$ETC/kafka/cluster.id"
sudo -u adhyayaan-prod-kafka env KAFKA_ADMIN_PASSWORD="$admin_pw" deploy/kafka/format.sh /opt/kafka/bin "$ETC/kafka/server.properties" "$(cat "$ETC/kafka/cluster.id")" standalone

step "Redis (this installation's own, ACL)"
if [[ ! -s "$ETC/redis/app.password" ]]; then LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 40 > "$ETC/redis/app.password"; fi
chmod 0600 "$ETC/redis/app.password"
redis_pw="$(cat "$ETC/redis/app.password")"
redis_hash="$(printf '%s' "$redis_pw" | sha256sum | cut -d' ' -f1)"
cat > "$ETC/redis/users.acl" <<EOF
user default off
user adhyayaan on #$redis_hash resetkeys ~rl:* ~ai-lock:* ~qc:* resetchannels -@all +eval +get +set +del +incr +decr +pttl +pexpire +exists +ping +info +quit +select +client|setinfo +client|setname
EOF
install -m 0640 -o root -g adhyayaan-prod-redis deploy/production/redis.conf "$ETC/redis/redis.conf"
chown root:adhyayaan-prod-redis "$ETC/redis/users.acl"; chmod 0640 "$ETC/redis/users.acl"
sed -i "s|REPLACE_WITH_REDIS_APP_PASSWORD|$redis_pw|" "$ETC/app.env"

step "Tempo"
install -m 0644 deploy/tempo/tempo.yaml "$ETC/tempo.yaml"

step "systemd units (adhyayaan-prod-*)"
for unit in deploy/production/systemd/*; do install -m 0644 "$unit" "/etc/systemd/system/$(basename "$unit")"; done
for unit in adhyayaan-prod@.service adhyayaan-prod-gateway.service; do
  install -d "/etc/systemd/system/$unit.d"
  printf '[Service]\nEnvironment=PATH=%s:/usr/local/bin:/usr/bin:/bin\n' "$node_dir" > "/etc/systemd/system/$unit.d/node.conf"
done
systemctl daemon-reload
systemctl enable adhyayaan-prod.target adhyayaan-prod-pki-renew.timer >/dev/null
for name in gateway "${SERVICES[@]}" jobhunt-worker; do
  [[ "$name" == gateway ]] && systemctl enable adhyayaan-prod-gateway.service >/dev/null || systemctl enable "adhyayaan-prod@$name.service" >/dev/null
done
systemctl enable adhyayaan-prod-kafka.service adhyayaan-prod-redis.service adhyayaan-prod-tempo.service >/dev/null
systemctl start adhyayaan-prod-kafka.service adhyayaan-prod-redis.service adhyayaan-prod-tempo.service

step "Kafka topics, service users and ACLs"
for _ in $(seq 30); do /opt/kafka/bin/kafka-metadata-quorum.sh --bootstrap-controller 127.0.0.1:9193 --command-config "$ETC/kafka/admin.properties" describe --status >/dev/null 2>&1 && break; sleep 2; done
node deploy/kafka/provision.mjs --bin /opt/kafka/bin --bootstrap 127.0.0.1:9194 --command-config "$ETC/kafka/admin.properties" \
  --secrets-dir "$ETC/kafka-users" --replication-factor 1 --min-insync 1

step "Root helpers for deploys (root-owned, outside the checkout)"
# The helper runs node as root, so that node must be one only root can change (not a per-user install such as nvm).
node_bin="$(readlink -f "$node_dir/node")"
for path in "$node_bin" "$(dirname "$node_bin")"; do
  [[ "$(stat -c %u "$path")" == 0 && ! "$(stat -c %A "$path")" =~ ^.....w|^........w ]] \
    || { echo "$path must be owned by root and writable only by root (install Node 24 system-wide)." >&2; exit 1; }
done
sed "s|^NODE=@NODE@|NODE=$node_bin|" deploy/production/deploy-root.sh > /usr/local/sbin/adhyayaan-prod-deploy-root
chown root:root /usr/local/sbin/adhyayaan-prod-deploy-root; chmod 0755 /usr/local/sbin/adhyayaan-prod-deploy-root
install -m 0755 -o root -g root deploy/systemd/install-users.sh /usr/local/sbin/adhyayaan-prod-install-users
install -d -m 0755 -o root -g root /usr/local/lib/adhyayaan-production/pki
install -m 0755 -o root -g root deploy/pki/renew-all.sh deploy/pki/internal-ca.sh /usr/local/lib/adhyayaan-production/pki/

step "Process users and file ownership"
/usr/local/sbin/adhyayaan-prod-deploy-root users

step "Nginx site app.adhyayaan.com (HTTP until the certificate exists)"
if [[ ! -f /etc/nginx/sites-available/app.adhyayaan.com ]]; then
  if [[ -f /etc/letsencrypt/live/app.adhyayaan.com/fullchain.pem ]]; then
    install -m 0644 deploy/production/nginx/app.adhyayaan.com.conf /etc/nginx/sites-available/app.adhyayaan.com
  else
    # The challenge only, until certbot has the certificate; then install the full site (runbook step 8).
    printf 'server {\n  listen 80;\n  listen [::]:80;\n  server_name app.adhyayaan.com;\n  root %s;\n  location /.well-known/acme-challenge/ { }\n  location / { return 503; }\n}\n' "$WEB" > /etc/nginx/sites-available/app.adhyayaan.com
  fi
  ln -sf /etc/nginx/sites-available/app.adhyayaan.com /etc/nginx/sites-enabled/app.adhyayaan.com
  nginx -t && systemctl reload nginx
fi

cat <<EOF

Bootstrap done. The application is not started. Next (docs/production-deployment.md):
  1. Fill every REPLACE value in $ETC/app.env (new secrets; this installation's own S3 bucket or prefix).
  2. Review and apply the database migrations (the databases are new and empty):
       sudo $APP/scripts/production-migrations.sh plan
       sudo $APP/scripts/production-migrations.sh apply --approve <plan hash> --by "<your name>"
  3. DNS for app.adhyayaan.com, then: certbot certonly --webroot -w $WEB -d app.adhyayaan.com
     and install deploy/production/nginx/app.adhyayaan.com.conf as /etc/nginx/sites-available/app.adhyayaan.com.
  4. First release: scripts/deploy-production.sh <commit sha>  (only after local testing and your approval).
EOF
