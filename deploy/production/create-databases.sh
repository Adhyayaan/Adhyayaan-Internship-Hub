#!/usr/bin/env bash
# The new production installation's nine service databases and their logins, on the existing Postgres server, beside
# (never inside) the existing installation's database. Run as root on the database host; idempotent.
#
#   deploy/production/create-databases.sh [--host 127.0.0.1] [--port 5432]
#   deploy/production/create-databases.sh --shared-login <login> [--host ...] [--port ...]
#
# --shared-login: the nine databases already exist and are owned by one existing login (which may own other databases
# too). No roles are created and nothing in Postgres changes: it asks for that login's password once (kept in
# db/shared-login.password, 0600 root), checks the login owns each database, and writes the same env files with it.
# Every process then uses that one login, so the database no longer keeps services out of each other's tables.
#
# Per service (identity profile courses reels learning projects communication ai jobhunt):
#   database   adhyayaan_prod_<service>          owned by adhyayaan_prod_<service>_owner, CONNECT for its roles only
#   runtime    adhyayaan_prod_<service>_app      IN ROLE adhyayaan_prod_<service>: read and write rows, never the schema
#   migration  adhyayaan_prod_<service>_migrate  IN ROLE adhyayaan_prod_<service>_owner: used only by tools/migrate.mts
# Writes /etc/adhyayaan-production/db/<service>.env and <service>.migrate.env (DATABASE_URL=..., 0600 root) and each
# process's copy /etc/adhyayaan-production/<process>.db.env (install-users.sh gives it to the process's user).
# A password is generated once and kept; rerunning re-applies it. Schemas are created only by the approved migrations
# (tools/migrate.mts), never here. The existing database, its roles and its data are not read or changed.
set -Eeuo pipefail
umask 077
[[ "$(id -u)" == 0 ]] || { echo "Run as root." >&2; exit 1; }
host=127.0.0.1 port=5432 shared=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --host) host="$2"; shift 2 ;;
    --port) port="$2"; shift 2 ;;
    --shared-login) shared="$2"; shift 2 ;;
    *) echo "Usage: $0 [--host h] [--port p] [--shared-login <login>]" >&2; exit 2 ;;
  esac
done
[[ "$host" =~ ^[A-Za-z0-9.-]+$ && "$port" =~ ^[0-9]+$ ]] || { echo "Invalid host or port" >&2; exit 2; }

ETC=/etc/adhyayaan-production
SERVICES=(identity profile courses reels learning projects communication ai jobhunt)
install -d -m 0700 "$ETC/db"
psql_admin() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 "$@"; }

if [[ -n "$shared" ]]; then
  [[ "$shared" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Invalid login name: $shared" >&2; exit 2; }
  file="$ETC/db/shared-login.password"
  if [[ ! -s "$file" ]]; then
    read -r -s -p "Password for $shared: " pw; echo
    [[ -n "$pw" ]] || { echo "No password given." >&2; exit 1; }
    printf '%s' "$pw" > "$file"
  fi
  chmod 600 "$file"
  encoded="$(node -e 'process.stdout.write(encodeURIComponent(require("fs").readFileSync(process.argv[1], "utf8")))' "$file")"
  for service in "${SERVICES[@]}"; do
    database="adhyayaan_prod_${service}"
    owns="$(PGPASSWORD="$(cat "$file")" psql -X -At -h "$host" -p "$port" -U "$shared" -d "$database" \
      -c "SELECT pg_get_userbyid(datdba) = current_user FROM pg_database WHERE datname = current_database()")" \
      || { echo "$service: $shared cannot connect to $database on $host:$port (password, pg_hba.conf?)." >&2; exit 1; }
    [[ "$owns" == t ]] || { echo "$service: $database is not owned by $shared." >&2; exit 1; }
    printf 'DATABASE_URL=postgresql://%s:%s@%s:%s/%s\n' "$shared" "$encoded" "$host" "$port" "$database" > "$ETC/db/$service.env"
    cp "$ETC/db/$service.env" "$ETC/db/$service.migrate.env"
    chmod 600 "$ETC/db/$service.env" "$ETC/db/$service.migrate.env"
    install -m 0400 "$ETC/db/$service.env" "$ETC/$service.db.env"
    echo "$service: $database (owned by $shared) ready"
  done
  install -m 0400 "$ETC/db/jobhunt.env" "$ETC/jobhunt-worker.db.env"
  touch "$ETC/db/shared-login"   # production-migrations.sh then runs migrations as this login (--single-login)
  echo "Done. Next: sudo /etc/apps/Adhyayaan-Production/scripts/production-migrations.sh status"
  exit 0
fi

password_for() {
  local file="$ETC/db/$1.password"
  [[ -s "$file" ]] || LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 40 > "$file"
  chmod 600 "$file"
  cat "$file"
}

for service in "${SERVICES[@]}"; do
  group="adhyayaan_prod_${service}" owner="adhyayaan_prod_${service}_owner"
  app="${group}_app" migrate="${group}_migrate" database="adhyayaan_prod_${service}"
  app_pw="$(password_for "$app")" migrate_pw="$(password_for "$migrate")"
  psql_admin -d postgres -v group="$group" -v owner="$owner" -v app="$app" -v migrate="$migrate" -v app_pw="$app_pw" -v migrate_pw="$migrate_pw" -v database="$database" <<'SQL'
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'group') AS missing \gset
\if :missing
  SELECT format('CREATE ROLE %I NOLOGIN', :'group') \gexec
\endif
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'owner') AS missing \gset
\if :missing
  SELECT format('CREATE ROLE %I NOLOGIN', :'owner') \gexec
\endif
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app') AS missing \gset
\if :missing
  SELECT format('CREATE ROLE %I LOGIN', :'app') \gexec
\endif
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'migrate') AS missing \gset
\if :missing
  SELECT format('CREATE ROLE %I LOGIN', :'migrate') \gexec
\endif
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', :'app', :'app_pw') \gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', :'migrate', :'migrate_pw') \gexec
SELECT format('GRANT %I TO %I', :'group', :'app') \gexec
SELECT format('GRANT %I TO %I', :'owner', :'migrate') \gexec
SELECT NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'database') AS missing \gset
\if :missing
  SELECT format('CREATE DATABASE %I OWNER %I', :'database', :'owner') \gexec
\endif
SELECT format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', :'database') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I, %I', :'database', :'group', :'owner') \gexec
SQL
  psql_admin -d "$database" -v group="$group" -v owner="$owner" <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('GRANT USAGE, CREATE ON SCHEMA public TO %I', :'owner') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'group') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'owner', :'group') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'owner', :'group') \gexec
SQL
  printf 'DATABASE_URL=postgresql://%s:%s@%s:%s/%s\n' "$app" "$app_pw" "$host" "$port" "$database" > "$ETC/db/$service.env"
  printf 'DATABASE_URL=postgresql://%s:%s@%s:%s/%s\n' "$migrate" "$migrate_pw" "$host" "$port" "$database" > "$ETC/db/$service.migrate.env"
  chmod 600 "$ETC/db/$service.env" "$ETC/db/$service.migrate.env"
  install -m 0400 "$ETC/db/$service.env" "$ETC/$service.db.env"
  echo "$service: $database ready"
done
# The JobHunt worker runs JobHunt's schedules on JobHunt's database.
install -m 0400 "$ETC/db/jobhunt.env" "$ETC/jobhunt-worker.db.env"
echo "Done. Next: review and apply the migrations (docs/production-deployment.md, step 6)."
