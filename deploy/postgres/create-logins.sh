#!/usr/bin/env bash
# Creates the login roles that go with deploy/postgres/service-roles.sql, one runtime login per service
# (adhyayaan_<service>_app, IN ROLE adhyayaan_<service>), one migration login per service
# (adhyayaan_<service>_migrate, IN ROLE adhyayaan_<service>_owner) and the monolith's
# (adhyayaan_monolith_app). Writes each process's connection settings to <out>/<service>.env and
# <out>/<service>.migrate.env (mode 0600, owned by the running user). Safe to repeat: an existing
# password file is kept and re-applied. Passwords never appear on a command line or in the output.
#
#   Production (on the database host, as a database owner; then copy each .env to its service's host):
#     deploy/postgres/create-logins.sh --admin-url "postgresql:///adhyayaan?host=/var/run/postgresql" \
#       --host db.adhyayaan.internal --database adhyayaan --out /etc/adhyayaan/db
#   Local tests (fixed passwords local-<role>-password):
#     deploy/postgres/create-logins.sh --admin-url postgresql://127.0.0.1/adhyayaan_test --host 127.0.0.1 --database adhyayaan_test --out <dir> --local
#
# Phase 4 (database per service): pass --database-for <service>=<database> for each moved service, so its
# .env files point at its own database (for example --database-for reels=adhyayaan_reels).
set -Eeuo pipefail
umask 077

SERVICES=(identity profile courses reels learning projects communication ai jobhunt)
admin_url="" host="127.0.0.1" port="5432" database="" out="" local=0 sslmode="" sslrootcert=""
database_for=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --admin-url) admin_url="$2"; shift 2 ;;
    --host) host="$2"; shift 2 ;;
    --port) port="$2"; shift 2 ;;
    --database) database="$2"; shift 2 ;;
    --database-for) database_for="$database_for $2"; shift 2 ;;
    --sslmode) sslmode="$2"; shift 2 ;;
    --sslrootcert) sslrootcert="$2"; shift 2 ;;
    --out) out="$2"; shift 2 ;;
    --local) local=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
[[ -n "$admin_url" && -n "$database" && -n "$out" ]] || { echo "Usage: $0 --admin-url <url> --database <db> --out <dir> [--host h] [--port p] [--sslmode m] [--sslrootcert ca.crt] [--database-for svc=db]... [--local]" >&2; exit 2; }
[[ "$host" =~ ^[A-Za-z0-9.-]+$ && "$port" =~ ^[0-9]+$ && "$database" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Invalid host, port or database name" >&2; exit 2; }
mkdir -p "$out"

password_for() {
  local login="$1" file="$out/$1.password"
  if [[ $local == 1 ]]; then printf 'local-%s-password' "$login" > "$file"
  elif [[ ! -s "$file" ]]; then
    # Letters and digits only, so it can sit in a URL without escaping.
    LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 40 > "$file"
  fi
  chmod 600 "$file"
  cat "$file"
}

make_login() {
  local login="$1" group="$2" password
  password="$(password_for "$login")"
  psql "$admin_url" -X -q -v ON_ERROR_STOP=1 -v login="$login" -v group="$group" -v pw="$password" -f - <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'login') AS create_login \gset
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'login') AS missing \gset
\if :missing
  :create_login;
\endif
ALTER ROLE :"login" LOGIN PASSWORD :'pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT :"group" TO :"login";
SQL
}

write_env() {
  local file="$1" login="$2" db="$3" password
  password="$(cat "$out/$login.password")"
  local query=""
  [[ -n "$sslmode" ]] && query="?sslmode=$sslmode"
  # Across hosts: --sslmode verify-full --sslrootcert /etc/adhyayaan/tls/ca.crt (the internal CA, deploy/pki/internal-ca.sh).
  [[ -n "$sslrootcert" ]] && query="${query:-?}${query:+&}sslrootcert=$sslrootcert"
  printf 'DATABASE_URL=postgresql://%s:%s@%s:%s/%s%s\n' "$login" "$password" "$host" "$port" "$db" "$query" > "$file"
  chmod 600 "$file"
}

database_of() {
  local pair
  for pair in $database_for; do [[ "${pair%%=*}" == "$1" ]] && { printf '%s' "${pair#*=}"; return; }; done
  printf '%s' "$database"
}

for service in "${SERVICES[@]}"; do
  db="$(database_of "$service")"
  [[ "$db" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Invalid database name for $service" >&2; exit 2; }
  make_login "adhyayaan_${service}_app" "adhyayaan_${service}"
  make_login "adhyayaan_${service}_migrate" "adhyayaan_${service}_owner"
  write_env "$out/$service.env" "adhyayaan_${service}_app" "$db"
  write_env "$out/$service.migrate.env" "adhyayaan_${service}_migrate" "$db"
done
make_login adhyayaan_monolith_app adhyayaan_monolith
write_env "$out/monolith.env" adhyayaan_monolith_app "$database"
echo "Logins ready; connection settings are in $out/<service>.env (runtime) and <service>.migrate.env (schema pushes)."
