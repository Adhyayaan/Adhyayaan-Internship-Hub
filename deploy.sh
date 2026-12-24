#!/usr/bin/env bash
# Deploys the latest commit on main to https://app.adhyayaan.com (docs/production-deployment.md).
#
#   /etc/apps/Adhyayaan-Production/deploy.sh            # deploy origin/main if it is not already live
#   /etc/apps/Adhyayaan-Production/deploy.sh --force    # rebuild and restart even if it is
#
# Run on the server as the deploy user (ubuntu), not root. It fetches main and hands the commit to
# scripts/deploy-production.sh, which builds, refuses pending migrations, backs up the nine databases,
# restarts the services (Courses first, gateway last) and checks the site. demo-v1.adhyayaan.com,
# adhyayaan.com and the shared Postgres, Kafka, Redis and Tempo are never touched.
set -Eeuo pipefail
APP=/etc/apps/Adhyayaan-Production
force=false
case "${1:-}" in
  "") ;;
  --force) force=true ;;
  *) echo "Usage: $0 [--force]" >&2; exit 2 ;;
esac
[[ $EUID -ne 0 ]] || { echo "Run as the deploy user (ubuntu), not root: it uses sudo only for the allowed steps." >&2; exit 1; }
cd "$APP"

# One deploy at a time: a second run would restart services under the first.
exec 9>/run/lock/adhyayaan-prod-deploy.lock
flock -n 9 || { echo "Another deployment is running." >&2; exit 1; }

echo "Fetching main..."
git fetch --quiet origin main
sha="$(git rev-parse FETCH_HEAD)"
live="$(git rev-parse HEAD)"
if [[ "$sha" == "$live" && "$force" == false ]]; then
  echo "Already live: $sha ($(git log -1 --format=%s "$sha")). Use --force to redeploy."
  exit 0
fi
echo "Live: $(git log -1 --format='%h %s' "$live")"
echo "New:  $(git log -1 --format='%h %s' "$sha")"

# The new commit's own deploy steps, so a change to them takes effect in this deployment.
git cat-file -e "$sha:scripts/deploy-production.sh"
bash <(git show "$sha:scripts/deploy-production.sh") "$sha"
