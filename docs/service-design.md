# Service design: nine domain services and one edge gateway

**Status** · Decided 21 December 2026 · Supersedes the domain table in [the roadmap](microservices-roadmap.md#4-domain-ownership-across-the-codebase) and the handler ownership in [the inventory](microservices-inventory.md).

Decisions recorded here:

1. Profile: learner sees their own data; guides see assigned learners; admins see all learners. Every read is audited.
2. Personalisation is opt-in, with a consent record. Without consent, services use defaults.
3. Career data stays in JobHunt. Profile holds a summary, received by event.
4. Reels is a separate service.

## 1. The services

| # | Service | Owns | Notes |
| --- | --- | --- | --- |
| 1 | **Identity** | Credentials, sessions, Google sign-in, password reset, roles, guide pool, superadmin account tools | Holds no profile details |
| 2 | **Profile** | Personal details, learning-profile results, consent, preferences, activity timeline, derived patterns, access audit for learner data | Single person record |
| 3 | **Courses** | Catalogue, study book editions and translations, study media and images, guide authoring and publishing | Read-heavy; replaces the startup snapshot |
| 4 | **Reels** | Reel metadata and video, publishing, likes, saves, comments, watch and finish tracking, reel analytics | New service |
| 5 | **Learning** | Enrollments, work logs, practice, assessment, study progress and teaching, portfolio | Learning profile moved out |
| 6 | **Projects** | Guide project assignments, submissions, evaluation, private file metadata | Unchanged |
| 7 | **Communication** | Mentorship and support-group chat, encryption keys, devices, attachments, WebSocket delivery, notification inbox and delivery | Notifications merged here |
| 8 | **AI** | Adhya agent, AI conversation history, streaming, live sessions, speech | Provider credentials stay here |
| 9 | **JobHunt** | Career profile, qualifications, job catalogue and ingestion, applications, exams, syllabus | Own worker |

**Edge gateway** (not a domain). It is the public `/api` entry point. It verifies the session cookie, applies the assessment gate and the temporary-password check, forwards requests, and composes dashboards (for example the student dashboard and the admin learner view). It owns no tables.

Each service gets its own Postgres schema on the shared cluster. A service reads another service's data only through that service's API or its events.

## 2. Reels service

### What moves

| Item | Count | Source |
| --- | ---: | --- |
| Learner routes | 12 | `routes/reels.ts`: list, learned-today, track, detail, video and poster (`/reels/:id/:file`), like and unlike, save and unsave, comments list, create and delete |
| Superadmin routes | 6 | `routes/reels.ts`: list, analytics, link-target search, create, video upload (`PUT .../video`), update |
| Tables | 6 | `reels`, `reel_likes`, `reel_saves`, `reel_comments`, `reel_interactions`, `reel_events` |

Total: 18 handlers and 6 tables. The earlier inventory did not list reels, so this is the first time they are assigned an owner.

### What Reels owns

- Reel metadata, publish state, and video and poster object keys. Bytes go to object storage under a `reels/` prefix, not into Postgres.
- Link targets: a reel can point to a course, lesson or practice set. Reels validates each target against Courses when it is saved, and caches the result.
- Learner engagement: likes, saves, comments, watch and finish tracking, and the "finished today" count. "Today" is midnight India time, as in the current rules.
- Reel analytics for superadmins.

### What Reels depends on

| Dependency | How |
| --- | --- |
| Identity | Session and role, checked by the gateway and passed as a signed assertion |
| Assessment gate | Stays at the gateway's `/reels` path list, as it is now. Reels needs no call to Learning. |
| Courses | Course and lesson lookup for link targets, through Courses' API with a short cache |
| Profile | Sends activity events. Reads `reels_feed` signals, with consent, to rank the feed. |

### What Reels publishes

| Event | Payload (no free text) |
| --- | --- |
| `reel.watched` | reel ID, watch seconds |
| `reel.finished` | reel ID, time |
| `reel.cta_opened` | reel ID, link type |
| `reel.liked` / `reel.saved` | reel ID |
| `reel.commented` | reel ID, comment ID (comment text stays in Reels) |

The learned-today banner on the student dashboard is composed at the gateway from Reels' `learned-today` endpoint. Reels does not know about the dashboard.

### Why it is separate

- **Video work is heavy.** Probing and poster generation run a local binary (`lib/reels.ts` uses `execFile`) on uploads of up to 60 MB. Today this runs inside the API process that serves logins and chat. Separating it protects those requests.
- **Different scaling.** Reels are read-heavy and public to students in a way chat is not. They can scale without scaling Communication.
- **Clear data boundary.** Comment text and engagement history can be erased in one place when a learner is deleted.

### Risks for Reels

- **Rate limits are in memory** (`express-rate-limit`, default store). Before running a second Reels replica, move them to a shared store.
- **Erasure.** Reels currently relies on `ON DELETE CASCADE` from `learners`. After the split, it must delete a learner's likes, saves, comments and events when it receives the Profile erasure event.
- **Storage.** Reel videos and content videos share `content_assets` today. Reels needs its own bucket prefix and its own metadata before the split.

## 3. Profile service

### Owns

| Area | Contents | Source |
| --- | --- | --- |
| Personal details | Name, college, discipline, life stage, language, study windows, contact choices | `learners` columns, moved |
| Learning profile | Scales, interests, context, scenarios, reasoning, sittings | `learning_profiles`, `learning_profile_attempts` (11 routes) |
| Consent | Purpose, version, granted and revoked times | New |
| Preferences | Language, notification channels (including the legacy mentorship fallback) | Notification preference tables, moved |
| Activity timeline | Append-only events from all services | New |
| Derived signals | Rolling windows: active days, preferred hours, accuracy by concept, module pace, reel engagement | New, computed by a worker |
| Access audit | Who viewed which learner's data, and why | `learning_admin_report_access`, `learning_guide_report_access` |

### Routes

- Learning profile (11 routes), moved from Learning with their current paths.
- Student: `GET /profile`, `PATCH /profile`, `GET /profile/activity`, `GET /profile/consents`, `PUT /profile/consents/{purpose}`, `POST /profile/export`, `DELETE /profile` (new).
- Staff: `GET /profile/learners/{id}` (guides only for assigned learners, admins for all). Replaces the admin learner routes and the guide report route.
- Internal: `GET /internal/profile/signals?purpose=…`. Returns only the fields allowed for that purpose and only with consent.

### Rules

- **Never stored:** message text, AI prompt text, career answers, comment text. The timeline stores counts, topic tags, timestamps and scores.
- **Purpose-scoped reads.** Each internal caller names a purpose, such as `courses_order`, `ai_context`, `reels_feed`. Each purpose has a fixed allow-list of fields.
- **No consent, no pattern.** Without consent for a purpose, the response is empty and the caller uses defaults. No pattern is invented.
- **Eventual consistency.** Signals can lag by minutes. UI must tolerate that.

## 4. Event contract

Every service writes to its own outbox in the same transaction as the change. A relay delivers events to consumers. A consumer records each event ID and a business key, so duplicates do nothing. Failed events retry with backoff and are surfaced after a limit.

| Producer | Events | Consumers |
| --- | --- | --- |
| Identity | `learner.registered`, `session.started`, `role.changed`, `learner.erasure_requested` | Profile, Learning, Communication |
| Learning | `practice.submitted`, `assessment.submitted`, `study.progress_saved`, `worklog.created`, `enrollment.changed` | Profile, Courses (ordering signals) |
| Courses | `course.published`, `lesson.published` | Reels (link validation cache), Learning |
| Reels | `reel.*` (section 2) | Profile |
| Projects | `project.submitted`, `project.evaluated` | Profile |
| Communication | `message.sent` (metadata only), `support.joined` | Profile |
| AI | `ai.conversation_started` (topic tag only) | Profile |
| JobHunt | `jobhunt.status_changed`, `jobhunt.saved` | Profile, Communication (reminders) |

Erasure: when Profile receives a deletion request, it emits `learner.erasure_completed` after its own data is removed. Every service deletes its learner rows on that event and records the completion.

## 5. Data ownership in Postgres

Each service has its own schema and role. Cross-schema foreign keys to `learners` stay during the shared-database phase. They are replaced by erasure events before physical separation.

| Service | Tables |
| --- | --- |
| Identity | `learners` (credentials, role), `learner_sessions`, `oauth_accounts`, `signup_codes`, `password_reset_tokens`, `learning_internship_guides`, `learning_superadmin_role_audit`, `learning_superadmin_guide_password_audit` |
| Profile | `learning_profiles`, `learning_profile_attempts`, `learning_admin_report_access`, `learning_guide_report_access`, plus new `profile_details`, `profile_consents`, `profile_activity_events`, `profile_signals` |
| Courses | `content_documents`, `content_assets`, `learning_study_book_editions`, `learning_study_book_locales` |
| Reels | `reels`, `reel_likes`, `reel_saves`, `reel_comments`, `reel_interactions`, `reel_events` |
| Learning | `learning_enrollments`, `learning_enrollment_portfolio_files`, `learning_work_logs`, `learning_work_log_notes`, `learning_practice_attempts`, `learning_game_results`, `learning_assessment_attempts`, `learning_study_progress`, `learning_study_teaching` |
| Projects | `learning_guide_project_assignments`, `learning_guide_project_targets`, `learning_guide_project_submissions`, `learning_guide_project_submission_files` |
| Communication | `learning_mentorship_*` (9), `user_chat_keys`, `learning_support_group*` (7), `user_notifications`, `user_notification_preferences` |
| AI | `learning_ai_conversations`, `learning_ai_messages`, `conversations`, `messages` |
| JobHunt | `jobhunt_*` (12) |

Note: `learning_work_log_notes` is in the schema but was missing from the earlier inventory. This table count is therefore 62 + 6 (reels) + 1 (work log notes) = 69 tables. Confirm when the inventory is regenerated.

## 6. Phases

Each phase ships on its own and has to pass its checks before the next one starts.

| Phase | Work | Checks |
| --- | --- | --- |
| 0 | Reversible releases (roadmap stage 0) | Failed candidate rolls back without a database restore |
| 1 | JobHunt worker (roadmap stage 2) | Worker stop and restart under load; no duplicate outcomes |
| 2 | **Profile, additive.** Tables, backfill from work logs, practice, reel events, learning profiles, and the outbox consumer. Nothing reads it yet. | Backfill totals match source tables. Shadow comparison with existing `learnerProfile()` output. |
| 3 | **Profile readers.** Student profile page, `adaptive.ts` reads through Profile, staff learner view with access audit. | Same answers as before. Staff access to unassigned learners is denied and logged. |
| 4 | **Courses API.** Catalogue and study books served from the Courses service. Startup snapshot removed. | Public responses unchanged. Guide publish flow tested end to end. |
| 5 | **Reels service.** Video storage prefix, rate limits moved to a shared store, events to Profile, gateway composes the learned-today banner. | Upload, probe and poster work. Like, save, comment and finish counts match. Rate limits hold across two replicas. |
| 6 | JobHunt HTTP API (roadmap stage 3) | All 30 routes pass |
| 7 | Learning, Communication, AI | Each names the incident or bottleneck it solves |
| 8 | Identity last | Revocation and role change enforced across every service |

**Deployables.** The domains map to eight deployable units: Identity with the gateway, Profile, Courses, Reels (with its worker), Learning with Projects, Communication, AI, and JobHunt (API and worker). Start with fewer and split a unit only when measurements justify it.

## 7. Open items

- The full route inventory still needs regenerating from code. The counts above come from the code as read on 21 December 2026.
- Profile visibility rules are now decided (section 3). The audit log format still needs design.
- Legal review of the consent text and the data export and erasure flows under India's Digital Personal Data Protection Act, 2023.
- Test plans for each phase are not written yet. Sections 8 and 9 record what is built and how to run it.

## 8. Implementation status (branch `feat/microservices`)

One build (`artifacts/api-server/dist/index.mjs`) runs as any process. The `SERVICE` environment variable picks which:

| `SERVICE` | Process |
| --- | --- |
| unset or `all` | The monolith, unchanged. This is the default and the rollback target. |
| `gateway` | Edge checks, session cookie, Identity routes, then streams every other `/api` path and `/ws` to its owner |
| `profile`, `courses`, `reels`, `learning`, `projects`, `communication`, `ai`, `jobhunt` | One domain service on `127.0.0.1`, ports 3101–3108 |
| `jobhunt-worker` | JobHunt indexer and notice reader, with no HTTP listener |

**Done:**
- **Route ownership.** Every route belongs to one service (`src/services/registry.ts`). `tests/service-routes.test.ts` fails if a route has no owner, or if an owner doesn't mount its router.
- **Gateway to service authentication.** The gateway sends an Ed25519-signed assertion (JWS, lasting 60 seconds, one key per signer, `src/lib/service-identity.ts`, keys from `tools/service-keys.mts`). Services reject direct calls, forged, replayed or expired assertions, assertions for the wrong audience, and paths they don't own. The gateway strips incoming assertions and never forwards the cookie. Service-to-service calls are gRPC with scoped assertions and per-method caller allowlists, deadlines, bounded retries and circuit breakers. With `INTERNAL_TLS=on`, every internal hop is mutual TLS ([mtls.md](mtls.md)).
- **Internal APIs** under `/internal` (`src/routes/internal.ts`):
  - session lookup and skip-assessment (Identity)
  - content snapshot (Courses)
  - guide assignment check (Learning)
  - signals per purpose (Profile)
- **Events.** A transactional outbox (`event_outbox`) records each event in the same transaction as the change that causes it. A relay per producer publishes to Kafka (`<service>.events.v1`, Protobuf contracts checked by Buf). Consumers are idempotent, keep per-key order, and use retry and dead-letter topics with replay tooling ([kafka-operations.md](kafka-operations.md)).
- **Profile service.**
  - Learner details, activity timeline, derived signals, consent per purpose, export, and erasure of activity.
  - Staff view, where guides see only assigned learners and every staff read is audited.
  - API in `openapi.yaml` under `/profile`.
  - Backfill from existing tables (`pnpm --filter @workspace/api-server run profile:backfill`). It is idempotent.
- **Shared state,** so replicas and services agree:
  - rate limits and the one-AI-request-at-a-time lock: Redis, with a failure policy per limiter and Postgres as the fallback store ([redis-operations.md](redis-operations.md))
  - the daily mail quota: Postgres
  - scheduler leases: Postgres advisory locks, so each job runs on one process only
- **Data ownership.** No service touches another service's tables. `tools/service-data-access.mts` writes `docs/service-data-access.md`, `deploy/postgres/service-roles.sql` (per-service roles and row-level security on the shared plumbing tables) and `lib/db/src/services/<service>.ts` (each service's schema); CI's `--check` fails on any cross-service table use or stale output. Each service moves to its own database with `tools/database-move.mts` ([database-moves.md](database-moves.md)). Accounts are erased across all services by a tracked workflow (`tools/account-erasure.mts`).
- **Tests.** `tests/services.test.ts` starts every process from the real build. It covers routing, the security cases, outbox to timeline, consent, guide access, WebSockets, and one service going down (502) while the rest keep working.

**Still open:** see "Blocked on operator" in [migration-progress.md](migration-progress.md) (production steps and observation periods). Every service still runs the same bundle; the Courses snapshot is read at start only.

## 9. Runbook

**Locally.** Run `pnpm --filter @workspace/api-server run dev:services`. This builds once, then starts courses, the other services, the worker and the gateway on `API_PORT` (default 3000). The web app works unchanged against that port. Signing keys are generated for the run (`run-services.mjs`).

**Environment:**

| Variable | Purpose |
| --- | --- |
| `SERVICE` | Which process to run (see section 8). Leave it out of `app.env`; each unit sets it. |
| `SERVICE_KEYS_DIR` | The Ed25519 signing keys and `jwks.json` (`tools/service-keys.mts init`). Required in any mode except `all`. |
| `SERVICE_DOMAIN` | `adhyayaan.internal` in production: a service is `<service>.adhyayaan.internal` (internal DNS, [mtls.md](mtls.md)). Without it, `127.0.0.1`. |
| `SERVICE_BIND` | Where internal listeners bind (default `127.0.0.1`). A non-loopback address is refused unless `INTERNAL_TLS=on`. |
| `INTERNAL_TLS`, `INTERNAL_TLS_DIR` | Mutual TLS for every internal hop ([mtls.md](mtls.md)). |
| `SERVICE_URL_<NAME>`, `SERVICE_GRPC_URL_<NAME>` | Override one service's address. |
| `DATABASE_URL` | Per unit, from `/etc/adhyayaan/<instance>.db.env` (its own login, later its own database). |
| `KAFKA_BROKERS`, `KAFKA_PASSWORDS_DIR`, `KAFKA_TLS`, `KAFKA_TLS_CA` | Kafka ([kafka-operations.md](kafka-operations.md)). |
| `REDIS_URL`, `REDIS_TLS_CA`, `LIMIT_STORE` | Redis for limits ([redis-operations.md](redis-operations.md)). |
| `JOBHUNT_SCHEDULER=off` | Disables the JobHunt schedulers, for tests. |

**Cutover on the Ubuntu host,** after a normal deploy of this branch:

1. `pnpm --filter @workspace/db run push` (the deploy does this). It adds the outbox, Profile and shared-limit tables. Nothing is dropped.
2. Create the signing keys (`tsx tools/service-keys.mts init --dir /etc/adhyayaan/keys`) and set `SERVICE_KEYS_DIR` in `/etc/adhyayaan/app.env`.
3. `pnpm --filter @workspace/api-server run profile:backfill`, with `app.env` loaded.
4. `scripts/services-mode.sh on`. This creates the dedicated Linux users and their file ownership (`deploy/systemd/install-users.sh`), installs `deploy/systemd/adhyayaan-svc@.service`, starts Courses first and then each service, waiting for every one to become healthy, and starts the worker. It then adds `adhyayaan.service.d/gateway.conf` and restarts `adhyayaan.service` as the gateway. If any step fails, it rolls back to the monolith.
5. `scripts/services-mode.sh status` shows each process's health. Nginx is unchanged, because the gateway keeps port 3000 and `/ws`.

**Rollback.** Run `scripts/services-mode.sh off`. It removes the drop-in, restarts the monolith and stops the services. No database restore is needed: the new tables are additive, and the monolith writes the same events.

**Deploys.** `scripts/deploy-ci.sh` works in both modes. In services mode it refreshes the unit template. The service units are `PartOf=adhyayaan.service`, so the one restart covers them all, and it then checks each service's health.

**Unit users.** Each service instance runs as its own Linux user, `adhyayaan-<instance>` (`deploy/systemd/install-users.sh`), the only reader of its own signing key, database login, mTLS key and Kafka password, and the only writer of its own store. `services-mode.sh on` copies only `PATH` from `adhyayaan.service`. The gateway keeps the monolith unit's user. `services-mode.sh off` hands the stores back to that user.
