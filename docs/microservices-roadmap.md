# Adhyayaan migration to independently deployable services

**Decision proposal · 12 December 2026**  
**Goal** — Make releases reversible and keep login, coursework and mentorship available when background work fails. Keep Ubuntu, Nginx, systemd, PostgreSQL and the pnpm monorepo.

Start with release safety. Then move scheduled JobHunt work to a worker and extract JobHunt as the first business service. A successful first milestone means a failed notice reader can be stopped, upgraded or rolled back while students keep learning. A worker isolates execution. The service boundary is complete when JobHunt owns its data access, contract and releases.

[Route and table inventory](microservices-inventory.md) · [First rollout checklist](jobhunt-rollout.md)

## 1. What changes for a student?

| Failure or change | Expected behavior |
| --- | --- |
| Notice extraction is slow or an AI provider is offline | Existing listings still load with their last refresh time. New extraction work waits or retries within a budget. |
| The JobHunt API is unavailable | The affected section shows a retry message. Login, study, uploads and chat continue. Adhya can answer unrelated questions. |
| A release fails readiness checks | The previous release remains available for immediate restart. A worker deployment leaves browser sessions and WebSockets alone. |
| A guide changes or a password resets | Recheck access immediately, invalidate affected connections and preserve the existing chat key rules. |
| The Ubuntu host or PostgreSQL fails | Services sharing that infrastructure can still fail together. Host failover and database high availability need a separate recovery plan. |

## 2. Proposed topology after the first service extraction

```mermaid
flowchart LR
  B[React app] --> N[Nginx]
  N -->|static files| W[Versioned web release]
  N -->|/api and /ws| C[Core API and WebSockets]
  C -->|private HTTP| J[JobHunt API]
  C --> D[(Core tables)]
  J --> H[(JobHunt tables and outbox)]
  R[JobHunt worker] --> H
  R --> P[Official sources and AI providers]
  R -->|retryable reminders| C
  subgraph Postgres [One PostgreSQL cluster]
    D
    H
  end
```

The public URLs and cookie flow stay stable. The current Express application handles browser authentication and forwards selected operations. No separate gateway product is required. The worker and JobHunt API share a domain and have separate systemd units. The reminder arrow represents delivery to an authenticated internal consumer in Core. Only Nginx accepts public traffic in the proposed setup.

The React application, public OpenAPI spec, generated React Query client and Zod schemas stay together. Keep the mockup sandbox out of production. Keep scripts, seeders, content imports and code generation as explicit tools with named owners. Share contracts, logging and infrastructure utilities. A service should never import another service's route handlers or database repositories.

## 3. Why this order fits the repository

- [API startup](../artifacts/api-server/src/index.ts) currently starts HTTP, WebSockets, source initialization, indexing, AI notice reading and notification sweeps. Source initialization also archives records. Restarting an API should not trigger catalogue maintenance.
- JobHunt has **30 routes and 12 tables**. Its [source indexer](../artifacts/api-server/src/lib/jobhunt-indexer.ts) and [notice reader](../artifacts/api-server/src/lib/jobhunt-notice-reader.ts) already claim work in PostgreSQL. [Syllabus requests](../artifacts/api-server/src/lib/jobhunt-syllabus.ts) still queue in memory. A process restart can discard pending work.
- [Admin assignment](../artifacts/api-server/src/routes/admin.ts) and [role changes](../artifacts/api-server/src/routes/superadmin.ts) coordinate enrollment, access and chat keys. Assessment completion also updates the learner. Keep these transactions local until their invariants have dedicated tests and a proven replacement.
- The [WebSocket implementation](../artifacts/api-server/src/lib/chat-realtime.ts) uses PostgreSQL events and in-process connections. The older [notification note](mentorship-notifications.md) describes SSE. Use the current client and server as the migration baseline. Test reconnect, access revocation and missed-event recovery.
- The [deployment script](../scripts/deploy-ci.sh) currently builds in the checkout, pushes the schema, seeds content, replaces static files and restarts the API. A failed release can span several components. Fix this before adding processes.

## 4. Domain ownership across the codebase

These nine services and the edge gateway define responsibilities. The decided design, including Profile, Courses and Reels, is in [service design](service-design.md), and it overrides this table where they differ. Each service can stay inside an existing deployable until independent operation has a measurable benefit. The [inventory](microservices-inventory.md) links each handler and Drizzle table to a proposed owner.

| Owner | Responsibility and boundary | Trigger for a separate process |
| --- | --- | --- |
| Identity (with the edge gateway) | Session cookies, Google sign-in, passwords, roles, guide pool, superadmin account tools; gateway composes public API and applies the assessment gate | Keep the gateway as the stable entry point. Extract identity only after revocation and role changes can be enforced consistently. |
| Profile (new) | Personal details, learning-profile results, consent, preferences, activity timeline, derived patterns, access audit for learner data | Build as an additive read model first (roadmap stage 3 in [service design](service-design.md#6-phases)). |
| Reels (new) | Reel metadata and video, likes, saves, comments, watch and finish tracking, reel analytics | Separate for video processing load and its data boundary. See [service design](service-design.md#2-reels-service). |
| Learning | Enrollment and guide assignment state, work logs, portfolio, practice, assessment and study progress (learning profile moved to Profile) | Keep eligibility, submission and progress writes together. Extract after removing direct writes from administrative flows. |
| Courses (renamed from Content) | Course catalogue, editions, translations, images, media and publishing | When content releases need independent rollout. Replace [startup snapshots](../artifacts/api-server/src/lib/content-store.ts) with versioned reads and refresh before adding replicas. |
| Projects | Guide assignments, targets, submissions, evaluation and private file metadata | Separate heavy evaluation jobs first if they delay requests. Recheck current assignment rights at download time. |
| Communication | Mentorship, groups, encrypted messages, devices, attachments, read receipts and WebSocket delivery | Separate when connection load or routine disconnects justify it. Require tested multi-process revocation and reconnection first. |
| AI | Adhya, conversation history, streaming, live sessions, speech and provider access | Move provider work when cost, latency or failures affect other domains. Learning owns practice outcomes and Projects owns evaluation results. |
| Notifications (merged into Communication) | Inbox, read state, delivery and deduplication. Preferences move to Profile. | Extract with Communication after each domain calculates its own reminders. Preserve the legacy mentorship preference fallback during reconciliation. |
| JobHunt | Career profile, eligibility, catalogue, ingestion, saved jobs, applications, exams, syllabus and admin review | First worker and first independent API. Keep application status and history in one transaction. |

## 5. Delivery sequence

Each row can ship separately. Advance when the acceptance checks pass. Adjust the order of later extractions using incidents and measurements.

| Stage | Work to ship | Evidence required before proceeding |
| --- | --- | --- |
| 0. Reversible releases | Build immutable release directories identified by commit, retain the prior release, separate web and API activation, add readiness and component logs. Run database migrations as a separate reviewed step. | A deliberately failed candidate in staging rolls back without a database restore. The previous web build can still call the API. |
| 1. Local boundaries | Introduce a JobHunt application interface and repository inside the existing process. Add contract tests for all 30 routes, manual refresh and forced reads. Establish a baseline for request latency, errors, DB connections, job freshness and AI spend. | The same tests run against the local interface and its HTTP adapter later. Public response shapes, access rules and URLs remain stable. |
| 2. First worker | Move scheduled indexing and reading into a dedicated process. Move registry setup to an explicit maintenance command. Follow with durable syllabus requests and a shared path for manual jobs. | Stop and restart the worker under load in staging. Core and the catalogue remain usable. An interrupted job recovers, a duplicate produces one committed outcome and a stale worker cannot overwrite it. |
| 3. First service | Deploy private JobHunt HTTP handlers using the same module. Route selected reads first, then writes by workflow. Move reminder calculation and Adhya queries behind the boundary. | All 30 routes and internal consumers pass. Disable local JobHunt access in Core and demonstrate a service-only release and rollback. |
| 4. Enforce ownership | Give JobHunt its own migration history and database roles. Remove direct Core access to JobHunt tables after the rollback window. Retain a shared cluster. | An ownership check and restricted-role tests catch cross-domain writes. Restore and integrity checks pass in isolation. |
| 5. Repeat selectively | Evaluate Notifications, AI work, Communication, Content and Projects in that order unless metrics point elsewhere. Review Learning and identity last. | Each proposal names the incident or release bottleneck it solves, the operator, resource budget, tests and rollback procedure. |

**Suggested first three pull requests**

1. **Make releases reversible.** Update the [workflow](../.github/workflows/ci.yml) and both [CI](../scripts/deploy-ci.sh) and [manual](../scripts/deploy-ubuntu.sh) deployment paths. Share one activation and rollback routine. Capture the current release identifier and rehearse a rollback in staging.
2. **Capture behavior and ownership.** Turn the inventory into a CI comparison for routes, review the eight custom HTTP endpoints and test `/ws` separately. Cover JobHunt admin and student access, application history and reminder deduplication. Record the baseline with background work on and off.
3. **Separate the JobHunt scheduler.** Add a selectable scheduler owner, shared claim logic and a worker entry point. Deploy it disabled first. Follow the [rollout checklist](jobhunt-rollout.md). Keep this change independent of major library upgrades or a database move.

## 6. Contracts and data

**Browser compatibility.** Preserve [middleware ordering](../artifacts/api-server/src/routes/index.ts), including temporary password changes, student assessment requirements and separate superadmin checks. Keep the [public spec](../lib/api-spec/openapi.yaml) stable. If it changes, regenerate both clients with `pnpm --filter @workspace/api-spec run codegen` and review the diff. Test the eight custom endpoints for OAuth redirects, images, streaming, speech and raw uploads, including their content types and error behavior. Preserve media range requests.

**Service calls.** Use a private, versioned HTTP contract for immediate responses. Core authenticates the session, strips caller-supplied identity headers and sends a signed, short-lived assertion for the specific service. Verify issuer, audience, expiry and role in the service. Check resource ownership there. Keep session cookies, raw chat keys and provider credentials out of service messages. Give each unit only the configuration it needs. Apply deadlines and propagate cancellation. Retry reads within a bounded budget. Retry writes only with a persisted operation ID and recorded outcome.

**Database transition.** Start with the existing tables and stable IDs. Keep the JobHunt worker and API on the same domain repository. A temporary shared role during development must have an explicit removal milestone. Establish separate runtime and migration roles. Use reviewed, versioned migrations with additive changes first, followed by resumable backfills, reconciliation, application switchover and later cleanup. Keep old and new binaries compatible throughout rollback. Avoid simultaneous independent writes to two databases.

**Events.** For work that must survive restarts, write an outbox record in the same transaction as the domain change. Deliver it asynchronously, marking success only after the consumer commits. Persist a unique event ID per consumer and a business deduplication key. Retry with backoff, surface exhausted jobs for review and support replay. Keep PostgreSQL LISTEN/NOTIFY for live updates and wakeups. Recover missed updates from persisted state. Introduce a separate message broker only if measured throughput or operational requirements justify it.

**Data lifecycle.** JobHunt references `learners` for candidates, creators and reviewers. Keep existing foreign keys during the shared-database phase. Before physical separation, replace cascade and set-null behavior with a tested account lifecycle workflow, reconciliation and a deletion audit. Omit sensitive career attributes from events, traces and logs. Keep private file bytes in storage with access decisions in the owning domain.

## 7. How to judge success

Capture one normal release and a representative busy period first. These are proposed acceptance thresholds for staging. Revisit them with real measurements.

- **Recovery** — Restore the previous component within five minutes in a rehearsal, with no lost acknowledged writes. Test rollback with both old and new assets in browser caches.
- **Isolation** — During a 30-minute worker outage, synthetic login, study, project upload and chat checks all pass. P95 Core latency stays within 10% of a comparable baseline. A JobHunt failure must not fail Core readiness.
- **Correctness** — Zero unexplained response differences in the comparison set, duplicate application transitions, duplicate user reminders or accepted stale job completions. Track repeated external provider calls separately.
- **Freshness** — Track oldest due item, last successful sweep, leased jobs, failures, retries and recovery time per job type. Alert when two expected cycles pass without a heartbeat. Distinguish disabled work from a stalled worker.
- **Capacity** — Budget PostgreSQL pool sizes across processes, including the dedicated chat listener and rollout overlap. Reserve connections for operations. Set systemd memory and CPU limits for the worker using measured headroom before ramping concurrency.
- **Replica readiness** — Review [live usage and sessions](../artifacts/api-server/src/routes/live.ts), [AI concurrency](../artifacts/api-server/src/lib/ai-guard.ts), [mail quotas](../artifacts/api-server/src/lib/mail-quota.ts), rate limits, caches and local storage before running multiple Core replicas. Persist shared limits and reservations first. Keep one active Core process during the initial migration.

The first decision after JobHunt is whether the reduction in release failures, recovery time and student disruption pays for operating another service. Record those results before committing to a larger split.
