# Inter-service communication: audit and migration plan

**Status:** implemented on `feat/microservices` (phases 0–6), 22 December 2026; not yet deployed. Progress, decisions taken while building (some refine this plan: chat fan-out stays on Postgres `LISTEN/NOTIFY`, Kafka/Postgres/Redis use TLS with per-service credentials rather than client certificates), test results and the operator steps are in [migration-progress.md](migration-progress.md).
**Builds on:** [service design](service-design.md) sections 8–9 (what runs today) and the [data access report](service-data-access.md).

**Target:**
- REST from clients to the gateway.
- gRPC for synchronous calls between services.
- Kafka for events.
- One PostgreSQL database and one set of credentials per service.
- Asymmetric, scoped service identity.
- Deadlines, retries, circuit breakers, health checks and tracing on every internal call.

Every phase below can be shipped on its own and rolled back. It must pass its checks before the next phase starts.

---

## 1. Audit: what exists today

### 1.1 Communication paths

| Path | Today | Volume |
| --- | --- | --- |
| Browser to platform | REST `/api/*` and WebSocket `/ws` through Nginx to the gateway | All client traffic. About 190 routes, contract in `lib/api-spec/openapi.yaml`. |
| Gateway to services | HTTP stream proxy, `src/lib/gateway-proxy.ts`. A signed assertion replaces the cookie. | Every non-Identity request |
| Service to service, synchronous | `callService()` over HTTP JSON on `/internal/*` (`src/routes/internal.ts`) | 5 endpoints (listed below this table) |
| Service to service, asynchronous | Transactional outbox `event_outbox`. Consumers poll Postgres every 5 seconds, with deliveries, retries and a dead flag. | 21 event types, 1 consumer (Profile) |
| Service to service, **hidden** | Direct SQL on another service's tables | **191 table uses**, which is the dominant coupling |
| Shared state | Postgres tables: rate limits, mail quota, AI lock. Advisory-lock scheduler leases. | 15 limiters, 6 scheduled jobs |
| Authentication between processes | HMAC-SHA256 assertion, 60-second lifetime, one shared `INTERNAL_AUTH_SECRET` | Every hop |

The 5 synchronous internal endpoints:
- Identity session lookup
- Identity skip-assessment
- Courses content snapshot
- Learning guide-assignment check
- Profile signals

There are no deadlines beyond a fixed 5-second timeout, no retries (only the Courses snapshot loop retries), no circuit breakers, no correlation IDs across hops, and no tracing.

### 1.2 Where the 191 cross-service table uses come from

The report over-counts, because a file counts for every service whose import graph reaches it. Reading the files directly shows that the coupling comes from five patterns:

| # | Pattern | Evidence | Share of the problem |
| --- | --- | --- | --- |
| A | **Learner directory reads.** Name, role, email, college and discipline are joined into lists everywhere. | `learners` joined or selected in about 20 files: superadmin 17, admin 12, mentorship 9, support-groups 5, … Column reads: `id` 115, `name` 45, `role` 34, `email` 30. | Largest. Every service. |
| B | **Enrollment and guide assignment.** This is the authorization relationship, `enrollments.guide_id`. | `enrollments` referenced in 18 files outside Learning: superadmin 82, admin 20, project-work 20, mentorship 12, support-groups 12, guide 9, chat-realtime 8, … | Second. Projects, Communication, AI, Profile and admin all depend on it. |
| C | **Notifications written into Communication's tables.** | `notifyUser()` imported by 13 files across Learning, Projects, JobHunt and admin | All services gain all `user_notifications`/mentorship tables via import closure |
| D | **Course content and study books.** | `content-loader`/`catalog` imported by 17 files. Reels and Learning read `study_book_editions`. | Every service |
| E | **Cross-domain reads for features.** | Adhya agent reads JobHunt tables (AI). The notification scheduler reads Learning and Projects. Guide and admin dashboards compose Learning, Profile and Communication. | Specific features |

### 1.3 Transactions that span owners

These files write to tables of more than one owner. After the split they cannot stay single database transactions.

| File | Writes | Replacement |
| --- | --- | --- |
| `routes/assessment.ts` | learning `assessment_attempts` and identity `learners` (assessment gate flag) | Commit the attempt with an outbox event. Then call gRPC `Identity.MarkAssessmentCompleted`, which is idempotent; the event is the backstop. The UI must not stay gated, so the synchronous call is required. |
| `routes/learning-profile.ts` | profile tables and identity `learners` | Same pattern, or move the profile fields off `learners` (already planned) |
| `routes/admin.ts`, `routes/superadmin.ts` | identity `learners`/`internship_guides`/audit and learning `enrollments` | Orchestrated steps. Each step is an idempotent gRPC call keyed by a request ID, with compensation on failure. |
| `routes/guide.ts` | learning `work_log_notes` and communication `user_notifications` | Learning emits `learning.worklog_note.created.v1`, and Communication creates the notification |
| `routes/ai.ts` | ai messages and learning `practice_attempts` | gRPC `Learning.RecordPracticeAttempt` (idempotent by attempt ID), or practice stays in Learning and AI only grades |

### 1.4 Foreign keys that cross owners

- 70 columns reference `learners.id`: 50 `ON DELETE CASCADE`, 20 `SET NULL`.
- 8 reference `enrollments.id`, from Communication, Projects and portfolio files.
- Further links run between Communication, Reels and JobHunt tables.

No code deletes a learner today, so the cascades are latent. Once the databases are separate, these constraints disappear, and **account erasure must become an explicit, verified, event-driven process**. Under India's DPDP Act this is a compliance requirement, not a clean-up task.

### 1.5 Infrastructure today

- One Ubuntu host with Nginx and systemd.
- One PostgreSQL database, with one superuser-style credential in `/etc/adhyayaan/app.env`.
- CI runs Postgres 17 as a service container.
- No Kafka, Redis, OpenTelemetry collector, protobuf tooling or certificate authority exists.
- The [roadmap](microservices-roadmap.md) decision was "keep Ubuntu, Nginx, systemd, PostgreSQL". This plan changes that decision, so it needs explicit sign-off (section 6).

---

## 2. Target architecture

```mermaid
flowchart LR
  B[Browser] -->|REST /api, WS /ws| N[Nginx]
  N --> G[Gateway + Identity]
  G -->|HTTP forward, user assertion| S1[Service A]
  G -->|HTTP forward| S2[Service B]
  S1 <-->|gRPC, service assertion, deadline| S2
  S1 --> O1[(A db + outbox)]
  S2 --> O2[(B db + outbox)]
  O1 --> R[Outbox relay] --> K[[Kafka]]
  O2 --> R
  K -->|consumer group per service| S1
  K --> S2
  S1 & S2 & G -.->|OTLP| T[OTel collector]
```

### 2.1 Client to gateway: REST, unchanged

The OpenAPI contract, the generated hooks and the browser stay exactly as they are.

**The gateway keeps forwarding HTTP to the service that owns the path. It does not transcode REST to gRPC.** Transcoding about 190 routes would rewrite every handler for no client benefit, and would double the contract surface. gRPC is used where this plan's goal applies: calls one service makes to another.

### 2.2 Synchronous service-to-service calls: gRPC

**Contracts.** A new `lib/contracts/proto/<service>/v1/*.proto`, with `buf lint` and `buf breaking` against `main` in CI. TypeScript is generated with `protoc-gen-es`. Generated files are never hand-edited, the same rule as Orval.

**Runtime.** ConnectRPC (`@connectrpc/connect-node`). It speaks the gRPC protocol over HTTP/2, generates idiomatic TypeScript, and has interceptors for the cross-cutting rules below. `@grpc/grpc-js` is the alternative. Check both libraries' maintenance status at decision time.

**Initial services.** They are derived from patterns A–E:

| Service | RPCs | Replaces |
| --- | --- | --- |
| `identity.v1.Directory` | `GetSession(digest)`, `BatchGetLearners(ids, fields)`, `MarkAssessmentCompleted`, `MarkAssessmentSkipped` | Session lookup, A (fallback to the projection), the assessment write |
| `learning.v1.Assignments` | `IsAssigned(guide, learner)`, `ListAssignedLearners(guide)`, `GetEnrollment(id)`, `RecordPracticeAttempt` | B (authorization), the AI practice write |
| `courses.v1.Catalogue` | `GetSnapshot()`, `GetStudyBookEdition(id)` | D |
| `profile.v1.Signals` | `GetSignals(learner, purpose)` | Profile internal endpoint |
| `jobhunt.v1.CareerRead` | Read methods the Adhya agent uses as tools | E (AI reading JobHunt tables) |
| `grpc.health.v1.Health` | Standard health check on every service | `/internal/ready` |

**Call rules,** enforced by one shared client interceptor so no call site can skip them:
- **Deadlines.** Every call sets one; the per-method default lives in config (for example 300 ms reads, 2 s writes). The deadline propagates, so a downstream call never outlives its caller's remaining budget.
- **Retries.** Only for methods marked `idempotency_level = NO_SIDE_EFFECTS` or `IDEMPOTENT` in the proto, and only on `UNAVAILABLE` or `DEADLINE_EXCEEDED`. At most 2 attempts, with jittered backoff, inside the deadline. Writes carry a request ID so a retried write applies once.
- **Circuit breaker.** One per target service and method. It opens after a failure-rate threshold over a rolling window, then half-opens after a cool-down. When it is open, callers get an immediate `UNAVAILABLE`, and the feature shows its existing "not available right now" state.
- **Correlation.** W3C `traceparent` in metadata. The trace ID is also logged as the correlation ID.
- **Discovery.** DNS names such as `courses.svc.adhyayaan.internal`, resolved by systemd-resolved, `/etc/hosts` or the container platform. The existing `SERVICE_URL_<NAME>` variable already takes a URL, so discovery is configuration, not code.

### 2.3 Asynchronous events: Kafka, outbox retained

- **Producer side, unchanged.** Services keep writing `event_outbox` rows in the same transaction as the change. This keeps the database write and the event in step, which publishing straight to Kafka would not.
- **Relay.** A new process per service database (`SERVICE=<name>-relay`) reads unpublished outbox rows in order and publishes them with an idempotent producer (`acks=all`, `enable.idempotence`). It then marks the rows published. Delivery is at least once, and consumers dedupe. Debezium CDC is the alternative; it removes the polling but adds Kafka Connect and a JVM. Start with the relay.
- **Topics.** `<domain>.<entity>.v<major>`, for example `identity.learner.v1`, `learning.enrollment.v1`, `learning.activity.v1`, `reels.engagement.v1`. Messages are keyed by `learner_id` for per-learner ordering. Six partitions to start; the replication factor is in section 2.6.
- **Schemas.** Protobuf, in the same `lib/contracts` tree, so `buf breaking` checks events too. Headers carry `event_id`, `event_type`, `schema_version`, `occurred_at`, `producer` and `traceparent`. Additive changes keep the topic; breaking changes create `v2`, and the producer dual-publishes until all consumers have moved. A schema registry can come later; it is one more component, and buf already prevents breaking changes in CI.
- **Consumers.**
  - One consumer group per service (`profile`, `communication`, …), so each one reads and replays independently.
  - **Idempotency.** The consumer applies the event and inserts `processed_events(consumer, event_id)` in the same local transaction, the pattern `event_deliveries` already uses. Offsets are committed after that transaction commits.
  - **Retries.** Bounded in-process retries with backoff for transient errors. After that the event goes to `<group>.<topic>.retry` (delayed), and after N attempts to `<group>.<topic>.dlq` with the error and attempt count in headers.
  - **Replay.** An operator command replays the DLQ after a fix, and DLQ depth is alerted on.
- **What moves to events:**
  - Pattern C. Notifications become a Communication consumer of domain events, and `notifyUser()` calls disappear from other services.
  - The notification scheduler's reads.
  - Profile's feed.
  - The projections in 2.4.

### 2.4 Database per service

- **Separate databases.** Each service gets its own database, `adhyayaan_<service>`, and its own role. They are first created on the same Postgres cluster, which costs nothing extra; separate clusters can follow when load or isolation needs them. A service has credentials only for its own database.
- **Schemas.** Each service keeps its tables in its own Drizzle schema folder, and gets its own `drizzle.config` and `push`.
- **Local read projections** replace patterns A, B and D for display and listing:
  - `learner_directory(id, name, role, college, discipline, updated_at)` in each consumer that lists people, fed by `identity.learner.v1`. Email is projected only into Communication, which sends mail.
  - `assignment_directory(enrollment_id, learner_id, guide_id, course_id, status)` in Projects, Communication, Profile and AI, fed by `learning.enrollment.v1`.
  - A course catalogue cache, fed by `courses.content.v1`, with `GetSnapshot` for the initial load.
  - Each projection starts from a snapshot, either a gRPC stream or a one-off copy, and then consumes the topic from the snapshot's offset.
- **Authorization checks use gRPC, not projections.** Guide-to-learner access and role checks call `Assignments.IsAssigned` or `Directory`, with a short (5–10 s) local cache. This way, an unassigned guide or a demoted admin loses access within seconds, not after a consumer lag of unknown length. Projections are for showing names, never for granting access.
- **Admin and superadmin reports.** Each owning service gets report RPCs, and the admin pages compose them. Heavy analytics can move later to a reporting read model fed from Kafka.
- **Erasure.** Identity emits `identity.learner.deleted.v1`. Every service consumes it, deletes or anonymises its rows, and emits `<service>.erasure.completed.v1`. Identity records completion per service and alerts on any service that hasn't completed in time. This replaces the 50 cascades.

### 2.5 Service identity and authorization

- **Keys.** One Ed25519 key pair per service, plus one for the gateway. Private keys live in `/etc/adhyayaan/keys/<service>.key`, mode 0400, owned by that service's user. Public keys are a JWKS file every service reads, each key with a `kid`. To rotate a key, add the new one, sign with it, then remove the old one.
- **Two kinds of assertion,** both JWS (EdDSA) and both short-lived:
  - **User assertion.** Signed by the gateway, 60 s, carrying the learner and the session digest. It is forwarded unchanged on downstream gRPC calls made for that request, so the end user stays known end to end.
  - **Service assertion.** Signed by the calling service, 60 s: `iss` = caller, `aud` = target, `scope` = method scopes, plus `jti`.
- **Scoped authorization.** Each RPC declares its required scope in proto options, for example `learning.assignments.read`. A static policy file maps caller to allowed scopes; Profile, for example, may call `learning.assignments.read` but not `learning.practice.write`. The server interceptor rejects any call outside that policy, and CI checks that the policy file covers every RPC.
- **Kafka.** Each service has its own SASL/SCRAM credential, with topic ACLs: produce only to its own topics, consume only from the topics it subscribes to.
- **mTLS.** Recommended once traffic leaves the host, or once services share a network with anything else. Use a private CA such as step-ca, with short-lived certificates renewed automatically. On a single host where every hop is loopback, mTLS adds certificate operations without protecting anything that the signed assertions and a loopback-only listener don't already protect. The interceptors are written so that turning on mTLS is a configuration change.
- **Migration.** Verifiers accept both the HMAC and the EdDSA assertion during one release, and signers switch next. After that `INTERNAL_AUTH_SECRET` is deleted.

### 2.6 Kafka deployment

A single broker gives no durability over the current Postgres outbox. It only adds a component that can fail. Real reliability needs **3 brokers in KRaft mode** with `replication.factor=3` and `min.insync.replicas=2`, or a managed Kafka. On today's single host, three brokers on one machine still share one failure domain.

This is the largest operational cost in the plan. See decision 1 in section 6.

### 2.7 Tracing and health

- **Tracing.**
  - OpenTelemetry Node SDK in every process, with automatic instrumentation for HTTP, Express, gRPC, pg and the Kafka client.
  - The gateway starts the trace, or continues it from Nginx's `traceparent`.
  - Kafka headers carry the context, so a consumer's span links to the producer's.
  - Data is exported over OTLP to a collector. The backend is a separate choice: Grafana Tempo or Jaeger self-hosted, or a SaaS.
- **Logs.** Each line includes `trace_id` and `span_id`.
- **Health.**
  - Liveness stays `/api/healthz`.
  - Readiness is `grpc.health.v1`. It reports `SERVING` only when the service's database and Kafka are reachable and the required projections have caught up past their snapshot.
  - systemd and the deploy script gate on readiness.

### 2.8 Redis: evaluation

| Use | Today | With Redis | Recommendation |
| --- | --- | --- | --- |
| Rate limits | Postgres upsert per request | `INCR` + `PEXPIRE`, atomic, sub-millisecond, no write load on Postgres | **Move.** Keep the existing fail-open behaviour if Redis is down. |
| One-AI-request-at-a-time lock | Postgres insert-on-conflict with expiry | `SET key NX PX` | **Move.** Losing the lock at worst allows one extra concurrent request, which is acceptable. |
| WebSocket fan-out (chat realtime) | In-process, single Communication process | Pub/sub between Communication replicas | **Use when Communication runs more than one replica.** Needed for horizontal scale. |
| Short-lived caches (directory lookups, authorization checks, catalogue) | In-process | Shared cache across replicas | **In-process first.** Use Redis only when replicas need to share a cache. Kafka invalidation keeps either correct. |
| Daily mail quota | Postgres counter | Possible | **Keep Postgres.** It guards a provider limit, gets little traffic, and must survive restarts. |
| Scheduler leases | Postgres advisory locks, released when the connection drops | Redlock | **Keep Postgres.** Session-bound release is exactly the right semantics, and Redlock's correctness under clock and pause faults is disputed. |
| Sessions, outbox, deliveries, consents, audit | Postgres | No | **Keep Postgres.** Durable, critical state. |

Redis is a cache and coordinator here, never a system of record. Run it with `maxmemory-policy noeviction` for the limiter keyspace, and without persistence; losing it only resets rate-limit windows.

---

## 3. Dependency map: current to target

| Consumer | Needs from | Today | Target |
| --- | --- | --- | --- |
| Every service | Identity: who the user is | Assertion + `learners` reads | User assertion (unchanged) + `learner_directory` projection for names |
| Gateway | Identity | Local | Local |
| Communication (chat, mentorship, groups) | Learning: assignments; Identity: names, emails; Projects: submission context | SQL joins | `IsAssigned` gRPC for access; `assignment_directory` + `learner_directory` projections for lists |
| Projects | Learning: enrollments | SQL | `GetEnrollment`/`IsAssigned` gRPC; `assignment_directory` projection |
| Profile | All: activity | Outbox via Postgres | Kafka consumer group `profile` (same handler) |
| Profile, staff view | Learning: assignment | Internal HTTP | `IsAssigned` gRPC |
| AI (Adhya agent) | JobHunt career data; Learning activity; Profile signals | SQL | `CareerRead` gRPC; `GetSignals` gRPC; Learning RPCs |
| AI, practice | Learning: practice attempts (write) | Same transaction | `RecordPracticeAttempt` gRPC, idempotent |
| Learning, assessment | Identity: gate flag (write) | Same transaction | `MarkAssessmentCompleted` gRPC + event backstop |
| Reels, Learning | Courses: study book editions | SQL | `GetStudyBookEdition` gRPC + catalogue cache |
| Every service | Courses: content | Internal HTTP snapshot | `GetSnapshot` gRPC + `courses.content.v1` invalidation |
| Learning, Projects, JobHunt, admin | Communication: notifications (write) | `notifyUser()` SQL | Domain events, consumed by Communication |
| Admin, superadmin | Identity + Learning + Profile | Multi-table SQL and transactions | Per-domain report RPCs; orchestrated idempotent writes |
| Every service | Identity: erasure | FK cascades (latent) | `identity.learner.deleted.v1` with per-service completion |

---

## 4. Risks

| # | Risk | Effect | Mitigation |
| --- | --- | --- | --- |
| R1 | Erasure gaps after removing 50 cascades | Learner data survives deletion: a DPDP breach | Erasure event with per-service completion tracking. A test that fails if any learner-keyed table has no erasure handler. A legal review before the database split. |
| R2 | Authorization from stale projections | A guide keeps access after reassignment | Access decisions via gRPC with a short cache, never from projections (2.4) |
| R3 | Lost or duplicated events during the outbox-to-Kafka switch | Wrong profile, double notifications | Run both consumers in shadow and compare counts per event type. Dedupe by `event_id`. Keep the Postgres consumer until parity holds for a week. |
| R4 | Data loss during the database moves | Lost writes | Logical replication into the new database while the old one serves. Short write freeze, about 1 minute per service. Verify row counts and checksums. The old tables stay read-only for rollback. Backups before each move (deploy-ci already runs `pg_dump`). |
| R5 | `wal_level=logical` needs a Postgres restart | A few minutes of downtime | One scheduled maintenance window, announced, done early (phase 4 prerequisite) |
| R6 | Kafka on one host | A new single point of failure | Decision 1. Until resolved, the relay keeps the Postgres consumer as a fallback. |
| R7 | N+1 gRPC calls for list views | Latency | Batch RPCs (`BatchGetLearners`) and projections for lists |
| R8 | Cross-owner transactions become multi-step (1.3) | Partial failure leaves inconsistent state | Idempotent steps keyed by request ID, compensation, an outbox for each step |
| R9 | Slower CI | Kafka, multiple databases and the collector in tests | Single-broker Kafka container in CI (fine for tests). Contract tests run without the stack. |
| R10 | Operational load: Kafka, Redis, collector, CA, 9 databases, key rotation | More things to run and patch on a small team | Phase gates. Each component arrives only when its phase needs it. Managed services where the budget allows. |
| R11 | Project rule conflict | CLAUDE.md says "Never add startup DDL or migration scripts", but moving data between databases needs operator-run copy and verify tools | Decision 3 |
| R12 | Key compromise | A service can be impersonated | Per-service keys and scopes limit the blast radius. `kid` rotation. Keys readable only by that service's user. |

---

## 5. Phased plan

The monolith (`SERVICE=all`) remains the rollback target until phase 4. Every phase ends with the existing suites green: typecheck, unit, integration, `services.test.ts` and `service-routes.test.ts`.

### Phase 0: contracts, tracing and identity (no change in behaviour)

1. Add `lib/contracts` (buf, protobuf, `protoc-gen-es`) and CI `buf lint` and `buf breaking`.
2. Add OpenTelemetry to every process, carry trace context through the gateway proxy, and include `trace_id` in logs. Stand up a collector and a backend.
3. Add Ed25519 keys, JWKS and scope policy. Verifiers accept HMAC or EdDSA, then signers switch to EdDSA, then HMAC is removed.
4. Write the shared client and server interceptors: deadline, bounded retry, circuit breaker, auth and scope checks, tracing.
5. Serve the 5 existing internal endpoints as gRPC as well as HTTP, and switch callers. The HTTP `/internal` routes are removed one release later.

**Checks:**
- One trace spans gateway, service and gRPC hop.
- A forged, expired or out-of-scope assertion is rejected (extend the security cases in `services.test.ts`).
- With the breaker open, a call fails within 10 ms.
- A deadline of 50 ms is honoured downstream.

**Rollback:** keep the HTTP endpoints and the HMAC acceptance for one release.

### Phase 1: Kafka beside the outbox

1. Provision Kafka (decision 1), topics, ACLs and per-service SASL credentials.
2. Run the outbox relay, published-flag column and ordered publishing.
3. Add the Kafka consumer library: consumer groups, a `processed_events` table, retry and DLQ topics, DLQ replay command, lag and DLQ-depth alerts.
4. Profile consumes from Kafka in shadow, writing to a comparison table, while the Postgres consumer stays live. Compare per event type.
5. Switch Profile to Kafka, keeping the Postgres consumer code for one release.

**Checks:**
- Shadow parity holds for 7 days.
- Killing the consumer mid-batch produces no duplicates and no gaps.
- A poison event lands in the DLQ, and other events keep flowing.

**Rollback:** turn off the relay and turn the Postgres consumer back on.

### Phase 2: remove cross-service reads while still on one database

This phase does most of the work. It is safe because the data hasn't moved. Each pull request removes one pattern, and lowers the `service-data-access.json` baseline that CI already enforces.

1. **Notifications (C).** Communication consumes domain events. Remove `notifyUser()` from other services.
2. **Learner directory (A).** The `identity.learner.v1` topic, a projection library, a snapshot load, and `BatchGetLearners`. Replace the joins file by file, superadmin and admin last.
3. **Assignments (B).** `IsAssigned`/`ListAssignedLearners` for access, and `assignment_directory` for lists. Includes chat-realtime and project-work.
4. **Content (D).** `GetSnapshot`/`GetStudyBookEdition` plus `courses.content.v1` invalidation. This also fixes the "new book needs a restart" limitation.
5. **Feature reads (E).** `CareerRead` for the Adhya agent, an event-driven notification scheduler, and composed guide and admin dashboards.
6. **Cross-owner writes (1.3).** The assessment gate RPC, practice RPC and orchestrated admin flows.
7. **Erasure.** The deleted event and per-service handlers, plus the coverage test from R1.

**Checks:**
- After every pull request, existing behaviour tests pass and the baseline shrinks.
- At the end, `service-data-access.mts --check` reports **0** cross-service uses.

**Rollback:** each pull request reverts on its own.

### Phase 3: enforce isolation in place

1. Apply `deploy/postgres/service-roles.sql`, which then grants each service only its own tables. Give each service its own credentials in its unit's environment file.
2. Drop the cross-owner foreign keys. Erasure now runs through the event path.

**Checks:** a week in production with every service on its own role, no permission errors in logs, and erasure tested end to end on a test account.

**Rollback:** give the services the shared credential again; this is a configuration change.

### Phase 4: move each service's data into its own database

The order is lowest coupling first: Reels, JobHunt, Courses, Profile, AI, Projects, Communication, Learning, then Identity last.

**Prerequisite:** the maintenance window for `wal_level=logical` (R5). Then, per service:

1. Create `adhyayaan_<service>`, push its schema, and start logical replication from the shared database.
2. Wait for replication to catch up, and verify counts and checksums.
3. Freeze writes for that service (about a minute) and confirm replication caught up.
4. Point the service at its own database and unfreeze.
5. Keep the old tables read-only for 14 days, then drop them after a backup.

**Checks:** per-service verification report, no errors, and the outbox relay healthy on the new database.

**Rollback (within 14 days):** point the service back at the shared database. Replay the writes made in the meantime from its outbox to Kafka, or reverse the replication direction.

**From this point** the monolith rollback is no longer available for moved services. That is the intended point of no return, so make it explicit at each service's cutover.

### Phase 5: Redis

Move rate limits and the AI lock to Redis, keeping the fail-open behaviour. Add WebSocket fan-out when Communication scales out, and shared caches only where measurements show a need.

**Checks:** limits still hold across two replicas (extend the existing test).

**Rollback:** configuration switch back to the Postgres store.

### Phase 6: mTLS

Do this when services span hosts or networks: private CA, short-lived certificates, interceptor configuration. Not before.

---

## 6. Decisions needed before Phase 0

1. **Hosting for Kafka and the databases.**
   - Option A: stay on one Ubuntu host, with Kafka on it (single failure domain, R6).
   - Option B: add hosts, or use managed Kafka and managed Postgres.
   - This decides replication, mTLS timing and cost. The previous roadmap decision ("keep Ubuntu, Nginx, systemd, PostgreSQL") is reversed by this plan either way.
2. **Gateway forwarding.** Keep forwarding REST/HTTP to services, with gRPC only between services (recommended, 2.1), or transcode at the gateway.
3. **Data move tooling vs. the CLAUDE.md rule.** Phase 4 needs operator-run copy and verify tools, and per-service `push` configs. These would be manual commands like `profile:backfill`, never startup DDL. Is that allowed?
4. **Event schema format.** Protobuf with buf checks (recommended, 2.3), or JSON Schema with a schema registry.
5. **Tracing backend.** Self-hosted (Tempo or Jaeger), or a SaaS.
