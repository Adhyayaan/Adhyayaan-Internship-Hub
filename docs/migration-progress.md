# Microservices migration: progress record

**Plan:** [communication-migration-plan.md](communication-migration-plan.md) · **Design:** [service-design.md](service-design.md) · **Data ownership report:** [service-data-access.md](service-data-access.md)
**Branch:** `feat/microservices`. Nothing on this branch has been deployed.

This file records what is built, how it was verified, what is still open, and what needs an operator. Update it in the same change as the work it describes.

## Status

| Phase | Scope | Code | Verified locally | Production |
| --- | --- | --- | --- | --- |
| 0 | Contracts, Ed25519 service identity, gRPC framework, tracing | Done | Yes (section "Test results") | Not deployed |
| 1 | Kafka transport for the outbox | Done | Yes (`tests/kafka-events.test.ts`, `tests/services.test.ts`) | Not deployed |
| 2 | Remove cross-service table access, account erasure | Done: 0 cross-service table uses (191 at the audit, 183 when this phase started) | Yes | Not deployed |
| 3 | Per-service roles and credentials on the shared database; cross-owner foreign keys dropped | Done | Yes: every process of `services.test.ts` runs on its own role | Not deployed; needs the 1-week observation (see "Blocked on operator") |
| 4 | Database per service: cutover and rollback | Done: `tools/database-move.mts`, runbook [database-moves.md](database-moves.md) | Yes: `tests/database-move.test.ts`, two full cycles on a throwaway cluster | Not moved; each service needs its 14-day window (see "Blocked on operator") |
| 5 | Redis: rate limits and AI lock, per-limiter failure policies | Done ([redis-operations.md](redis-operations.md)) | Yes: `tests/limits.test.ts` (two replicas, outages, rollback switch, production ACL) | Not deployed |
| 6 | mTLS between processes; TLS to Kafka, Postgres, Redis across hosts; private networking; dedicated Linux users | Done ([mtls.md](mtls.md)) | Yes: `tests/mtls.test.ts`, `tests/kafka-tls.test.ts`, `tests/stores-tls.test.ts`; `install-users.sh` in an Ubuntu container | Not deployed; on one host it stays on loopback until a second host is added |

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | **The gateway keeps forwarding REST to services; gRPC is only for calls between services.** | Keeps the OpenAPI contract, the generated hooks and about 190 handlers unchanged. |
| D2 | **ConnectRPC (`@connectrpc/connect-node`) speaking the gRPC protocol over HTTP/2.** Contracts are in `lib/contracts`; buf generates JS plus `.d.ts` (`protoc-gen-es`). | Typed TypeScript, interceptors, and an in-memory transport for single-process mode. JS plus declarations, rather than TS, because Node's strip-only test runner cannot load TS enums. |
| D3 | **Each RPC method is its own authorization scope.** Every implementation lists allowed callers per method (`defineRpc(...).callers`), and a service assertion names exactly one method. | Least privilege, with the policy next to the code. The compiler forces a list for every method. |
| D4 | **Ed25519 compact JWS (EdDSA) for user and service assertions:** 60 s lifetime, single-use `jti`, and the key id must belong to the named issuer. One key per signer; the public JWKS is reloaded within 30 s. | Asymmetric, so no shared secret. One service's key cannot impersonate another or the gateway. Keys rotate without restarts. The HMAC version was never deployed, so there is no wire compatibility to keep. |
| D5 | **Deadlines on every call:** the default per method (2 s reads, 5 s writes, 120 s snapshot streams), overridable per method with `RPC_DEADLINE_MS__<SERVICE>__<METHOD>`. Nested calls get only the time the inbound call has left. | Prevents unbounded waits and cascades. |
| D6 | **Retries.** Only for methods whose proto says `NO_SIDE_EFFECTS` or `IDEMPOTENT`, only on `UNAVAILABLE`, at most 3 attempts with jittered backoff inside the deadline. Each attempt gets a new single-use token. | Safe retries only. |
| D7 | **Circuit breaker per target service and method.** It opens on 5 consecutive infrastructure failures, or a failure ratio of 50 % or more over at least 10 calls in 30 s. It stays open for 15 s, then lets one probe through. Business errors (NotFound, PermissionDenied, …) never trip it. | Fail fast when a dependency is down, without punishing correct "no" answers. |
| D8 | **Authorization facts are always asked live over gRPC, never from a cache or projection.** Guide-to-learner access (`AssignmentService.IsAssigned`), sessions (`IdentityService.GetSession`), roles (`GetRole`). If the owner cannot answer, the request fails. | The fail-closed requirement. |
| D9 | **Single-process mode stays,** for development and the integration tests. It runs every service in one process with in-memory keys, and RPC through ConnectRPC's in-memory transport with the same interceptors. It stops being a production option once the databases split (phase 4). | Same code paths as production except the transport. Fast tests. |
| D10 | **Service discovery by DNS name:** `<service>.<SERVICE_DOMAIN>` (production `adhyayaan.internal`), resolved by `/etc/hosts` on one host or by private DNS across hosts. `SERVICE_URL_<NAME>` and `SERVICE_GRPC_URL_<NAME>` override one service. Ports: REST 3000 and 3101–3108, gRPC 4100–4108. | No service mesh or Kubernetes. Configuration rather than code. |
| D11 | **Tracing.** The OpenTelemetry SDK starts from a preload (`node --import dist/tracing-preload.mjs`), with `pg`, `express` and `ioredis` external to the bundle so instrumentation can hook them. OTLP/HTTP goes to Grafana Tempo. Trace context is carried in gRPC metadata, Kafka headers and outbox rows. Every log line has `trace_id` and `span_id`. | Instrumentation cannot hook bundled modules. |
| D12 | **Kafka client: `@confluentinc/kafka-javascript`** (librdkafka). | Maintained and supported. KafkaJS has had no release since February 2023. |
| D13 | **Kafka runs KRaft, one combined node now, with the dynamic controller quorum (KIP-853).** Node 1 is formatted `--standalone`; nodes 2 and 3 join with `kafka-metadata-quorum.sh add-controller`. The same `deploy/kafka/server.properties` template serves local and production. | Grows to three brokers without reformatting or editing a static voter list. |
| D14 | **Fixed an AsyncLocalStorage leak:** the inbound deadline is honoured only while its RPC is still running. | Pooled database connections opened inside a handler carried the finished call's deadline into later work, which failed with DeadlineExceeded. Found by the chat integration test. |
| D15 | **Kafka layout.** One topic per producer (`<service>.events.v1`), 6 partitions, 7-day retention. Each consumer group has `<group>.retry.v1` and `<group>.dlq.v1` (90-day retention). The message key is the partition key (the learner by default). The value is a binary `EventEnvelope`, and the headers repeat `event_id`, `type`, `schema_version`, `producer` and `traceparent`. `src/services/messaging.ts` is the source; `tools/kafka-manifest.mts` derives the topics, users and ACLs, and `deploy/kafka/provision.mjs` applies them. | Per-producer topics make ACLs simple: a service writes only its own topic. Keys give per-learner ordering. |
| D16 | **Outbox relay.** One relay per producer runs under the scheduler lease `outbox-relay:<producer>`. It uses an idempotent producer (`acks=all`) and publishes batches of 500 in id order, setting `published_at` only after the broker acknowledges them. While Kafka is down it backs off (1 s, doubling to 30 s) and requests carry on. Published rows are pruned after 7 days; unpublished rows are kept however old they are. | A Kafka outage does not interrupt any service that can write its outbox. |
| D17 | **Consumers.** Auto-commit is off, and the offset is committed after the event's transaction, which also inserts `event_processed(consumer, event_id)`; a repeat is dropped. There are 4 quick attempts, then the retry topic, waiting 30 s, 2 min and 10 min (`max.poll.interval.ms` 15 min), then the DLQ. A failing event parks its key in `event_parked_keys`, and later events for that key follow it into the retry topic, or into the DLQ once the key is dead, so per-key order always holds. `tools/kafka-events.mts` replays dead letters in order (`dlq replay`), unblocks a key (`release`) and reports the backlog (`status`). | At-least-once delivery from Kafka, applied exactly once, with order kept. |
| D18 | **Payloads are checked against the Protobuf schema when they are written** (`canonicalPayload`). Unknown fields throw, and the outbox stores canonical proto JSON with implicit defaults. | Contract drift fails in the producer's own tests, not in a consumer. |
| D19 | **Erasure guard.** `erased_subjects(service, learner_id)` is checked inside the consumer transaction, and events about an erased learner are recorded and dropped. | A replay cannot restore erased data. |
| D21 | **Authorization stays with the owner, asked live; display data comes from versioned directories.** Each service keeps `<service>_learner_directory` and `<service>_enrollment_directory`, filled from `learner.changed` and `enrollment.changed` (full state, version-guarded) and seeded by `tools/projection-backfill.mts`. Directories are never used to grant access. | Fail-closed authorization (D8) without a gRPC call per row in lists. |
| D22 | **Mentorship rooms belong to Communication** (`communication_mentorship_rooms`): seeded from Learning's enrolment with its key epoch, then rotated by Communication under the row lock whenever Learning's live guide differs. A guide sees history from `guide_since`. | Communication can serve chat without reading Learning's tables, and a reassignment can never show the new guide earlier messages. |
| D23 | **Notifications and reminders are events.** Each owner sweeps its own records and emits `notification.requested`; Communication stores each (recipient, dedupe key) once. | Removes every cross-service write to `user_notifications`. |
| D24 | **Personalisation reads fail open** (AI profile, course matches, practice context): a fallback answer when Profile or Learning cannot answer. **Authorization and study-book access fail closed** (503). | Only security decisions must fail closed. |
| D25 | **Account erasure** (section "Account erasure" below): Identity records the request and blanks the account in one transaction, every other service erases its own rows from `erasure.requested` and answers with `erasure.completed`, and Identity deletes the account row after the last answer. Each service's plan mirrors exactly what the dropped foreign keys did (cascade → delete, set null → null). | Replaces the 69 cross-owner cascades with an auditable, per-service, replay-safe path. |
| D26 | **Erasure is serialised with consumers by an advisory lock per (service, learner):** shared in every consumer transaction before the tombstone check, exclusive in the erasure transaction. | Without it a consumer could check (no tombstone), the erasure commit, and the consumer write the person's data back. |
| D27 | **Stored files are removed through a durable queue** (`storage_deletions`), written in the transaction that deletes their rows and drained by a sweep per owning service. | A crash between deleting rows and deleting objects can no longer leave a file behind. Until now no code removed stored files at all. |
| D28 | **The relay drops fields that left the contract** (`ignoreUnknownFields` when encoding an outbox row); writes stay strict (D18). | One row written before a contract change blocked Identity's relay for good (found by the chat integration test: 349 rows stuck). |
| D29 | **Database roles (phase 3).** Per service: `adhyayaan_<service>` (runtime: DML on its own tables and its slice of the plumbing tables) and `adhyayaan_<service>_owner` (migrations, owner of its database from phase 4); `adhyayaan_monolith` is a member of every runtime role. Logins `_app` and `_migrate` are made by `deploy/postgres/create-logins.sh`. Row-level security restricts `event_outbox`, `event_processed`, `event_parked_keys`, `erased_subjects` and `storage_deletions` to the service's own rows. `service-roles.sql` revokes before it grants, so re-applying it only ever shrinks access. | The database refuses what CI forbids in code. Rollback is giving a unit the shared credential again. |
| D30 | **No foreign key crosses services.** The 69 that did are listed with their delete rule in `lib/db/src/schema/references.ts`; the erasure plans apply those rules, and `tests/erasure-coverage.test.ts` fails if a plan, the list and the schema disagree, or if a new column that names a person is declared nowhere. | Phase 4 cannot keep them (separate databases), and the erasure path must not silently miss a table. |
| D31 | **Moves use logical replication both ways, not event replay.** Forward replication until the cutover; reverse replication (new → old) for a 14-day window, so a rollback loses no write. Each step is in the `adhyayaan_ops.database_moves` ledger and refuses out of order; cutover needs a passing preflight (backup from an exported snapshot, restored and counted) from the last 24 hours; drop-old needs `finish` (day 14 or later), `--confirm <service>` and a fresh preflight. | Rollback by replaying Kafka would depend on retention and consumer behaviour; reverse replication keeps the old tables exact. |
| D32 | **Slots are created before subscriptions** (`pg_create_logical_replication_slot`, then `create_slot = false`). | `CREATE SUBSCRIPTION` that makes its own slot never returns when both databases are on one cluster, which is our case. |
| D33 | **Plumbing rows move with the service** (its outbox, consumer bookkeeping, parked keys, tombstones, file deletions: `PLATFORM_SLICES`), copied in one transaction and checked by checksum; the copied plumbing sequences start 2^40 ahead. | Unpublished events, deduplication and erasure tombstones must survive a move in either direction; ids handed out on both sides during the window must never collide. |
| D34 | **After the first move, production cannot run single-process.** Each unit reads its own login from `/etc/adhyayaan/<instance>.db.env` (overriding `app.env`). | One process has one `DATABASE_URL`. |
| D35 | **Chat fan-out stays on Postgres `LISTEN/NOTIFY`**, not Redis pub/sub. | Communication's replicas already share events that way on their own database, and it is tested; Redis would add a second path without a need. |
| D36 | **Every limiter declares a failure policy** (`LIMITER_POLICIES`). Strict (sign-in, sign-up OTP, reset, paid AI): Redis, then Postgres, then 503. Open (cheap routes): Redis, then allow. The AI lock: Redis, then Postgres, then 503. | A Redis outage must not switch off brute-force or cost limits; refusing only when no store can count keeps the API honest about it. |
| D37 | **Internal CA with short-lived leaves.** ECDSA P-256, CA 5 years, leaves 30 days renewed at 10 days left by a daily timer; processes reload replaced files without a restart (`INTERNAL_TLS_CHECK_SECONDS`). | Short lifetimes limit a stolen key's use; reload avoids restarts on every renewal. |
| D38 | **Process-to-process traffic is mutual TLS; Kafka, Postgres and Redis use TLS plus their own per-service credentials**, not client certificates. | librdkafka, libpq and ioredis load a client certificate once, so 30-day certificates would force restarts; SCRAM users, database logins and the Redis ACL user already identify each client. |
| D39 | **Plaintext never leaves a host:** a service refuses a non-loopback `SERVICE_BIND` unless `INTERNAL_TLS=on`; on one host everything binds 127.0.0.1 and the firewall opens nothing internal. | Fails closed on the one configuration mistake that would expose internal traffic. |
| D40 | **One Linux user per service instance** (`adhyayaan-<instance>`), the only reader of its own secrets and the only writer of its own store; the gateway keeps the monolith's user; `services-mode.sh off` hands the stores back. | A compromised service cannot read another's database login, signing key or files. |
| D20 | **Kafka users.** Each service has its own SCRAM user, `svc-<service>`, with ACLs: write its own topic; read the topics it subscribes to; read and write its own groups' retry topics and write their DLQ topics. `svc-monolith` (SERVICE=all, the rollback target) gets the union. Passwords are kept in `<secrets-dir>/<user>.password`. | Least privilege. Tested: Courses cannot write Profile's topic, and a wrong password cannot publish. |
| D21 | **Schema changes are versioned SQL, applied by an operator.** drizzle-kit generates `deploy/migrations/<service>/`; `tools/migrate.mts` applies exactly the reviewed plan (its hash), as the service's migration login, recorded in `adhyayaan_ops.schema_migrations`. Production CI/CD never pushes a schema. | A push can drop columns without review. A ledger plus hash makes every change reviewed, repeatable and auditable. |
| D22 | **The new architecture deploys as a separate installation:** `/etc/apps/adhyayaan-production`, `/etc/adhyayaan-production`, `adhyayaan-prod-*` units, `adhyayaan_prod_*` databases, app.adhyayaan.com. `scripts/deploy-ci.sh` refuses to run. | The existing `/etc/apps/Adhyayaan-Internship-Hub` installation and its database stay untouched, so main's deployment is unchanged and rollback is a DNS switch. |
| D23 | **Deploys take root actions only through a root-owned helper** (`/usr/local/sbin/adhyayaan-prod-deploy-root`) installed by the bootstrap; its `check-migrations` compares each ledger with the commit's migration files by hash, so deploys never hold a migration login; the content seed runs as Courses' user; the web app is published by the deploy user into a web root it owns. | The deploy user owns the checkout, so nothing in it may run as root or with schema rights. |
| D24 | **Local development is one command** (`pnpm local`, docs/local-development.md) on Docker Compose, never the root `.env`, with external side effects off (`EXTERNAL_SIDE_EFFECTS=off`). Snapshot import (`pnpm local import`) sanitizes into a temporary database, then copies each service's tables into its own database, verifying counts, checksums, sequences, references and storage keys. | Reproducible on macOS, Linux and Windows; no path from local testing to real data or real users. |

## Test results

Run on 21 December 2026 against local Postgres 17 (`adhyayaan_test`) and the local stack in `deploy/local/compose.yaml`.

| Suite | Result |
| --- | --- |
| `pnpm run typecheck` | Clean |
| Unit tests (`src/lib/*.test.mjs`, `src/lib/rpc/*.test.mjs`, web `src/lib`) | 283 + 11 pass |
| `tests/services.test.ts`: every process separate, Ed25519 security cases, gRPC scope, replay and policy cases, gRPC health | 9 / 9 |
| `tests/tracing.test.ts`: one trace across gateway, Profile and Learning in Tempo, with correct parent and child spans | 1 / 1 |
| Single-process integration: account-and-chat, logbook-notes, reels, reels-learning, service-routes | 10, 13, 5, 7, 1: all pass |
| `tests/kafka-events.test.ts` (local broker): order kept through retry; poison event and its key's followers dead-lettered, then replayed in order; republished event applied once; erased learner's events dropped; Kafka paused: writes commit at once and their events are delivered after; contract check; ACLs; wrong password | 8 / 8 |
| `tests/services.test.ts` with Kafka: activity reaches Profile through outbox → Kafka, each service on its own SCRAM user | 9 / 9 |

Run on 22 December 2026 (phases 2 and 3), same setup:

| Suite | Result |
| --- | --- |
| `pnpm run typecheck`, `buf lint`, generated contracts current | Clean |
| Unit tests | 283 pass |
| `service-data-access.mts --check` | 0 cross-service table uses; generated files current |
| `tests/erasure-coverage.test.ts`: plans against schema, registry and person-like columns | 7 / 7 |
| `tests/erasure.test.ts` (Kafka): request refused without reason; idempotent; account blanked and signed out at once; all 8 services report; account row deleted; tombstones in all 9; rows deleted or unlinked as the cascades did; attachment removed from storage; a replayed event about the learner is dropped; erasing a guide releases their learners, keeps those conversations and renews their keys | 8 / 8 |
| `tests/services.test.ts`, every process on its own database role, plus "no process was refused by the database" | 10 / 10 |
| Negative control: one grant removed from Profile's role | 3 failures, as expected (then restored) |
| account-and-chat, logbook-notes, reels, reels-learning, service-routes, kafka-events, tracing | 10, 13, 5, 7, 1, 9, 1: all pass |

Run on 22 December 2026 (phase 4):

| Suite | Result |
| --- | --- |
| `tests/database-move.test.ts` (own Postgres cluster, `wal_level=logical`): create-target gives only Reels' schema and refuses other logins; cutover refused without prepare or preflight; preflight backs up, restores and counts; prepare streams writes made during the copy; cutover refused while the service is connected and when copies differ (writes given back); cutover carries plumbing rows (only Reels') and sequences; writes on the new database reach the old tables; finish refused inside the window; rollback refused while connected, then brings every write back with grants restored even after the role SQL was reapplied; reset-target, second move, finish, drop-old refused without `--confirm` and without a fresh backup, then drops only Reels' tables and rows | 12 / 12 |
| `pnpm --filter @workspace/api-server run typecheck` (app and tools) | Clean |

Bugs the test found and fixed: subscriptions hung on one cluster (D32); timestamps lost microseconds when plumbing rows went through JS (Postgres now writes the JSON); ledger ids came back as strings, so the fresh-backup check for drop-old compared text; rollback gave back only the owned tables' grants; the replication login had no CONNECT on the new database.

Run on 22 December 2026 (phase 5):

| Suite | Result |
| --- | --- |
| `tests/limits.test.ts`: sign-in limit shared by two replicas in Redis; AI lock shared; Redis cut (strict limits counted in Postgres and still holding across replicas, open limits allowed, AI lock in Postgres); Redis restored; Redis and Postgres both cut (503 with `Retry-After`, process alive); `LIMIT_STORE=postgres` | 7 / 7, against the compose Redis and against a Redis running `deploy/redis/redis.conf` with the production ACL user |
| `tests/services.test.ts` with `REDIS_URL` set (every process on its own database role) | 10 / 10 |
| account-and-chat, services, reels (no Redis: Postgres store as before); unit tests; typecheck; data-access check | 10, 10, 5; 283; clean; 0 |

Found and fixed: a process that had just started counted its first requests in Postgres (the Redis connection was not up yet), so a limit could be exceeded across the two stores; the first connection is now waited for, briefly.

Run on 22 December 2026 (phase 6 and deployment):

| Suite | Result |
| --- | --- |
| `tests/mtls.test.ts`: gateway to all services over mTLS; gRPC over mTLS; WebSocket upgrade over TLS; a listener refuses plain HTTP, no certificate, another CA's certificate, TLS 1.2 (REST and gRPC); a replaced certificate is served without a restart, and the gateway's replaced client certificate is used | 6 / 6 |
| `tests/kafka-tls.test.ts`: broker from the production template on SASL_SSL with an internal-CA certificate (`--bundle` PEM keystore); the services' client produces and consumes; another CA's trust and plaintext are refused | 3 / 3 |
| `tests/stores-tls.test.ts`: Postgres `verify-full` over TLS 1.3, another CA and `sslmode=disable` refused; `create-logins.sh --sslrootcert` URLs work; Redis `rediss://` + `REDIS_TLS_CA` (the limiters' own client), another CA refused | 5 / 5 |
| `tests/load.test.ts` (split API, each process on its own role): 3000 requests at concurrency 40 over 9 routes | 0 errors; 862 requests/s; p50 41 ms, p95 86 ms, p99 151 ms |
| `tests/load.test.ts`: Reels killed and restarted under the same load | Only Reels routes failed (268, all 502/503, only during the outage); 0 failures elsewhere |
| `src/lib/internal-tls.test.mjs` | 3 / 3 |
| `deploy/pki/internal-ca.sh`: init refuses twice; issue, `--bundle`; renew reissues only what expires soon, keeping names, owner and bundle; `renew-all.sh` runs the after-hook only when something was renewed | Checked by hand and by the three TLS tests |
| `deploy/systemd/install-users.sh` in `ubuntu:24.04`: users, ownership and modes; `--check` clean afterwards; the worker reads JobHunt's key; Courses cannot read Profile's login or write Communication's store; `--monolith` hands stores back | As expected |
| `services-mode.sh` health check over mTLS (in `node:24-bookworm`, bash 5) | Healthy with the client certificate; refused without TLS |

Found and fixed: services could never listen beyond loopback (the unit drops `HOST`), now `SERVICE_BIND`; one `/etc/adhyayaan/kafka.password` per host could not serve several services on one host, now `KAFKA_PASSWORDS_DIR`; `services-mode.sh` still required the retired `INTERNAL_AUTH_SECRET` and checked services over plain HTTP; the service units did not load the tracing preload; `deploy/pki/internal-ca.sh`, `deploy/systemd/install-users.sh` and `docs/kafka-operations.md` were referenced but did not exist.

## Infrastructure requirements

| Component | Development (`deploy/local/compose.yaml`) | Production |
| --- | --- | --- |
| Kafka 4.1 (KRaft) | Container, SCRAM-SHA-512, ACL authorizer, port 19092 | One node, `deploy/systemd/kafka.service`, [kafka-operations.md](kafka-operations.md); grows to three |
| Redis 8.2 | Container, port 16379 | One instance on the private network, no persistence, `noeviction`, ACL user limited to `rl:*`/`ai-lock:*` (`deploy/redis/redis.conf`, [redis-operations.md](redis-operations.md)) |
| Grafana Tempo 2.9 | Container, OTLP 4318, query 3200 | `deploy/systemd/tempo.service`, [kafka-operations.md](kafka-operations.md) "Tracing" |
| Grafana 12.3 | Container, port 3300, Tempo data source provisioned | See "Blocked on operator" |
| PostgreSQL 17 | Developer's local server | Existing server; `wal_level=logical` for phase 4; TLS across hosts |
| Internal CA | Test-generated | `deploy/pki/internal-ca.sh` on the CA host, `adhyayaan-pki-renew.timer` |
| Linux users | None | `adhyayaan-<instance>` per service instance (`deploy/systemd/install-users.sh`) |
| Internal DNS | 127.0.0.1 | `adhyayaan.internal`: `/etc/hosts` on one host, a private DNS zone across hosts |
| Firewall | None | `ufw`: 80/443 and SSH public; internal ports only from the private network ([mtls.md](mtls.md)) |

## Account erasure

1. An operator on the Identity host runs `tools/account-erasure.mts request <learner-id> --by "<who asked>" --reason "<why>"`. It refuses without both, and refuses the only Superadmin.
2. In one Identity transaction: the request is recorded (`identity_erasure_requests`), sessions, reset tokens, Google links and signup codes are deleted, audit references are unlinked, the account is blanked (`erased_at`, no name, an unusable password and an `erased-<id>@erased.invalid` address), `learner.changed` (erased) and `erasure.requested` are emitted, and Identity's tombstone is written. From that moment the person cannot sign in and is absent from `BatchGetLearners`, `GetRole`, snapshots and account lists.
3. Each of the 8 other services consumes `erasure.requested` (`<service>-erasure` group) and, in one transaction under the exclusive subject lock: runs its plan (`src/lib/erasure/plans/<service>.ts`), queues stored files for deletion, deletes its published outbox rows about the person, writes its tombstone and emits `erasure.completed`.
4. Identity's `identity-erasure` group records each answer (`identity_erasure_completions`); after the last one it deletes the account row and stamps `completed_at`. The request row stays as the audit record (ids only).
5. `tools/account-erasure.mts status <id>` shows per-service progress; `overdue` lists requests open past 24 hours (exit code 1), and Identity logs each overdue request at error level every 30 minutes (`erasure-overdue`).

Replay safety: every consumer group of a service drops events about a learner that service has erased (tombstone checked under the shared subject lock); directories keep an erased row at the highest version, so no snapshot or late event can restore a name; `SnapshotLearners` skips erased accounts.

Limits to know: Kafka topics keep events for 7 days and dead-letter topics for 90 days, so event payloads about an erased person (names and emails in `learner.changed`) expire from Kafka on that schedule, not at once; the consumers drop them if replayed. Backups taken before an erasure still contain the person until they age out.

## Rollback procedures

| Phase | Rollback |
| --- | --- |
| 2 | Each change reverts on its own. Erasure: none needed for code; an erasure itself cannot be undone (by design). |
| 3, roles | Point a unit back at the shared credential (`DATABASE_URL` in its environment file) and restart it. The owner credential is not subject to the grants or row-level security. |
| 4, a moved service | Inside the 14 days: `database-move.mts rollback` (runbook "Rollback"), then the shared-database login back in `<service>.db.env`. After `finish` the old tables still exist until `drop-old`; after `drop-old`, restore from the preflight dump. |
| 5 | `LIMIT_STORE=postgres` in `app.env` and restart the units. |
| 6 | `INTERNAL_TLS=off` with `SERVICE_BIND=127.0.0.1` (only possible while all processes share one host) and restart the units. Users: `services-mode.sh off` returns to the monolith and its user. |
| 3, dropped foreign keys | Re-adding them is not needed for correctness; if wanted, `git revert` the schema change and run the schema push, after checking for orphan rows (`deploy/postgres/orphans.sql`). |

## Blocked on operator

Each step needs production access; run them in this order. None can be skipped or shortened.

### Phases 0-2 (deploy the code; no database change beyond the schema push)

1. Back up the production database (`pg_dump -Fc`), and check the restore on a scratch database: `pg_restore --list <dump> | wc -l` and a restore into `adhyayaan_restore_check`.
2. Schema push (adds the directory, room, erasure and file-deletion tables, the `erased_at` column, drops `event_deliveries`/`event_failures` and the 69 cross-owner foreign keys): `pnpm --filter @workspace/db run push` with the production `DATABASE_URL`. Read drizzle-kit's summary before confirming: only those drops may appear.
3. Kafka: install per `docs/kafka-operations.md`, then `node deploy/kafka/provision.mjs --bin /opt/kafka/bin --bootstrap kafka.adhyayaan.internal:9094 --command-config /etc/kafka/admin.properties --secrets-dir /etc/adhyayaan/kafka-users --replication-factor 1 --min-insync 1`.
4. Directory and room backfill, on each host: `SERVICE=<service> tsx tools/projection-backfill.mts <service>` for identity, profile, learning, communication and projects.
5. Observe: the 7-day shadow parity for Profile (phase 1 check) before turning off the Postgres consumer path.

### Phase 3 (roles on the shared database)

1. `psql "$OWNER_URL" -X -f deploy/postgres/service-roles.sql`
2. `deploy/postgres/create-logins.sh --admin-url "$OWNER_URL" --host db.adhyayaan.internal --database adhyayaan --out /etc/adhyayaan/db`, then copy `<service>.env` to `/etc/adhyayaan/<service>.db.env` on each host (mode 0400, owned by the service's user) and restart the units.
3. Observe for 1 week: no `permission denied` or `row-level security` lines in any unit's journal (`journalctl -u 'adhyayaan-svc@*' --since -7d | grep -Ei 'permission denied|row-level security'` must print nothing), and erase one test account end to end (`tools/account-erasure.mts request ...`, then `status`).

### Phase 4 (one service at a time, in the order of [database-moves.md](database-moves.md))

1. Once per server: `wal_level = logical` and a restart window, the `adhyayaan_replicator` login and its `pg_hba.conf` lines (runbook "One-time prerequisites").
2. Per service: create-target and `push:service`, preflight (copy the dump off the host), prepare, verify, stop the units, cutover, install `<service>.db.env` for the new database, start, check.
3. Observe the 14-day rollback window (`database-move.mts status`: reverse slot active, small lag). Then finish, a fresh preflight, drop-old. Start the next service only after that.

### Phase 5 (Redis)

1. Install and configure per [redis-operations.md](redis-operations.md) "Install", add `REDIS_URL` to `app.env`, restart the units.
2. Check: `redis-cli ... ping`, and no `Redis unavailable` lines in the journal for a day.

### Phase 6 and deployment

1. On the host: `sudo deploy/pki/internal-ca.sh init --pki /etc/adhyayaan/pki`, issue the certificates ([mtls.md](mtls.md) "Certificates for one host"), install and enable `adhyayaan-pki-renew.timer`.
2. `/etc/hosts` lines for `*.adhyayaan.internal`; in `app.env`: `INTERNAL_TLS=on`, `INTERNAL_TLS_DIR`, `SERVICE_DOMAIN=adhyayaan.internal`, `SERVICE_BIND=127.0.0.1`, `NODE_EXTRA_CA_CERTS`, `SERVICE_KEYS_DIR`, `KAFKA_PASSWORDS_DIR`.
3. `scripts/services-mode.sh on` (creates the users through `install-users.sh`), then `install-users.sh --check` and `services-mode.sh status`.
4. Firewall per [mtls.md](mtls.md) "Private network and firewall".
5. Before a second host: its certificates under `/etc/adhyayaan/pki/hosts/<host>/`, private DNS records, `SERVICE_BIND=<private address>`, and TLS for Kafka, Postgres, Redis and Tempo ([mtls.md](mtls.md)).

### New production installation (app.adhyayaan.com)

Not deployed. Steps in [production-deployment.md](production-deployment.md): bootstrap, sudoers, migrations `plan` then `apply --approve`, data move, then DNS. Nothing is merged or deployed until local testing is complete and the release is approved.
