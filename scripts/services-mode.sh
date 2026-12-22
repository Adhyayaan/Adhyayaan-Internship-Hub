#!/usr/bin/env bash
set -Eeuo pipefail

# Switch the Ubuntu host between the single monolith (default) and the service processes.
#   scripts/services-mode.sh on      start every service, then turn adhyayaan.service into the gateway
#   scripts/services-mode.sh off     turn adhyayaan.service back into the monolith, then stop the services
#   scripts/services-mode.sh status  show the mode and each process's health
#   scripts/services-mode.sh wait    wait until every service is healthy (deploys); exit 1 if one is not
# Run after a normal deploy (the dist bundle must already be built).
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-/etc/adhyayaan/app.env}"
UNIT_DIR=/etc/systemd/system
DROP_IN="$UNIT_DIR/adhyayaan.service.d/gateway.conf"
GATEWAY_PORT="${API_PORT:-3000}"
# Courses first: the others read the content snapshot from it at start.
SERVICES=(courses profile reels learning projects communication ai jobhunt)
declare -A PORTS=([profile]=3101 [courses]=3102 [reels]=3103 [learning]=3104 [projects]=3105 [communication]=3106 [ai]=3107 [jobhunt]=3108)

if [[ "$(id -un)" == "root" ]]; then SUDO=(); else SUDO=(sudo -n); fi

setting() { "${SUDO[@]}" grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d "\"'"; }

# healthy <service|gateway> <port>: the gateway answers plain HTTP on loopback; with INTERNAL_TLS=on a service
# answers only over mutual TLS, at its internal DNS name (SERVICE_DOMAIN), to a client certificate from the internal CA.
healthy() {
  local name="$1" port="$2" url=(http://127.0.0.1:"$2"/api/healthz) tls_args=()
  if [[ "$name" != gateway && "$(setting INTERNAL_TLS)" == on ]]; then
    local dir domain; dir="$(setting INTERNAL_TLS_DIR)"; dir="${dir:-/etc/adhyayaan/tls}"; domain="$(setting SERVICE_DOMAIN)"
    local host=127.0.0.1; [[ -z "$domain" ]] || host="$name.$domain"
    url=("https://$host:$port/api/healthz")
    tls_args=(--cacert "$dir/ca.crt" --cert "$dir/gateway.crt" --key "$dir/gateway.key")
  fi
  for _ in $(seq "${HEALTH_TRIES:-20}"); do
    "${SUDO[@]}" curl -fsS --max-time 2 "${tls_args[@]}" "${url[@]}" >/dev/null && return 0
    sleep 1
  done
  return 1
}

healthy_once() { HEALTH_TRIES=1 healthy "$@"; }

check_env() {
  local keys
  keys="$(setting SERVICE_KEYS_DIR)"
  [[ -n "$keys" ]] && "${SUDO[@]}" test -f "$keys/jwks.json" || { echo "Set SERVICE_KEYS_DIR in $ENV_FILE to the keys from tools/service-keys.mts init first." >&2; exit 1; }
  ! "${SUDO[@]}" grep -qE '^SERVICE=' "$ENV_FILE" || { echo "Remove SERVICE= from $ENV_FILE: each unit sets its own." >&2; exit 1; }
}

units() { printf 'adhyayaan-svc@%s.service\n' "${SERVICES[@]}" jobhunt-worker; }

on() {
  check_env
  [[ -f "$REPO_ROOT/artifacts/api-server/dist/index.mjs" ]] || { echo "Build the API first." >&2; exit 1; }
  # Each service runs as its own Linux user, adhyayaan-<instance>, owning only its own secrets and store.
  "${SUDO[@]}" "$REPO_ROOT/deploy/systemd/install-users.sh"
  "${SUDO[@]}" install -m 644 "$REPO_ROOT/deploy/systemd/adhyayaan-svc@.service" "$UNIT_DIR/adhyayaan-svc@.service"
  # The same PATH as the existing monolith unit (where node is installed).
  local path
  path="$(systemctl show -p Environment --value adhyayaan.service | tr ' ' '\n' | grep '^PATH=' || true)"
  "${SUDO[@]}" install -d "$UNIT_DIR/adhyayaan-svc@.service.d"
  {
    echo "[Service]"
    [[ -z "$path" ]] || echo "Environment=$path"
  } | "${SUDO[@]}" tee "$UNIT_DIR/adhyayaan-svc@.service.d/from-adhyayaan.conf" >/dev/null
  "${SUDO[@]}" systemctl daemon-reload
  for service in "${SERVICES[@]}"; do
    "${SUDO[@]}" systemctl enable --now "adhyayaan-svc@$service.service"
    healthy "$service" "${PORTS[$service]}" || { echo "$service did not become healthy; rolling back." >&2; off; exit 1; }
  done
  "${SUDO[@]}" systemctl enable --now adhyayaan-svc@jobhunt-worker.service
  "${SUDO[@]}" install -d "$(dirname "$DROP_IN")"
  "${SUDO[@]}" install -m 644 "$REPO_ROOT/deploy/systemd/adhyayaan.service.d/gateway.conf" "$DROP_IN"
  "${SUDO[@]}" systemctl daemon-reload
  "${SUDO[@]}" systemctl restart adhyayaan.service
  healthy gateway "$GATEWAY_PORT" || { echo "Gateway did not become healthy; rolling back." >&2; off; exit 1; }
  echo "Services mode is on."
}

off() {
  "${SUDO[@]}" rm -f "$DROP_IN"
  "${SUDO[@]}" systemctl daemon-reload
  "${SUDO[@]}" systemctl restart adhyayaan.service
  mapfile -t all < <(units)
  "${SUDO[@]}" systemctl disable --now "${all[@]}" 2>/dev/null || true
  # The single process writes every store again.
  "${SUDO[@]}" "$REPO_ROOT/deploy/systemd/install-users.sh" --monolith
  healthy gateway "$GATEWAY_PORT" || { echo "Monolith did not become healthy." >&2; exit 1; }
  echo "Monolith mode is on."
}

status() {
  if [[ -f "$DROP_IN" ]]; then echo "Mode: services"; else echo "Mode: monolith"; fi
  healthy_once gateway "$GATEWAY_PORT" && echo "gateway/api: healthy" || echo "gateway/api: DOWN"
  [[ -f "$DROP_IN" ]] || return 0
  for service in "${SERVICES[@]}"; do
    healthy_once "$service" "${PORTS[$service]}" && echo "$service: healthy" || echo "$service: DOWN"
  done
  systemctl is-active --quiet adhyayaan-svc@jobhunt-worker.service && echo "jobhunt-worker: active" || echo "jobhunt-worker: DOWN"
}

wait_all() {
  for service in "${SERVICES[@]}"; do
    healthy "$service" "${PORTS[$service]}" || { echo "$service is not healthy." >&2; exit 1; }
  done
  systemctl is-active --quiet adhyayaan-svc@jobhunt-worker.service || { echo "jobhunt-worker is not running." >&2; exit 1; }
}

case "${1:-status}" in
  on) on ;;
  off) off ;;
  status) status ;;
  wait) wait_all ;;
  *) echo "Usage: $0 on|off|status|wait" >&2; exit 2 ;;
esac
