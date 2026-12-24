#!/usr/bin/env bash
# Daily certificate renewal on the CA host (deploy/systemd/adhyayaan-pki-renew.timer). Renews this host's
# certificates in /etc/adhyayaan/tls, then each other host's set kept in /etc/adhyayaan/pki/hosts/<host>/, copies a
# renewed set to that host's /etc/adhyayaan/tls over SSH and runs its after-hook. Runbook: docs/mtls.md.
#   /etc/adhyayaan/pki/hosts/<host>/          certificates issued for <host> (internal-ca.sh issue --out ...)
#   /etc/adhyayaan/pki/hosts/<host>.after     optional: a command run on <host> after a copy, e.g.
#                                             "/etc/apps/Adhyayaan-Internship-Hub/deploy/systemd/install-users.sh && systemctl reload postgresql"
# Adhyayaan processes pick up new files by themselves (INTERNAL_TLS_CHECK_SECONDS).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PKI="${PKI_DIR:-/etc/adhyayaan/pki}"
LOCAL_TLS="${LOCAL_TLS_DIR:-/etc/adhyayaan/tls}"

renewed() { "$HERE/internal-ca.sh" renew --pki "$PKI" --out "$1" | tail -1 | grep -qv '^renewed 0 '; }

if [[ -d "$LOCAL_TLS" ]] && renewed "$LOCAL_TLS" && [[ -f "$PKI/local.after" ]]; then bash -c "$(cat "$PKI/local.after")"; fi

for dir in "$PKI"/hosts/*/; do
  [[ -d "$dir" ]] || continue
  host="$(basename "$dir")"
  renewed "$dir" || continue
  # Contents only, no owners (user ids differ between hosts); the after-hook sets ownership there.
  rsync -rt --chmod=D750,F600 "$dir" "root@$host:/etc/adhyayaan/tls/"
  if [[ -f "$PKI/hosts/$host.after" ]]; then ssh "root@$host" "$(cat "$PKI/hosts/$host.after")"; fi
  echo "renewed and copied to $host"
done
