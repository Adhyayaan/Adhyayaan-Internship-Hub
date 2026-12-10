# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Adhyayaan is an AI-supported, project-based internship learning platform for final-year college students in West Bengal. `replit.md` holds the full product rules and admin procedures; `design.md` is the mandatory UI standard (read it before any UI work); `.agents/memory/` holds standing product requirements (learning principles, plain language, programme scope).

## Commands

pnpm only (a `preinstall` hook rejects npm/yarn). Node ≥ 24 (CI uses 26).

```bash
pnpm run typecheck                         # libs (tsc --build) + every artifact + scripts
pnpm run typecheck:libs                    # run first if an app typecheck reports missing @workspace/* exports (stale lib declarations)
pnpm --filter @workspace/adhyayaan run typecheck
pnpm --filter @workspace/adhyayaan build   # CI sets PORT=5173 BASE_PATH=/
pnpm --filter @workspace/api-server build  # esbuild bundle -> artifacts/api-server/dist

# Dev: API first, then web. Vite proxies /api to API_PORT.
pnpm --filter @workspace/api-server run dev                    # builds, then runs dist with ../../.env (API_PORT or PORT, default 3000)
API_PORT=3000 WEB_PORT=5173 pnpm --filter @workspace/adhyayaan run dev

# API contract changes: edit lib/api-spec/openapi.yaml, then regenerate hooks + zod schemas
pnpm --filter @workspace/api-spec run codegen

# Database schema (Drizzle push; uses whatever DATABASE_URL is set; check which database it points to first)
pnpm --filter @workspace/db run push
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

Package scripts (`test:*` in `artifacts/api-server` and `artifacts/adhyayaan`) are named shortcuts for the same runner. Tests that import modules with extensionless relative imports need `--import ./test/ts-resolve.mjs` (see `test:learning-profile`). Some component-level tests live outside `src/lib`, for example `src/components/dashboard/metrics.test.mjs`, and CI does not run them; run them directly.

## Architecture

pnpm workspace: `artifacts/*` are deployable apps, `lib/*` are shared packages consumed as `@workspace/<name>`.

- **Contract-first API.** `lib/api-spec/openapi.yaml` is the source of truth. Orval generates `lib/api-client-react/src/generated` (React Query hooks such as `useListLogs`, `getListLogsQueryKey`, and the TS types) and `lib/api-zod/src/generated` (Zod request/response schemas). The server validates input with `@workspace/api-zod` schemas (`CreateLogBody.safeParse`, `ListLogsResponse.parse`). Never hand-edit generated files. Keep request bodies as named components in the spec.
- **`artifacts/api-server`.** Express 5, with one router file per domain in `src/routes/` and domain logic in `src/lib/`. All traffic is under `/api`. Auth is custom: scrypt password hashes plus opaque session cookies (`src/lib/auth.ts`), and handlers use the `requireStudent` / role middleware with `req.learner`. Identity and ownership always come from the server. The course catalogue is static JSON (`src/data/courses.json`); authored study books are in `src/data/study/`. AI calls are server-side only, via `@workspace/integrations-openai-ai-server`, with a fallback provider (`ai-fallback.ts`).
- **`lib/db`.** The Drizzle schema lives in `src/schema/` (`learning.ts`, `practice.ts`, `study.ts`, …). Runtime SQL goes through Drizzle and is parameterized. Never add startup DDL or migration scripts. Admin and superadmin role scripts are in `lib/db/scripts`.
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
- **CI.** `.github/workflows/ci.yml` runs on PRs to `main`: typecheck, unit tests, integration tests against Postgres 17, then both builds. Pushes to `main` can deploy to production over SSH (`scripts/deploy-ci.sh`).
