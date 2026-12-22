#!/usr/bin/env bash
# The existing installation (/etc/apps/Adhyayaan-Internship-Hub, demo-v1.adhyayaan.com) is not deployed from this
# version on. It keeps running the release it has; this script used to push the schema to its database during every
# deploy, which is no longer done anywhere. The new architecture deploys to its own installation:
#   scripts/deploy-production.sh <sha>   (docs/production-deployment.md; schema changes: docs/schema-migrations.md)
set -euo pipefail
echo "This version does not deploy to /etc/apps/Adhyayaan-Internship-Hub. Use scripts/deploy-production.sh for app.adhyayaan.com." >&2
exit 1
