#!/usr/bin/env bash
# The new production installation's schema changes, by an operator only (docs/schema-migrations.md).
# Migration commands run as root only: the migration logins in /etc/adhyayaan-production/db are root-only (deploys
# check through the root helper's check-migrations instead). `content` runs as root or as Courses' own user.
#
#   sudo scripts/production-migrations.sh status                                 applied and pending per service
#   sudo scripts/production-migrations.sh check                                  exit 1 if anything is pending (deploys)
#   sudo scripts/production-migrations.sh plan                                   the pending SQL and its plan hash
#   sudo scripts/production-migrations.sh apply --approve <hash> --by "<name>"   after a backup; exactly the reviewed plan
#   sudo scripts/production-migrations.sh content                                add missing course content (deploys)
set -Eeuo pipefail
me="$(id -un)"
APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ETC=/etc/adhyayaan-production
[[ "$APP" == /etc/apps/Adhyayaan-Production ]] || { echo "Run the copy in /etc/apps/Adhyayaan-Production." >&2; exit 1; }
cd "$APP/scripts"
command="${1:-status}"; shift || true
case "$command" in
  status|check|plan|apply)
    [[ "$me" == root ]] || { echo "Run as root (sudo)." >&2; exit 1; }
    # create-databases.sh --shared-login leaves this marker: one existing login owns all nine databases.
    if [[ -f "$ETC/db/shared-login" ]]; then roles=(--single-login); else roles=(--role-prefix adhyayaan_prod); fi
    exec pnpm --silent exec tsx ../artifacts/api-server/tools/migrate.mts "$command" --env-dir "$ETC/db" "${roles[@]}" "$@" ;;
  content)
    [[ "$me" == root || "$me" == adhyayaan-prod-courses ]] || { echo "Run as root or adhyayaan-prod-courses." >&2; exit 1; }
    # As Courses' runtime login, with this installation's storage settings (S3 when S3_BUCKET is set).
    set -a; source "$ETC/app.env"; source "$ETC/courses.db.env"; set +a
    # tsx directly: pnpm 12 checks dependencies before a script and would try to write a store in this user's home.
    exec timeout 300 ./node_modules/.bin/tsx ../artifacts/api-server/src/scripts/seed-content.ts ;;
  *) echo "Usage: $0 status|check|plan|apply|content" >&2; exit 2 ;;
esac
