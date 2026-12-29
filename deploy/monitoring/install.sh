#!/usr/bin/env bash
# Infrastructure metrics for the production host: Prometheus plus exporters for the host, Postgres, Redis and Kafka, and
# Tempo's own /metrics, shown in Grafana's "Adhyayaan infrastructure" dashboard. Run as root from a checkout:
#   sudo bash deploy/monitoring/install.sh
# Safe to rerun. Everything listens on 127.0.0.1. The only restart of shared infrastructure is Redis, and only
# the first time (to load the new metrics user); while Redis is down the strict limits count in Postgres.
set -Eeuo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
KAFKA_EXPORTER_VERSION=1.12.0
KAFKA_EXPORTER_SHA256=4993aeeeec4626b8460621d32b221d7d5247c570f1943ebb1e66dcb90645dff7

echo "Installing Prometheus and the host, Postgres and Redis exporters..."
# Keep the packages from starting on their default 0.0.0.0 addresses before they are configured.
printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d && chmod +x /usr/sbin/policy-rc.d
trap 'rm -f /usr/sbin/policy-rc.d' EXIT
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends prometheus prometheus-node-exporter prometheus-postgres-exporter prometheus-redis-exporter
rm -f /usr/sbin/policy-rc.d

install -m 644 "$HERE/prometheus.yml" /etc/prometheus/prometheus.yml
cat > /etc/default/prometheus <<'EOF'
ARGS="--web.listen-address=127.0.0.1:9090 --storage.tsdb.retention.time=30d"
EOF

# Host: CPU, memory, swap, disks, load and network (the package's default collectors).
cat > /etc/default/prometheus-node-exporter <<'EOF'
ARGS="--web.listen-address=127.0.0.1:9100"
EOF

echo "Postgres: a read-only monitoring role (pg_monitor), signed in by peer authentication as the prometheus user..."
sudo -u postgres psql -XAtq -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'prometheus') THEN CREATE ROLE prometheus LOGIN; END IF;
END $$;
GRANT pg_monitor TO prometheus;
SQL
cat > /etc/default/prometheus-postgres-exporter <<'EOF'
DATA_SOURCE_NAME="user=prometheus host=/var/run/postgresql dbname=postgres sslmode=disable"
ARGS="--web.listen-address=127.0.0.1:9187"
EOF

echo "Redis: a metrics user that can read server stats and no keys..."
redis_env=/etc/default/prometheus-redis-exporter
if ! grep -q '^user metrics_exporter ' /etc/redis/users.acl; then
  pass="$(openssl rand -hex 32)"
  hash="$(printf %s "$pass" | sha256sum | cut -d' ' -f1)"
  echo "user metrics_exporter on #$hash resetkeys resetchannels -@all +ping +info +select +quit +config|get +client|list +client|setname +client|setinfo +slowlog|get +slowlog|len +latency|latest +cluster|info" >> /etc/redis/users.acl
  umask 027
  cat > "$redis_env" <<EOF
REDIS_ADDR="redis://127.0.0.1:6379"
REDIS_USER="metrics_exporter"
REDIS_PASSWORD="$pass"
ARGS="--web.listen-address=127.0.0.1:9121"
EOF
  umask 022
  chown root:prometheus "$redis_env" && chmod 640 "$redis_env"
  systemctl restart redis-server
fi

echo "Kafka: kafka_exporter $KAFKA_EXPORTER_VERSION (topic offsets and consumer group lag)..."
if ! /usr/local/bin/kafka_exporter --version 2>&1 | grep -q "$KAFKA_EXPORTER_VERSION"; then
  tmp="$(mktemp -d)"
  tarball="kafka_exporter-$KAFKA_EXPORTER_VERSION.linux-amd64.tar.gz"
  curl -fsSL -o "$tmp/$tarball" "https://github.com/danielqsj/kafka_exporter/releases/download/v$KAFKA_EXPORTER_VERSION/$tarball"
  echo "$KAFKA_EXPORTER_SHA256  $tmp/$tarball" | sha256sum -c --quiet
  tar -xzf "$tmp/$tarball" -C "$tmp"
  install -m 755 "$tmp/kafka_exporter-$KAFKA_EXPORTER_VERSION.linux-amd64/kafka_exporter" /usr/local/bin/kafka_exporter
  rm -rf "$tmp"
fi
install -m 644 "$HERE/kafka-exporter.service" /etc/systemd/system/kafka-exporter.service

echo "Starting..."
systemctl daemon-reload
systemctl enable prometheus prometheus-node-exporter prometheus-postgres-exporter prometheus-redis-exporter kafka-exporter
systemctl restart prometheus prometheus-node-exporter prometheus-postgres-exporter prometheus-redis-exporter kafka-exporter

echo "Grafana: the Prometheus data source and the infrastructure dashboard..."
install -m 640 -g grafana "$HERE/grafana-prometheus.yaml" /etc/grafana/provisioning/datasources/prometheus.yaml
install -m 644 "$REPO/deploy/grafana/dashboards/adhyayaan-infrastructure.json" /etc/grafana/dashboards/adhyayaan/adhyayaan-infrastructure.json
systemctl restart grafana-server

sleep 40
echo "Scrape targets (each should end in 1):"
curl -fsS 'http://127.0.0.1:9090/api/v1/query?query=up' | python3 -c 'import json,sys; [print(" ", r["metric"]["job"], r["value"][1]) for r in json.load(sys.stdin)["data"]["result"]]'
