#!/usr/bin/env bash
set -Eeuo pipefail
# Render server.properties from the template with the values in an env file, refusing unset values.
#   deploy/kafka/render.sh /etc/adhyayaan/kafka.env > /etc/kafka/server.properties
env_file="${1:?Usage: render.sh <env file>}"
template="$(dirname "${BASH_SOURCE[0]}")/server.properties"
set -a; source "$env_file"; set +a
missing=$(grep -oE '\$\{[A-Z_0-9]+\}' "$template" | sort -u | tr -d '${}' | while read -r name; do [[ -n "${!name:-}" ]] || echo "$name"; done)
[[ -z "$missing" ]] || { echo "Missing in $env_file: $missing" >&2; exit 1; }
while IFS= read -r line; do
  while [[ "$line" =~ \$\{([A-Z_0-9]+)\} ]]; do name="${BASH_REMATCH[1]}"; line="${line//\$\{$name\}/${!name}}"; done
  printf '%s\n' "$line"
done < "$template"
