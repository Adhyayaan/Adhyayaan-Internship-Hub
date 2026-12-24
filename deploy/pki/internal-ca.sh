#!/usr/bin/env bash
# Adhyayaan's internal certificate authority for mutual TLS between processes (phase 6), and for Kafka, Postgres
# and Redis when they are reached across hosts. Runbook: docs/mtls.md.
#
#   internal-ca.sh init   --pki <dir>                                     create the CA (once; refuses if it exists)
#   internal-ca.sh issue  --pki <dir> --out <dir> --name <process> [--dns a,b] [--ip x,y] [--days N] [--owner user[:group]] [--bundle]
#   internal-ca.sh renew  --pki <dir> --out <dir> [--within-days N] [--days N]   reissue certificates in <out> that expire soon
#   internal-ca.sh status --out <dir>                                     subject, names and expiry of each certificate
#
# Leaf certificates are short-lived (default 30 days) and renewed when 10 days are left; run renew daily
# (deploy/systemd/adhyayaan-pki-renew.timer). Processes pick up replaced files within INTERNAL_TLS_CHECK_SECONDS
# (default 60) without restarting. Files are replaced atomically (written beside, then renamed), so a reader
# never sees half a certificate. Keys are ECDSA P-256: every client here (Node, librdkafka, Java, libpq) supports it.
# --bundle also writes <name>.pem (key then certificate), the PEM keystore format Kafka reads.
set -euo pipefail

die() { echo "internal-ca.sh: $*" >&2; exit 1; }
# Scratch directories (they hold key material) go however the script ends.
scratch=""
trap 'if [ -n "$scratch" ]; then rm -rf $scratch; fi' EXIT
command -v openssl >/dev/null || die "openssl is required"

cmd="${1:-}"; [ -n "$cmd" ] || die "usage: internal-ca.sh init|issue|renew|status [options] (see the header)"
shift
pki="" out="" name="" dns="" ip="" days=30 within=10 owner="" bundle=0
while [ $# -gt 0 ]; do
  case "$1" in
    --pki) pki="$2"; shift 2 ;;
    --out) out="$2"; shift 2 ;;
    --name) name="$2"; shift 2 ;;
    --dns) dns="$2"; shift 2 ;;
    --ip) ip="$2"; shift 2 ;;
    --days) days="$2"; shift 2 ;;
    --within-days) within="$2"; shift 2 ;;
    --owner) owner="$2"; shift 2 ;;
    --bundle) bundle=1; shift ;;
    *) die "unknown option $1" ;;
  esac
done
case "$days$within" in *[!0-9]*) die "--days and --within-days take whole numbers" ;; esac

# Serial numbers: random 16 bytes (positive).
serial() { echo "0x00$(openssl rand -hex 15)"; }

# Writes $2 from stdin-produced file $1 atomically, with mode $3, owned by --owner when given.
place() {
  local tmp="$1" target="$2" mode="$3"
  chmod "$mode" "$tmp"
  if [ -n "$owner" ]; then chown "$owner" "$tmp"; fi
  mv -f "$tmp" "$target"
}

issue_one() {
  local cn="$1" sans="$2"
  [ -f "$pki/ca.key" ] && [ -f "$pki/ca.crt" ] || die "no CA in $pki: run init first"
  mkdir -p "$out"
  case "$cn" in *[!a-z0-9-]*|"") die "--name must be a process name (letters, digits, -)" ;; esac
  local work; work="$(mktemp -d "$out/.issue-$cn.XXXXXX")"
  scratch="$scratch $work"
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$work/key" 2>/dev/null
  openssl req -new -key "$work/key" -subj "/O=Adhyayaan/OU=internal/CN=$cn" -out "$work/csr" 2>/dev/null
  cat > "$work/ext" <<EOF
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth, clientAuth
subjectAltName = $sans
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
EOF
  openssl x509 -req -in "$work/csr" -CA "$pki/ca.crt" -CAkey "$pki/ca.key" -set_serial "$(serial)" \
    -days "$days" -sha256 -extfile "$work/ext" -out "$work/crt" 2>/dev/null
  openssl verify -CAfile "$pki/ca.crt" "$work/crt" >/dev/null || die "the new certificate for $cn does not verify"
  cp "$pki/ca.crt" "$work/ca"
  place "$work/ca" "$out/ca.crt" 0644
  if [ "$bundle" = 1 ]; then
    cat "$work/key" "$work/crt" > "$work/pem"
    place "$work/pem" "$out/$cn.pem" 0400
  fi
  # Key before certificate: a reader that sees the new certificate always finds its key.
  place "$work/key" "$out/$cn.key" 0400
  place "$work/crt" "$out/$cn.crt" 0644
  rm -rf "$work"
  echo "issued $out/$cn.crt ($sans, $days days)"
}

sans_from_flags() {
  local list="DNS:$name" item
  local IFS=,
  for item in $dns; do [ -n "$item" ] && list="$list,DNS:$item"; done
  for item in $ip; do [ -n "$item" ] && list="$list,IP:$item"; done
  echo "$list"
}

# The subjectAltName of an existing certificate, as an openssl extension value.
sans_of() {
  openssl x509 -in "$1" -noout -ext subjectAltName 2>/dev/null | tail -n +2 | tr -d ' ' | sed -e 's/IPAddress:/IP:/g'
}

case "$cmd" in
  init)
    [ -n "$pki" ] || die "--pki is required"
    [ -e "$pki/ca.key" ] && die "$pki/ca.key exists; the CA is created only once"
    mkdir -p "$pki"; chmod 700 "$pki"
    work="$(mktemp -d "$pki/.init.XXXXXX")"; scratch="$work"
    openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$work/key" 2>/dev/null
    openssl req -x509 -new -key "$work/key" -sha256 -days 1825 -set_serial "$(serial)" \
      -subj "/O=Adhyayaan/OU=internal/CN=Adhyayaan internal CA" \
      -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" \
      -addext "subjectKeyIdentifier=hash" -out "$work/crt" 2>/dev/null
    chmod 400 "$work/key"; chmod 644 "$work/crt"
    mv "$work/key" "$pki/ca.key"; mv "$work/crt" "$pki/ca.crt"; rmdir "$work"
    echo "created $pki/ca.crt (5 years); keep $pki/ca.key on this host only"
    ;;
  issue)
    [ -n "$pki" ] && [ -n "$out" ] && [ -n "$name" ] || die "issue needs --pki, --out and --name"
    issue_one "$name" "$(sans_from_flags)"
    ;;
  renew)
    [ -n "$pki" ] && [ -n "$out" ] || die "renew needs --pki and --out"
    renewed=0 given_owner="$owner"
    for crt in "$out"/*.crt; do
      [ -f "$crt" ] || continue
      base="$(basename "$crt" .crt)"
      [ "$base" = ca ] && continue
      if openssl x509 -in "$crt" -noout -checkend $((within * 86400)) >/dev/null; then continue; fi
      bundle=0; [ -f "$out/$base.pem" ] && bundle=1
      owner="$given_owner"
      if [ -z "$owner" ]; then owner="$(stat -c '%U:%G' "$out/$base.key" 2>/dev/null || stat -f '%Su:%Sg' "$out/$base.key")"; fi
      issue_one "$base" "$(sans_of "$crt")"
      renewed=$((renewed + 1))
    done
    echo "renewed $renewed certificate(s) in $out"
    ;;
  status)
    [ -n "$out" ] || die "status needs --out"
    for crt in "$out"/*.crt; do
      [ -f "$crt" ] || continue
      printf '%s\t%s\t%s\n' "$(basename "$crt")" "$(openssl x509 -in "$crt" -noout -enddate | cut -d= -f2)" "$(sans_of "$crt")"
    done
    ;;
  *) die "unknown command $cmd" ;;
esac
