#!/usr/bin/env bash
# Dedicated Linux users for the service processes, and the ownership of each one's secrets. Run as root on every
# application host before `scripts/services-mode.sh on`, and again after adding or renewing secrets (it is
# idempotent and only tightens). Each instance of adhyayaan-svc@.service runs as adhyayaan-<instance>; the gateway
# (adhyayaan.service) keeps its existing user. The group adhyayaan holds what every process may read.
#
#   deploy/systemd/install-users.sh            create users, fix ownership
#   deploy/systemd/install-users.sh --check    report what is missing or too open; exit 1 if anything is
#   deploy/systemd/install-users.sh --monolith hand the stores back to the gateway's user (services-mode.sh off)
#
# Per process (gateway = adhyayaan.service's user; jobhunt-worker also reads jobhunt's key and Kafka password):
#   /etc/adhyayaan/keys/<signer>.key.json          signing key (tools/service-keys.mts)             0440 owner:own group
#   /etc/adhyayaan/<instance>.db.env               database login (deploy/postgres/create-logins.sh)  0400
#   /etc/adhyayaan/tls/<instance>.key              mTLS key (deploy/pki/internal-ca.sh)              0400
#   /etc/adhyayaan/kafka-users/svc-<service>.password   Kafka user (deploy/kafka/provision.mjs)      0440 owner:own group
# Shared (root:adhyayaan): app.env 0640, keys/jwks.json, tls/ca.crt and *.crt 0644.
# Stores: /var/lib/adhyayaan/storage/{mentor-chat,projects,speech,content} owned by communication, projects, ai and
# reels respectively, group adhyayaan, 2750.
set -euo pipefail
[[ "$(id -u)" == 0 ]] || { echo "Run as root." >&2; exit 1; }
check=0 monolith=0
case "${1:-}" in --check) check=1 ;; --monolith) monolith=1 ;; "") ;; *) echo "Usage: $0 [--check|--monolith]" >&2; exit 2 ;; esac

# The new installation (docs/production-deployment.md) runs with its own directories, users and units:
#   ADHYAYAAN_ETC=/etc/adhyayaan-production LOCAL_STORAGE_ROOT=/var/lib/adhyayaan-production/storage \
#   ADHYAYAAN_USER_PREFIX=adhyayaan-prod ADHYAYAAN_GATEWAY_UNIT=adhyayaan-prod-gateway.service install-users.sh
# The defaults are the existing installation's, unchanged.
ETC=${ADHYAYAAN_ETC:-/etc/adhyayaan}
STORAGE=${LOCAL_STORAGE_ROOT:-/var/lib/adhyayaan/storage}
PREFIX=${ADHYAYAAN_USER_PREFIX:-adhyayaan}
GATEWAY_UNIT=${ADHYAYAAN_GATEWAY_UNIT:-adhyayaan.service}
[[ "$PREFIX" =~ ^[a-z][a-z-]*$ ]] || { echo "Invalid ADHYAYAAN_USER_PREFIX" >&2; exit 2; }
INSTANCES=(profile courses reels learning projects communication ai jobhunt jobhunt-worker)
SERVICES=(profile courses reels learning projects communication ai jobhunt)
gateway_user="$(systemctl show -p User --value "$GATEWAY_UNIT" 2>/dev/null || true)"
gateway_user="${gateway_user:-root}"
problems=0

STORES=(mentor-chat:communication projects:projects speech:ai content:reels)
if [[ $monolith == 1 ]]; then
  # The single process writes every store again.
  for pair in "${STORES[@]}"; do [[ -d "$STORAGE/${pair%%:*}" ]] && chown -R "$gateway_user:$PREFIX" "$STORAGE/${pair%%:*}"; done
  echo "Stores handed to $gateway_user."
  exit 0
fi

note() { echo "$*"; problems=$((problems + 1)); }
# own <path> <user> <group> <mode>: set, or in --check report a difference. Missing files are reported, not created.
own() {
  local file="$1" user="$2" group="$3" mode="$4"
  # Absent files are fine (TLS off, a service not on this host); they are listed, not counted.
  [[ -e "$file" ]] || { [[ $check == 1 ]] && echo "not present: $file"; return 0; }
  if [[ $check == 1 ]]; then
    local now; now="$(stat -c '%U:%G %a' "$file")"
    [[ "$now" == "$user:$group ${mode#0}" ]] || note "$file is $now, expected $user:$group ${mode#0}"
  else
    chown "$user:$group" "$file"; chmod "$mode" "$file"
  fi
}

if [[ $check == 0 ]]; then
  getent group "$PREFIX" >/dev/null || groupadd --system "$PREFIX"
  # A dedicated installation's gateway has its own user too (its unit names it).
  if [[ "$PREFIX" != adhyayaan && "$gateway_user" == "$PREFIX-gateway" ]] && ! id -u "$gateway_user" >/dev/null 2>&1; then
    useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$gateway_user"
  fi
  for instance in "${INSTANCES[@]}"; do
    user="$PREFIX-$instance"
    id -u "$user" >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$user"
    usermod -a -G "$PREFIX" "$user"
  done
  # The worker runs JobHunt's schedules: it signs as jobhunt and uses jobhunt's Kafka user.
  usermod -a -G "$PREFIX-jobhunt" "$PREFIX-jobhunt-worker"
  [[ "$gateway_user" == root ]] || usermod -a -G "$PREFIX" "$gateway_user"
else
  for instance in "${INSTANCES[@]}"; do id -u "$PREFIX-$instance" >/dev/null 2>&1 || note "missing user $PREFIX-$instance"; done
fi

own "$ETC/app.env" root "$PREFIX" 0640
for dir in "$ETC/keys" "$ETC/tls" "$ETC/kafka-users"; do own "$dir" root "$PREFIX" 0750; done
own "$ETC/keys/jwks.json" root "$PREFIX" 0640
own "$ETC/tls/ca.crt" root "$PREFIX" 0644

gateway_group="$(id -gn "$gateway_user")"
for signer in gateway identity; do own "$ETC/keys/$signer.key.json" "$gateway_user" "$gateway_group" 0400; done
own "$ETC/identity.db.env" "$gateway_user" "$gateway_group" 0400
own "$ETC/tls/gateway.key" "$gateway_user" "$gateway_group" 0400
own "$ETC/tls/gateway.crt" root "$PREFIX" 0644
own "$ETC/kafka-users/svc-identity.password" "$gateway_user" "$gateway_group" 0400

for service in "${SERVICES[@]}"; do
  own "$ETC/keys/$service.key.json" "$PREFIX-$service" "$PREFIX-$service" 0440
  own "$ETC/kafka-users/svc-$service.password" "$PREFIX-$service" "$PREFIX-$service" 0440
done
for instance in "${INSTANCES[@]}"; do
  own "$ETC/$instance.db.env" "$PREFIX-$instance" "$PREFIX-$instance" 0400
  own "$ETC/tls/$instance.key" "$PREFIX-$instance" "$PREFIX-$instance" 0400
  own "$ETC/tls/$instance.crt" root "$PREFIX" 0644
done

if [[ $check == 0 ]]; then install -d -o root -g "$PREFIX" -m 0750 "$STORAGE"; fi
own "$STORAGE" root "$PREFIX" 0750
for pair in "${STORES[@]}"; do
  dir="$STORAGE/${pair%%:*}" user="$PREFIX-${pair#*:}"
  if [[ $check == 0 ]]; then
    install -d -o "$user" -g "$PREFIX" -m 2750 "$dir"
    # Files written before the split (by the monolith's user) or by an operator's seed run.
    chown -R "$user:$PREFIX" "$dir"
    find "$dir" -type d -exec chmod 2750 {} + ; find "$dir" -type f -exec chmod 0640 {} +
  else
    own "$dir" "$user" "$PREFIX" 2750
  fi
done

if [[ $check == 1 ]]; then
  [[ $problems == 0 ]] && echo "Users and ownership are as expected." || { echo "$problems problem(s)."; exit 1; }
else
  echo "Users and ownership are in place. Check: $0 --check"
fi
