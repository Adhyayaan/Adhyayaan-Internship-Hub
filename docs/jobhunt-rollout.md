# First extraction checklist for JobHunt

Companion to the [architecture roadmap](microservices-roadmap.md). Proposed names and flags below describe work to implement. Nothing here changes a running service.

## A. Prepare a safe release

- [ ] Record how the current Nginx configuration serves static content and proxies `/api` and `/ws`. Verify the actual systemd unit, configuration paths, host capacity and disk space in staging before changing automation.
- [ ] Build once per revision for the Ubuntu target. Package the web assets, API and worker separately, including external runtime dependencies from the [API build](../artifacts/api-server/build.mjs). Store an immutable release directory and a manifest of component revisions, checksums, compatible schema range and configuration version. Keep secrets outside release directories.
- [ ] Retain current and previous releases. Activate each with its own atomic symlink switch. Retain older hashed assets long enough for in-flight browser sessions. Serialize releases and make the manual and CI paths use the same checks.
- [ ] Keep `/api/healthz` for liveness. Add bounded internal readiness checks for the database and loaded learning content. Record a release identifier and startup failures. Keep optional providers and JobHunt out of Core readiness. A worker reports a heartbeat, enabled jobs, last successful cycle and backlog age.
- [ ] Separate migration, content seeding and JobHunt maintenance from process restart. Replace routine deployment-time schema push with reviewed migrations. Baseline the existing schema and verify against a disposable database before adoption. Back up before changes and rehearse restore in isolation.
- [ ] Rehearse failure after activation. Switch back the failed component and restart only that unit. Verify the previous manifest, readiness, sign-in and a saved learner change. A single Core restart can briefly interrupt connections. Test reconnect and avoid promising zero downtime.
- [ ] Run CI on Node 26.13.1 and pnpm 12.21.0 with the frozen lockfile, typecheck, unit suite, account/chat integration tests and independent builds. Use local `adhyayaan_test` and fake providers for integration tests. Never use the database configured for the running application as the test target.

## B. Separate scheduled work without changing browser behavior

| Proposed location | Responsibility |
| --- | --- |
| `artifacts/api-server` | Core HTTP and WebSocket process. Initially hosts the local JobHunt adapter and manual endpoints. |
| `lib/jobhunt` | JobHunt domain logic, repository, claim handling and provider interfaces. Transitional dependency of Core until extraction. |
| `artifacts/jobhunt-worker` | Schedule and execute JobHunt work. No public HTTP listener. |
| `artifacts/jobhunt-api` | Later private API for the 30 [JobHunt operations](microservices-inventory.md#jobhunt) and internal queries. |
| `lib/jobhunt-contracts` | Private request, response and event schemas shared with Core. No Drizzle imports. |

- [ ] Keep the current [indexer](../artifacts/api-server/src/lib/jobhunt-indexer.ts) cadence of 15 minutes and [reader](../artifacts/api-server/src/lib/jobhunt-notice-reader.ts) cadence of three minutes. Preserve the reader enable flag and provider availability checks. Keep the 30-minute notification sweep in Core at this step.
- [ ] Make source registration and archiving explicit, idempotent maintenance tasks. Compare intended archive counts in staging and log the outcome independently from release health.
- [ ] Introduce a scheduler setting with `api`, `worker` and `off` modes. The existing setting for disabling notice reading does not disable indexing. Use a database-backed lease per scheduler with renewals and ownership checks to guard against conflicting unit configurations.
- [ ] Share one claim path between scheduled jobs and the [manual source refresh](../artifacts/api-server/src/routes/superadmin-jobhunt-sources.ts) and [forced notice read](../artifacts/api-server/src/routes/superadmin-jobhunt.ts). Force may bypass freshness checks. It must still respect a live claim. Initially retain the synchronous response format.
- [ ] Use a unique claim token per attempt. Acquire in a short transaction, perform external work outside it, then check the token and expiry in the same transaction that commits results and final status. Prevent an expired attempt from overwriting a newer one. Bound retries and review persistent failures. Preserve manual review decisions if a notice changes during processing.
- [ ] Replace the [in-memory syllabus queue](../artifacts/api-server/src/lib/jobhunt-syllabus.ts) with durable work keyed by notice and input revision. Preserve existing status values, retry limits and the disabled-provider behavior. Test simultaneous requests for one syllabus. Start with conservative concurrency and record provider usage.
- [ ] On termination, stop claiming, drain in-flight work within a deadline and let abandoned claims expire. Log counts and identifiers without raw personal data. Apply independent resource limits and restart backoff to the worker.

### Handoff rehearsal

| Step | Expected result | Recovery |
| --- | --- | --- |
| Deploy the compatible Core release in API mode and install the disabled worker. | One scheduler owner. Existing calls and job counts match baseline. | Restore the prior Core release while the worker stays disabled. |
| Pause API scheduling, drain work and confirm lease release. | No new scheduled claims. The temporary gap is visible in metrics. | Re-enable API scheduling and verify ownership. |
| Start the worker in worker mode. | Only the worker claims scheduled work. A manual request cannot bypass its active claim. | Stop and drain the worker, verify release or expiry, then restore the compatible API scheduler. |
| Restart the worker mid-job with fake providers in staging. | One committed result, no change to Core uptime, sessions or WebSockets. | Stop consumption, inspect the job record and replay through the normal claim path. |
| Finish the compatibility window. | Two successful cycles per enabled job type and an agreed period of normal traffic. | Keep a last-known-good worker release once the embedded scheduler is retired. |

A job can reach the AI provider before the worker crashes. Deduplicating database updates alone cannot guarantee a single provider charge. Use provider idempotency where supported, record attempts and alert on unexpected repeat costs.

## C. Transfer all JobHunt requests

1. **Decouple existing callers.** Replace [Adhya’s direct joins](../artifacts/api-server/src/lib/adhya-agent.ts) with user-scoped search and saved/tracked summary queries. Compose the [career profile](../artifacts/api-server/src/routes/jobhunt-profile.ts) with the authenticated learner summary at Core. Move [deadline selection](../artifacts/api-server/src/lib/jobhunt-reminders.ts) to JobHunt and preserve Asia/Kolkata day boundaries and existing dedupe keys. Hand over one reminder producer at a time.
2. **Preserve delivery.** Store reminder intents and admin refresh notifications in a JobHunt outbox. Core consumes them into [user notifications](../lib/db/src/schema/notifications.ts) with a non-null business key. Commit inbox deduplication and notification persistence together. Acknowledge only after a successful commit. The current [notification helpers](../artifacts/api-server/src/lib/notifications.ts) can log failures and return without throwing, so add an explicit durable acknowledgement path. Refresh the UI after persistence.
3. **Exercise read traffic.** Begin with the exam list and details. Compare normalized responses using synthetic accounts. Confirm the operation is side-effect free before mirroring. Profile initialization and syllabus reads can create work. Never mirror submissions, forced reads, uploads or provider calls.
4. **Transfer writes by workflow.** Migrate saved jobs, profile and qualifications, applications with history, then superadmin source and notice management. Select one writer per operation. Use stable request IDs for retryable commands. For a timeout after submission, check the recorded outcome before retrying. Preserve the old local adapter only while schema and command semantics remain compatible.
5. **Verify the boundary.** Test all 30 HTTP operations against both implementations. Verify student and superadmin separation, anonymous requests, assessment restrictions, reminder preferences, stale claims, concurrent changes and unavailable-service behavior. Require zero unexplained differences before enabling a cohort. A JobHunt outage should leave the rest of the dashboard usable.
6. **Retire the bridge.** Remove direct Core imports and database access after the rollback window. Restrict the worker to ingestion and reminder data required for its tasks. Keep migration grants separate. Verify no scripts or reporting jobs still depend on the old privileges. Rehearse restoring the prior service build using its own runtime role.

**Rollback rule.** Before ownership is enforced, drain in-flight writes and route back to the compatible local adapter against the same tables. After enforcement, roll back the JobHunt service binary. A stale local writer must stay disabled. If neither version is compatible, pause the affected writes and repair forward while Core remains available.

## D. Sign-off record

For each release, record the operator, timestamp, previous and candidate revisions, migration version, active owner, observed recovery time, queue age, duplicate outcomes, Core latency, test evidence and rollback decision. Advance only after the [acceptance checks](microservices-roadmap.md#7-how-to-judge-success) pass.
