#!/usr/bin/env bash
set -Eeuo pipefail
# Container entrypoint: render the production template with the local values, format once, start.
/deploy/kafka/render.sh /deploy/local/kafka.env > /tmp/server.properties
set -a; source /deploy/local/kafka.env; set +a
/deploy/kafka/format.sh /opt/kafka/bin /tmp/server.properties "${KAFKA_CLUSTER_ID:-adhyayaan-local-cluster0}" standalone
exec /opt/kafka/bin/kafka-server-start.sh /tmp/server.properties
