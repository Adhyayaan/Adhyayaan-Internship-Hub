#!/usr/bin/env bash
# Adhyayaan: Kafka topics and ACLs for the nine <service>_service users, on the broker's own host.
# Generated from artifacts/api-server/tools/kafka-manifest.mts (KAFKA_USER_FORMAT={service}_service).
#
#   sudo bash adhyayaan-kafka-provision.sh
#
# Only creates what is missing and adds missing ACLs; safe to run again. Never formats storage, never touches SCRAM
# users or passwords, never deletes a topic or an ACL, never changes partitions. Administers over the loopback
# listener only. Ends with an independent read-back: exit 0 only if every topic and every ACL is verified.
set -Eeuo pipefail
umask 077
BOOTSTRAP="${BOOTSTRAP:-127.0.0.1:9092}"
CONFIG="${CONFIG:-/etc/kafka/admin.properties}"
RUN_AS="${RUN_AS:-root}"
die() { echo "ERROR: $*" >&2; exit 1; }
[[ "$BOOTSTRAP" =~ ^(127\.0\.0\.1|localhost):[0-9]+$ ]] || die "BOOTSTRAP must be a loopback address (got $BOOTSTRAP)."
[[ "$(id -un)" == "$RUN_AS" ]] || die "run as $RUN_AS: sudo bash $0"
BIN=""
for dir in "${KAFKA_BIN:-}" /opt/kafka/bin /usr/local/kafka/bin /usr/share/kafka/bin; do
  [[ -n "$dir" && -x "$dir/kafka-topics.sh" && -x "$dir/kafka-acls.sh" && -x "$dir/kafka-configs.sh" ]] && { BIN="$dir"; break; }
done
[[ -n "$BIN" ]] || die "Kafka's bin directory not found; set KAFKA_BIN=/path/to/kafka/bin."
[[ -r "$CONFIG" ]] || die "$CONFIG is not readable by $(id -un)."
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
kt() { "$BIN/kafka-topics.sh" --bootstrap-server "$BOOTSTRAP" --command-config "$CONFIG" "$@"; }
kc() { "$BIN/kafka-configs.sh" --bootstrap-server "$BOOTSTRAP" --command-config "$CONFIG" "$@"; }
ka() { "$BIN/kafka-acls.sh" --bootstrap-server "$BOOTSTRAP" --command-config "$CONFIG" "$@"; }

# name partitions retention.ms (every topic: replication factor 1, min.insync.replicas 1, cleanup.policy delete)
cat > "$work/topics" <<'TOPICS'
identity.events.v1 6 604800000
profile.events.v1 6 604800000
courses.events.v1 6 604800000
reels.events.v1 6 604800000
learning.events.v1 6 604800000
projects.events.v1 6 604800000
communication.events.v1 6 604800000
ai.events.v1 6 604800000
jobhunt.events.v1 6 604800000
profile.retry.v1 6 604800000
profile.dlq.v1 6 7776000000
notifications.retry.v1 6 604800000
notifications.dlq.v1 6 7776000000
identity-directory.retry.v1 6 604800000
identity-directory.dlq.v1 6 7776000000
profile-directory.retry.v1 6 604800000
profile-directory.dlq.v1 6 7776000000
learning-directory.retry.v1 6 604800000
learning-directory.dlq.v1 6 7776000000
communication-directory.retry.v1 6 604800000
communication-directory.dlq.v1 6 7776000000
projects-directory.retry.v1 6 604800000
projects-directory.dlq.v1 6 7776000000
profile-erasure.retry.v1 6 604800000
profile-erasure.dlq.v1 6 7776000000
courses-erasure.retry.v1 6 604800000
courses-erasure.dlq.v1 6 7776000000
reels-erasure.retry.v1 6 604800000
reels-erasure.dlq.v1 6 7776000000
learning-erasure.retry.v1 6 604800000
learning-erasure.dlq.v1 6 7776000000
projects-erasure.retry.v1 6 604800000
projects-erasure.dlq.v1 6 7776000000
communication-erasure.retry.v1 6 604800000
communication-erasure.dlq.v1 6 7776000000
ai-erasure.retry.v1 6 604800000
ai-erasure.dlq.v1 6 7776000000
jobhunt-erasure.retry.v1 6 604800000
jobhunt-erasure.dlq.v1 6 7776000000
identity-erasure.retry.v1 6 604800000
identity-erasure.dlq.v1 6 7776000000
ai-usage.retry.v1 6 604800000
ai-usage.dlq.v1 6 7776000000
identity-assessments.retry.v1 6 604800000
identity-assessments.dlq.v1 6 7776000000
TOPICS
# resource-type name principal operations, as kafka-acls.sh --operation takes them (all ALLOW, host *, literal names)
cat > "$work/acls" <<'ACLS'
CLUSTER kafka-cluster identity_service IdempotentWrite
TOPIC identity.events.v1 identity_service Write,Describe
TOPIC learning.events.v1 identity_service Read,Describe
TOPIC identity-directory.retry.v1 identity_service Read,Write,Describe
TOPIC identity-directory.dlq.v1 identity_service Write,Describe
GROUP identity-directory identity_service Read,Describe
GROUP identity-directory.retry identity_service Read,Describe
TOPIC profile.events.v1 identity_service Read,Describe
TOPIC courses.events.v1 identity_service Read,Describe
TOPIC reels.events.v1 identity_service Read,Describe
TOPIC learning.events.v1 identity_service Read,Describe
TOPIC projects.events.v1 identity_service Read,Describe
TOPIC communication.events.v1 identity_service Read,Describe
TOPIC ai.events.v1 identity_service Read,Describe
TOPIC jobhunt.events.v1 identity_service Read,Describe
TOPIC identity-erasure.retry.v1 identity_service Read,Write,Describe
TOPIC identity-erasure.dlq.v1 identity_service Write,Describe
GROUP identity-erasure identity_service Read,Describe
GROUP identity-erasure.retry identity_service Read,Describe
TOPIC learning.events.v1 identity_service Read,Describe
TOPIC profile.events.v1 identity_service Read,Describe
TOPIC identity-assessments.retry.v1 identity_service Read,Write,Describe
TOPIC identity-assessments.dlq.v1 identity_service Write,Describe
GROUP identity-assessments identity_service Read,Describe
GROUP identity-assessments.retry identity_service Read,Describe
CLUSTER kafka-cluster profile_service IdempotentWrite
TOPIC profile.events.v1 profile_service Write,Describe
TOPIC identity.events.v1 profile_service Read,Describe
TOPIC courses.events.v1 profile_service Read,Describe
TOPIC reels.events.v1 profile_service Read,Describe
TOPIC learning.events.v1 profile_service Read,Describe
TOPIC projects.events.v1 profile_service Read,Describe
TOPIC communication.events.v1 profile_service Read,Describe
TOPIC ai.events.v1 profile_service Read,Describe
TOPIC jobhunt.events.v1 profile_service Read,Describe
TOPIC profile.retry.v1 profile_service Read,Write,Describe
TOPIC profile.dlq.v1 profile_service Write,Describe
GROUP profile profile_service Read,Describe
GROUP profile.retry profile_service Read,Describe
TOPIC identity.events.v1 profile_service Read,Describe
TOPIC learning.events.v1 profile_service Read,Describe
TOPIC profile-directory.retry.v1 profile_service Read,Write,Describe
TOPIC profile-directory.dlq.v1 profile_service Write,Describe
GROUP profile-directory profile_service Read,Describe
GROUP profile-directory.retry profile_service Read,Describe
TOPIC identity.events.v1 profile_service Read,Describe
TOPIC profile-erasure.retry.v1 profile_service Read,Write,Describe
TOPIC profile-erasure.dlq.v1 profile_service Write,Describe
GROUP profile-erasure profile_service Read,Describe
GROUP profile-erasure.retry profile_service Read,Describe
CLUSTER kafka-cluster courses_service IdempotentWrite
TOPIC courses.events.v1 courses_service Write,Describe
TOPIC identity.events.v1 courses_service Read,Describe
TOPIC courses-erasure.retry.v1 courses_service Read,Write,Describe
TOPIC courses-erasure.dlq.v1 courses_service Write,Describe
GROUP courses-erasure courses_service Read,Describe
GROUP courses-erasure.retry courses_service Read,Describe
CLUSTER kafka-cluster reels_service IdempotentWrite
TOPIC reels.events.v1 reels_service Write,Describe
TOPIC identity.events.v1 reels_service Read,Describe
TOPIC reels-erasure.retry.v1 reels_service Read,Write,Describe
TOPIC reels-erasure.dlq.v1 reels_service Write,Describe
GROUP reels-erasure reels_service Read,Describe
GROUP reels-erasure.retry reels_service Read,Describe
CLUSTER kafka-cluster learning_service IdempotentWrite
TOPIC learning.events.v1 learning_service Write,Describe
TOPIC identity.events.v1 learning_service Read,Describe
TOPIC learning-directory.retry.v1 learning_service Read,Write,Describe
TOPIC learning-directory.dlq.v1 learning_service Write,Describe
GROUP learning-directory learning_service Read,Describe
GROUP learning-directory.retry learning_service Read,Describe
TOPIC identity.events.v1 learning_service Read,Describe
TOPIC learning-erasure.retry.v1 learning_service Read,Write,Describe
TOPIC learning-erasure.dlq.v1 learning_service Write,Describe
GROUP learning-erasure learning_service Read,Describe
GROUP learning-erasure.retry learning_service Read,Describe
CLUSTER kafka-cluster projects_service IdempotentWrite
TOPIC projects.events.v1 projects_service Write,Describe
TOPIC identity.events.v1 projects_service Read,Describe
TOPIC learning.events.v1 projects_service Read,Describe
TOPIC projects-directory.retry.v1 projects_service Read,Write,Describe
TOPIC projects-directory.dlq.v1 projects_service Write,Describe
GROUP projects-directory projects_service Read,Describe
GROUP projects-directory.retry projects_service Read,Describe
TOPIC identity.events.v1 projects_service Read,Describe
TOPIC projects-erasure.retry.v1 projects_service Read,Write,Describe
TOPIC projects-erasure.dlq.v1 projects_service Write,Describe
GROUP projects-erasure projects_service Read,Describe
GROUP projects-erasure.retry projects_service Read,Describe
CLUSTER kafka-cluster communication_service IdempotentWrite
TOPIC communication.events.v1 communication_service Write,Describe
TOPIC identity.events.v1 communication_service Read,Describe
TOPIC profile.events.v1 communication_service Read,Describe
TOPIC courses.events.v1 communication_service Read,Describe
TOPIC reels.events.v1 communication_service Read,Describe
TOPIC learning.events.v1 communication_service Read,Describe
TOPIC projects.events.v1 communication_service Read,Describe
TOPIC ai.events.v1 communication_service Read,Describe
TOPIC jobhunt.events.v1 communication_service Read,Describe
TOPIC notifications.retry.v1 communication_service Read,Write,Describe
TOPIC notifications.dlq.v1 communication_service Write,Describe
GROUP notifications communication_service Read,Describe
GROUP notifications.retry communication_service Read,Describe
TOPIC identity.events.v1 communication_service Read,Describe
TOPIC learning.events.v1 communication_service Read,Describe
TOPIC communication-directory.retry.v1 communication_service Read,Write,Describe
TOPIC communication-directory.dlq.v1 communication_service Write,Describe
GROUP communication-directory communication_service Read,Describe
GROUP communication-directory.retry communication_service Read,Describe
TOPIC identity.events.v1 communication_service Read,Describe
TOPIC communication-erasure.retry.v1 communication_service Read,Write,Describe
TOPIC communication-erasure.dlq.v1 communication_service Write,Describe
GROUP communication-erasure communication_service Read,Describe
GROUP communication-erasure.retry communication_service Read,Describe
CLUSTER kafka-cluster ai_service IdempotentWrite
TOPIC ai.events.v1 ai_service Write,Describe
TOPIC identity.events.v1 ai_service Read,Describe
TOPIC ai-erasure.retry.v1 ai_service Read,Write,Describe
TOPIC ai-erasure.dlq.v1 ai_service Write,Describe
GROUP ai-erasure ai_service Read,Describe
GROUP ai-erasure.retry ai_service Read,Describe
TOPIC ai.events.v1 ai_service Read,Describe
TOPIC learning.events.v1 ai_service Read,Describe
TOPIC projects.events.v1 ai_service Read,Describe
TOPIC jobhunt.events.v1 ai_service Read,Describe
TOPIC courses.events.v1 ai_service Read,Describe
TOPIC ai-usage.retry.v1 ai_service Read,Write,Describe
TOPIC ai-usage.dlq.v1 ai_service Write,Describe
GROUP ai-usage ai_service Read,Describe
GROUP ai-usage.retry ai_service Read,Describe
CLUSTER kafka-cluster jobhunt_service IdempotentWrite
TOPIC jobhunt.events.v1 jobhunt_service Write,Describe
TOPIC identity.events.v1 jobhunt_service Read,Describe
TOPIC jobhunt-erasure.retry.v1 jobhunt_service Read,Write,Describe
TOPIC jobhunt-erasure.dlq.v1 jobhunt_service Write,Describe
GROUP jobhunt-erasure jobhunt_service Read,Describe
GROUP jobhunt-erasure.retry jobhunt_service Read,Describe
ACLS

# Topic state from one --describe: "name partitions replication-factor configs"
describe_topics() {
  kt --describe --exclude-internal 2>/dev/null | awk '
    /^Topic: / {
      name = ""; parts = ""; rf = ""; cfg = "";
      for (i = 1; i <= NF; i++) {
        if ($i == "Topic:") name = $(i + 1);
        if ($i == "PartitionCount:") parts = $(i + 1);
        if ($i == "ReplicationFactor:") rf = $(i + 1);
        if ($i == "Configs:") cfg = $(i + 1);
      }
      if (name != "") print name, parts, rf, (cfg == "" ? "-" : cfg);
    }'
}
# ACL state from one --list: "TYPE|name|PATTERN|principal|host|OPERATION|PERMISSION"
list_acls() {
  ka --list 2>/dev/null | awk '
    /^Current ACLs for resource/ {
      match($0, /resourceType=[A-Z_]+/); type = substr($0, RSTART + 13, RLENGTH - 13);
      match($0, /, name=[^,]+/); name = substr($0, RSTART + 7, RLENGTH - 7);
      match($0, /patternType=[A-Z_]+/); pattern = substr($0, RSTART + 12, RLENGTH - 12);
      next
    }
    /principal=/ {
      match($0, /principal=[^,]+/); p = substr($0, RSTART + 10, RLENGTH - 10);
      match($0, /host=[^,]+/); h = substr($0, RSTART + 5, RLENGTH - 5);
      match($0, /operation=[A-Z_]+/); o = substr($0, RSTART + 10, RLENGTH - 10);
      match($0, /permissionType=[A-Z]+/); t = substr($0, RSTART + 15, RLENGTH - 15);
      print type "|" name "|" pattern "|" p "|" h "|" o "|" t
    }'
}
# kafka-acls.sh --list spells operations IDEMPOTENT_WRITE where --operation takes IdempotentWrite.
listed() { sed 's/\([a-z]\)\([A-Z]\)/\1_\2/g' <<< "$1" | tr '[:lower:]' '[:upper:]'; }
config_ok() { # configs retention -> 0 if all three settings match
  local cfg=",$1," retention="$2"
  [[ "$cfg" == *",retention.ms=$retention,"* && "$cfg" == *",min.insync.replicas=1,"* && "$cfg" == *",cleanup.policy=delete,"* ]]
}

echo "== Broker $BOOTSTRAP (bin $BIN, as $(id -un))"
kt --list --exclude-internal > "$work/existing" || die "cannot reach the broker at $BOOTSTRAP with $CONFIG."

echo "== Topics"
created=0; altered=0
while read -r name partitions retention; do
  if ! grep -qxF "$name" "$work/existing"; then
    kt --create --if-not-exists --topic "$name" --partitions "$partitions" --replication-factor 1 \
      --config "retention.ms=$retention" --config min.insync.replicas=1 --config cleanup.policy=delete >/dev/null
    echo "created $name"; created=$((created + 1))
  fi
done < "$work/topics"
describe_topics > "$work/described"
while read -r name partitions retention; do
  cfg="$(awk -v n="$name" '$1 == n { print $4 }' "$work/described")"
  if ! config_ok "$cfg" "$retention"; then
    kc --alter --entity-type topics --entity-name "$name" \
      --add-config "retention.ms=$retention,min.insync.replicas=1,cleanup.policy=delete" >/dev/null
    echo "settings applied to $name"; altered=$((altered + 1))
  fi
done < "$work/topics"
echo "topics created: $created, settings corrected: $altered"

echo "== ACLs"
list_acls > "$work/current"
added=0
while read -r type name principal operations; do
  missing=()
  for op in ${operations//,/ }; do
    grep -qxF "$type|$name|LITERAL|User:$principal|*|$(listed "$op")|ALLOW" "$work/current" || missing+=(--operation "$op")
  done
  ((${#missing[@]})) || continue
  case "$type" in
    CLUSTER) resource=(--cluster) ;;
    TOPIC) resource=(--topic "$name" --resource-pattern-type literal) ;;
    GROUP) resource=(--group "$name" --resource-pattern-type literal) ;;
    *) die "unexpected resource type $type" ;;
  esac
  ka --add --force --allow-principal "User:$principal" --allow-host '*' "${missing[@]}" "${resource[@]}" >/dev/null
  echo "added $((${#missing[@]} / 2)) to $principal on $type $name"; added=$((added + ${#missing[@]} / 2))
done < "$work/acls"
echo "ACL rules added: $added"

echo "== Verification (read back from the broker)"
describe_topics > "$work/described"
list_acls > "$work/current"
problems=0; topics_ok=0; rules_ok=0; rules=0; entries=0
while read -r name partitions retention; do
  line="$(awk -v n="$name" '$1 == n' "$work/described")"
  if [[ -z "$line" ]]; then echo "MISSING topic $name"; problems=$((problems + 1)); continue; fi
  read -r _ got_parts got_rf got_cfg <<< "$line"
  if [[ "$got_parts" != "$partitions" ]]; then echo "WRONG partitions on $name: $got_parts (expected $partitions; not changed by this script)"; problems=$((problems + 1)); continue; fi
  if [[ "$got_rf" != 1 ]]; then echo "WRONG replication factor on $name: $got_rf"; problems=$((problems + 1)); continue; fi
  if ! config_ok "$got_cfg" "$retention"; then echo "WRONG settings on $name: $got_cfg"; problems=$((problems + 1)); continue; fi
  topics_ok=$((topics_ok + 1))
done < "$work/topics"
while read -r type name principal operations; do
  entries=$((entries + 1))
  for op in ${operations//,/ }; do
    rules=$((rules + 1))
    if grep -qxF "$type|$name|LITERAL|User:$principal|*|$(listed "$op")|ALLOW" "$work/current"; then rules_ok=$((rules_ok + 1));
    else echo "MISSING ACL $principal $op on $type $name"; problems=$((problems + 1)); fi
  done
done < "$work/acls"
denies="$(grep -c '|DENY$' "$work/current" || true)"
total_topics="$(wc -l < "$work/topics" | tr -d ' ')"
echo "topics verified: $topics_ok/$total_topics (6 partitions, replication 1, retention, min.insync.replicas=1, cleanup.policy=delete)"
echo "ACL entries: $entries, rules verified: $rules_ok/$rules"
[[ "$denies" == 0 ]] || echo "note: $denies DENY rules exist on the broker (not created by this script); a DENY overrides these ALLOWs"
if ((problems)); then echo "NOT VERIFIED: $problems problems above."; exit 1; fi
echo "VERIFIED: every topic and every ACL is in place."
