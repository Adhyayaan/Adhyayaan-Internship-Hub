# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Adhyayaan is an AI-supported, project-based internship learning platform for final-year college students in West Bengal. `replit.md` holds the full product rules and admin procedures; `design.md` is the mandatory UI standard (read it before any UI work); `.agents/memory/` holds standing product requirements (learning principles, plain language, programme scope).

## Commands

pnpm only (a `preinstall` hook rejects npm/yarn). Node ≥ 24 (CI uses 26; `pnpm local` refuses older). After switching Node versions, `pnpm rebuild` the native Kafka client (`@confluentinc/kafka-javascript`); if it still fails to load, delete its `build/` and rebuild.

```bash
pnpm run typecheck                         # libs (tsc --build) + every artifact + scripts
pnpm run typecheck:libs                    # run first if an app typecheck reports missing @workspace/* exports (stale lib declarations)
pnpm --filter @workspace/adhyayaan run typecheck
pnpm --filter @workspace/adhyayaan build   # CI sets PORT=5173 BASE_PATH=/
pnpm --filter @workspace/api-server build  # esbuild bundle -> artifacts/api-server/dist

# Whole local architecture (docs/local-development.md): Docker stack (Postgres, Kafka KRaft, Redis, OTel Collector,
# Tempo, Grafana), nine service databases + migrations, Kafka topics/ACLs, signing keys, gateway + 8 services + worker + web.
# Never reads the root .env; real emails and Google calls are off (EXTERNAL_SIDE_EFFECTS=off, mail lands in .local/mail).
pnpm local up [--tls] [--jobhunt] [--no-web]     # also: down [--volumes], start, stop, restart [process], status,
pnpm local logs [process] [--follow]             #       psql <service>, setup, backfill, env, migrations [status|plan|check]
pnpm local import <snapshot.dump> [--dev-password <pw>]   # sanitized monolith snapshot -> temp DB -> nine service databases

# Dev (monolith only): API first, then web. Vite proxies /api to API_PORT.
pnpm --filter @workspace/api-server run dev                    # builds, then runs dist with ../../.env (API_PORT or PORT, default 3000)
API_PORT=3000 WEB_PORT=5173 pnpm --filter @workspace/adhyayaan run dev
pnpm --filter @workspace/api-server run dev:services             # same API split into gateway + 8 services + JobHunt worker (docs/service-design.md §8-9)

# API contract changes: edit lib/api-spec/openapi.yaml, then regenerate hooks + zod schemas
pnpm --filter @workspace/api-spec run codegen

# Schema changes (docs/schema-migrations.md): edit lib/db/src/schema, then generate the versioned SQL per service
# into deploy/migrations/<service>/ and commit it; CI's migrations:check fails when they disagree.
SERVICE=learning pnpm --filter @workspace/db run migrations:generate --name add_log_tags   # one service at a time
# Production never pushes: an operator runs scripts/production-migrations.sh plan, then apply --approve <hash>.
# Drizzle push is for development and test databases only (uses whatever DATABASE_URL is set; check it first)
pnpm --filter @workspace/db run push
SERVICE=reels pnpm --filter @workspace/db run push:service   # one service's tables only (its own database, phase 4)

# Service boundaries: regenerates the data-access report, role SQL and per-service schemas; --check is CI's gate
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tools/service-data-access.mts [--check]
# gRPC/Kafka contracts (lib/contracts, Protobuf): lint, breaking check against main, regenerate
cd lib/contracts && pnpm exec buf lint && BUF_AGAINST=origin/main node breaking.mjs && pnpm exec buf generate

# Production (app.adhyayaan.com), on the server as ubuntu in /etc/apps/Adhyayaan-Production (docs/production-deployment.md)
./deploy.sh [--force]                      # deploys origin/main: build, stop if a migration is pending, back up, restart, check
sudo scripts/production-migrations.sh plan # then: apply --approve <plan hash> --by "<name>", then ./deploy.sh --force
```

Tests use Node's built-in runner on `*.test.mjs` files that import `.ts` sources directly. There is no lint script.

```bash
node --experimental-strip-types --test path/to/file.test.mjs                 # one test file
node --experimental-strip-types --test --test-name-pattern "name" path/to/file.test.mjs
node --experimental-strip-types --test artifacts/api-server/src/lib/*.test.mjs artifacts/adhyayaan/src/lib/*.test.mjs   # what CI runs
# Integration (needs a throwaway Postgres; push the schema to it first):
DATABASE_URL=$TEST_DATABASE_URL pnpm --filter @workspace/db run push </dev/null
pnpm --filter @workspace/scripts exec tsx --test ../artifacts/api-server/tests/account-and-chat.test.ts
```

Integration suites in `artifacts/api-server/tests/` and what they need beyond `TEST_DATABASE_URL`:
- **Local stack** (`pnpm local up`, or `docker compose -f deploy/local/compose.yaml up -d --wait` plus `node deploy/kafka/provision.mjs --local` and `KAFKA_NAMESPACE=test node deploy/kafka/provision.mjs --local`, rerun after changing consumer groups): `kafka-events`, `erasure`, `services`, `tracing`, `mtls`, `load` and `limits` (Redis). Run every suite that uses Kafka (these, plus `account-and-chat` and `logbook-notes`, which start the consumers in-process) with `--test-concurrency=1`: parallel files share consumer groups and take each other's events. Tests use Kafka namespace `test` (prefixed topics and groups), so they never share events with a running local stack.
- **Their own throwaway servers**, needing `initdb`/`pg_ctl` on `PATH` or `PG_BIN`, and Docker: `database-move`, `stores-tls` and `kafka-tls`.
- **Whole local stack** (`pnpm local up`, then `pnpm local stop`, because it stops and restarts the shared broker): `local-architecture` (snapshot import, auth, isolation, backfills, outbox, WebSockets, Kafka recovery; set `SNAPSHOT_SCHEMA_REF=origin/main`) and `migrations`.
- **No database:** `erasure-coverage`.

`api-server`'s typecheck also checks `tools/` and these tests (`tsconfig.tools.json`).

Package scripts (`test:*` in `artifacts/api-server` and `artifacts/adhyayaan`) are named shortcuts for the same runner. Tests that import modules with extensionless relative imports need `--import ./test/ts-resolve.mjs` (see `test:learning-profile`). Some component-level tests live outside `src/lib`, for example `src/components/dashboard/metrics.test.mjs`, and CI does not run them; run them directly.

## Architecture

pnpm workspace: `artifacts/*` are deployable apps, `lib/*` are shared packages consumed as `@workspace/<name>`.

- **Contract-first API.** `lib/api-spec/openapi.yaml` is the source of truth. Orval generates `lib/api-client-react/src/generated` (React Query hooks such as `useListLogs`, `getListLogsQueryKey`, and the TS types) and `lib/api-zod/src/generated` (Zod request/response schemas). The server validates input with `@workspace/api-zod` schemas (`CreateLogBody.safeParse`, `ListLogsResponse.parse`). Never hand-edit generated files. Keep request bodies as named components in the spec.
- **`artifacts/api-server`.** Express 5, with one router file per domain in `src/routes/` and domain logic in `src/lib/`. All traffic is under `/api`. Auth is custom: scrypt password hashes plus opaque session cookies (`src/lib/auth.ts`), and handlers use the `requireStudent` / role middleware with `req.learner`. Identity and ownership always come from the server. The course catalogue is static JSON (`src/data/courses.json`); authored study books are in `src/data/study/`. AI calls are server-side only, via `@workspace/integrations-openai-ai-server`, with a fallback provider (`ai-fallback.ts`). Every text AI call must pass a usage tag `{ area, userId }` (`src/lib/ai-usage.ts`; `userId` is null for platform jobs). A new feature adds its area to `AI_AREAS` with the service that makes the call. The token counts travel as `ai.usage_recorded` events to the AI service's `ai_usage` table, which the superadmin AI usage page reads.
- **`lib/db`.** The Drizzle schema lives in `src/schema/` (`learning.ts`, `practice.ts`, `study.ts`, …). Runtime SQL goes through Drizzle and is parameterized. Never add startup DDL or automatic migrations. Schema changes ship as the reviewed SQL in `deploy/migrations/<service>/`, applied by `artifacts/api-server/tools/migrate.mts` (plan hash approval, ledger `adhyayaan_ops.schema_migrations`). Other database changes go in operator-run, version-controlled tools (`artifacts/api-server/tools/`, `deploy/postgres/`). Admin and superadmin role scripts are in `lib/db/scripts`.
- **Microservices** (`docs/migration-progress.md` is the record; `docs/service-design.md`, `docs/communication-migration-plan.md`):
  - **Runtime.** One bundle. `SERVICE` picks the process: `all` (the monolith, development default), `gateway` (the edge plus Identity), one of the 8 domain services, or `jobhunt-worker`. Route ownership is in `src/services/registry.ts`.
  - **Sync calls.** REST stays at the gateway; between services it is gRPC (ConnectRPC, `lib/contracts` Protobuf, `src/rpc/`). Every call carries an Ed25519 service assertion scoped to one method, and only listed callers may call it. Calls have deadlines, retries and circuit breakers.
  - **Events.** Kafka, through the transactional outbox (`src/lib/events.ts`, `src/lib/kafka/`). Consumers are idempotent and ordered per key, with retry and dead-letter topics. A new consumer group goes in `src/services/messaging.ts`, with its handler in `src/lib/kafka/handlers.ts` and its handler file in `HANDLER_FILES` in `tools/service-data-access.mts`. Production also needs the new topics and ACLs in `deploy/kafka/adhyayaan-kafka-provision.sh`. That script's lists come from `tools/kafka-manifest.mts`, and no generator is committed, so update them by hand. Run it with `sudo bash` on the broker host before deploying the code that uses them.
  - **Data ownership.** Each table has one owner (`src/services/data-ownership.ts`). A service never touches another's tables, including through shared libs: ask the owner over gRPC, or keep a projection fed by its events. No foreign key crosses services; cross-service references are listed in `lib/db/src/schema/references.ts`. After schema or ownership changes, rerun `service-data-access.mts`, which regenerates `deploy/postgres/service-roles.sql`.
  - **Account erasure.** A table holding a learner id needs a rule in its service's `src/lib/erasure/plans/<service>.ts`, which `tests/erasure-coverage.test.ts` enforces. Stored files are deleted through the `storage_deletions` queue.
  - **Authorisation.** Sensitive checks ask the owner (Identity) and fail closed. They never use a projection.
  - **Rate limits.** A new limiter (`sharedStore(name)`) needs a failure policy in `LIMITER_POLICIES` (`src/lib/shared-limits.ts`): `strict` for sign-in, OTP and paid AI calls, `open` otherwise.
  - **Operations.** [database-moves.md](docs/database-moves.md), [kafka-operations.md](docs/kafka-operations.md), [redis-operations.md](docs/redis-operations.md), [mtls.md](docs/mtls.md). No Kubernetes and no service mesh. Observation windows (Profile's 7-day shadow, the 1-week role soak, the 14-day database rollback window) are never shortened; tools have no flag that skips them.
- **`artifacts/adhyayaan`.** React 19, Vite, Tailwind v4, wouter, React Query and shadcn/Radix (`src/components/ui`).
  - Routes are in `src/App.tsx`, pages in `src/pages/`, and the app shell plus shared bits (`PageHeader`, `ErrorPanel`, `Empty`, `CardSkeletons`, `SignInWall`, the `Coach` AI panel) in `src/components/app/`. Feature components are in `src/components/<feature>/`.
  - `src/lib/app.ts` holds the frontend helpers: `useAuth`, `useInvalidateAll` (invalidates dashboard/enrollments/logs/AI/practice after a mutation), `errMsg`, `formatHours` and `fmtINR`.
  - Browser code never hardcodes the backend port.
- **Dates.** "Today" for server rules is India time (`Asia/Kolkata`). Some fields typed as `Date` in the generated client actually arrive as ISO strings, so normalise them with `toDateKey` in `src/components/dashboard/metrics.ts` before comparing.

## Conventions and gotchas

- **Styling.** Design tokens (`--primary` navy, `--accent` coral, `--ledger` teal, `--turmeric`, …) are in `artifacts/adhyayaan/src/index.css`. Page-specific motion and styling are appended there as prefixed, scoped class groups (`.wb-*` dashboard banner, `.mm-*`/`.xh-*` Explore, `.lj-*` Logbook), each with a `prefers-reduced-motion` block. Don't change global tokens for a single page.
- **Fast Refresh.** Component `.tsx` files export only components; put helpers and constants in a sibling `.ts` file.
- **Never fabricate data in the UI.** Don't fabricate metrics, progress, fees or AI output. Fees are indicative, enrolment is a free preview, AI quizzes are formative, and imported programmes are planning blueprints (see `replit.md` "Architecture and boundaries").
- **Caches and files.** Clear all user-specific query caches when the session changes. Never store uploaded file bytes in Postgres (use App Storage plus metadata), and check access before streaming a file.
- **Repo `.env`.** The root `.env` (gitignored) points the API at a real database. Use a local database for anything that writes test data.
- **Email.** Password and welcome emails go through Resend (`RESEND_API_KEY`, `MAIL_FROM`, and `PUBLIC_APP_ORIGIN` for reset links; see README). The API sends at most 100 a day (`MAIL_DAILY_LIMIT`), and welcome emails stop at 80 so password emails still get out.
- **CI.** `.github/workflows/ci.yml` runs on PRs to `main`: typecheck, contract lint and breaking checks, the zero-cross-service-access check, unit tests, the integration suites above (against Postgres 17, the compose stack, and throwaway clusters), then both builds. Its `deploy-production` job (off until the `PRODUCTION_DEPLOY_ENABLED` variable is set) runs `scripts/deploy-production.sh <sha>` over SSH into the separate installation `/etc/apps/Adhyayaan-Production` (app.adhyayaan.com, `adhyayaan-prod-*` units, docs/production-deployment.md). It never changes a schema; it stops when a migration is pending. Until that job is on, deploys are manual with the repo-root `deploy.sh` (Commands above). The Grafana dashboard for service health and traffic is in `deploy/grafana/`. `scripts/deploy-ci.sh` now refuses to run; the old `/etc/apps/Adhyayaan-Internship-Hub` installation and its database are left as they are.
