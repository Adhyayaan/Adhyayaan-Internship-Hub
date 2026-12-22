#!/usr/bin/env bash
set -Eeuo pipefail
# Format a node's storage once. Node 1 starts the dynamic quorum alone (--standalone) and seeds the admin SCRAM user;
# later nodes join with --no-initial-controllers and are added with kafka-metadata-quorum.sh add-controller.
#   format.sh <kafka bin dir> <server.properties> <cluster id> standalone|join
bin="${1:?kafka bin dir}"; props="${2:?server.properties}"; cluster_id="${3:?cluster id (kafka-storage.sh random-uuid)}"; mode="${4:?standalone|join}"
: "${KAFKA_ADMIN_PASSWORD:?KAFKA_ADMIN_PASSWORD must be set}"
log_dir=$(grep -E '^log.dirs=' "$props" | cut -d= -f2)
if [[ -f "$log_dir/meta.properties" ]]; then echo "Already formatted: $log_dir"; exit 0; fi
if [[ "$mode" == standalone ]]; then quorum=(--standalone); else quorum=(--no-initial-controllers); fi
"$bin/kafka-storage.sh" format --config "$props" --cluster-id "$cluster_id" "${quorum[@]}" \
  --add-scram "SCRAM-SHA-512=[name=admin,password=$KAFKA_ADMIN_PASSWORD]"
