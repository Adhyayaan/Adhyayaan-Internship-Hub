# Local development: the whole architecture on one machine

`pnpm local` runs the same architecture as production on a laptop:
- the gateway, the eight services and the JobHunt worker, as separate processes;
- nine service databases, Kafka, Redis, an OpenTelemetry Collector and Tempo;
- the web app.

The infrastructure runs in Docker. The application processes run on the host so that rebuilds stay fast.

It never reads the repository's `.env`, because that file can point at a real database. Nothing is sent to real people:
- email is written to files instead of being sent (unless you opt in to Resend, below);
- Google Calendar is switched off;
- the JobHunt crawler of government websites stays off unless you ask for it.

The platform has no SMS or payment integration. Anything like that added later must check `EXTERNAL_SIDE_EFFECTS` (`src/lib/side-effects.ts`).

## What you need

| | macOS (Intel or Apple Silicon) | Windows 10/11 | Linux |
|---|---|---|---|
| Node 24+ | `brew install node@24` or nvm | nodejs.org installer or nvm-windows | nvm or distribution packages |
| pnpm | `corepack enable` | `corepack enable` | `corepack enable` |
| Docker | Docker Desktop | Docker Desktop (WSL 2 backend) | Docker Engine with the compose plugin |
| `--tls` only | built in | Git for Windows (bash and openssl) | built in |

Every image is multi-architecture, so arm64 machines run the same setup.

On Windows, run the commands from PowerShell, Git Bash or a WSL 2 shell. The root `preinstall` script needs `sh`, which Git for Windows provides.

The CLI refuses Node older than 24 (production runs 24; CI uses 26).

## Start, stop, inspect

```bash
pnpm install
pnpm local up              # containers, setup, build, then every process and the web app
pnpm local status          # containers, each process, and its health
pnpm local logs gateway --follow
pnpm local restart learning   # one process (rebuilds the API first); `pnpm local restart` restarts all
pnpm local stop            # the processes only; the containers keep running
pnpm local start           # the processes again
pnpm local down            # processes and containers (the data stays in Docker volumes)
pnpm local down --volumes  # also delete every database, topic and the .local folder
```

Run `pnpm local` from the repository root.

`up` options:
- `--tls`: mutual TLS between processes, as in production.
- `--no-web`: skip the Vite dev server.
- `--jobhunt`: run JobHunt's crawler and schedules.
- `--no-build`: skip the API build.

| What | Where |
|---|---|
| Web app | http://localhost:5173 |
| API gateway | http://127.0.0.1:3000/api/healthz |
| Services | 127.0.0.1:3101–3108 (HTTP), 4100–4108 (gRPC) |
| Postgres | 127.0.0.1:15432, superuser `adhyayaan_local` / `local-postgres-password` |
| Kafka | 127.0.0.1:19092 (SASL/SCRAM; users `svc-<service>`, passwords `local-svc-<service>-password`) |
| Redis | 127.0.0.1:16379 (app user `adhyayaan` / `local-redis-app-password`; admin `default` / `local-redis-password`) |
| OTel Collector | 127.0.0.1:4318 (OTLP/HTTP), 4317 (gRPC), health on :13133 |
| Tempo / Grafana | http://127.0.0.1:3200 / http://127.0.0.1:3300 (Explore → Tempo) |
| Emails | `.local/mail/*.json`, one file per email. Sign-up codes and reset links are there. With `LOCAL_EMAIL=resend`, `RESEND_API_KEY` and `MAIL_FROM` in `.local/local.env`, they are sent through Resend instead, and the rest of the side effects stay off. Run `pnpm local restart` after changing them. |
| Files | `.local/storage` |
| Process logs | `.local/logs/<process>.log` |

These credentials are for development only, and the ports are published on 127.0.0.1 only.

### Databases

```bash
pnpm local psql learning        # a service's database (identity, profile, courses, reels, learning, projects, communication, ai, jobhunt)
pnpm local psql test            # adhyayaan_test, for the integration suites
pnpm local migrations status    # the version-controlled migrations of the local databases
```

## What `up` sets up

`pnpm local setup` does the same steps without starting anything. It is idempotent.

1. **Postgres.** It creates the roles exactly as production does:
   - a runtime group and an `_app` login, which can read and write rows;
   - an owner group and a `_migrate` login, which can change the schema.

   Then it creates one database per service, `adhyayaan_<service>`, which only that service's roles can connect to. It also creates `adhyayaan_test`.
2. **Schemas.** It applies the version-controlled migrations in `deploy/migrations/<service>`, using `tools/migrate.mts`. These are the same files production applies. Locally the plan is approved automatically. Nothing uses `db push`.
3. **Content.** The course catalogue and study books go into Courses' database, and the images into `.local/storage`. Existing documents are never overwritten.
4. **Kafka.** `node deploy/kafka/provision.mjs --local` creates the topics, the retry and dead-letter topics, one SCRAM user per service, and their ACLs. It runs a second time with `KAFKA_NAMESPACE=test`: the integration tests' own copies of every topic and consumer group (prefixed `test.`), so tests never read, commit or retry the running stack's events.
5. **Redis.** It checks that the ACL in `deploy/local/redis-users.acl` is applied: the app's user can only use the limiters' keys and commands.
6. **Signing keys.** `.local/keys` holds one Ed25519 key per signer plus `jwks.json`, in the format `tools/service-keys.mts` writes.
7. **Certificates** (`--tls` only). It creates a local internal CA and one certificate per process in `.local/tls`.

## Optional keys

```bash
cp deploy/local/local.env.example .local/local.env    # then fill in development AI keys or a Google OAuth client
```

Only the names listed in that file are read. A database URL, S3, Resend or CloudFront setting copied into it is ignored, with a warning.

## Remote infrastructure instead of Docker

`.local/remote.env` (template: `deploy/local/remote.env.example`) points the same processes at existing servers instead of the compose stack. When it is present, Docker is not started. `REMOTE_PG_URL` plus `REMOTE_DB_PREFIX` name a login and its nine `<prefix>_<service>` databases.

- **Migrations:** when the prefix is `adhyayaan` or that one login owns the databases, migrations run in single-login mode, with no `SET ROLE` and no runtime grants.
- **Kafka:** `REMOTE_KAFKA_*` sets SASL/SCRAM with one user per process (`REMOTE_KAFKA_USER_FORMAT`, e.g. `{service}_service`) and that user's `<user>.password` from `REMOTE_KAFKA_PASSWORDS_DIR`. Topics and ACLs are provisioned on the broker host with `deploy/kafka/adhyayaan-kafka-provision.sh`. `provision.mjs --skip-users` leaves SCRAM users alone.
- **Redis:** `REMOTE_REDIS_*` sets one ACL user per process in the same way.
- **S3 and the CDN:** `REMOTE_S3_*`, `REMOTE_AWS_*`, `REMOTE_CDN_URL` and `REMOTE_CLOUDFRONT_*` serve lesson videos and images from the bucket, redirecting to signed CDN links. Setup's content seed never writes to that bucket.
- **Tracing:** `REMOTE_OTLP_ENDPOINT` sends traces to that collector.

Anything left out is off. `pnpm local env` refuses in this mode, and integration tests never run against it.

`pnpm local import <plain .sql dump> --exact` copies a dump without sanitizing it, for a cutover rehearsal. It restores into a temporary database on the compose Postgres, then copies into the remote databases. A login that is not a superuser cannot pause foreign-key checks, so their constraints are dropped and re-added inside the load transaction. The import refuses `--exact` while `LOCAL_EMAIL=resend` is on.

## Importing a snapshot of the monolith's database

The importer copies a **sanitized** `pg_dump` of the existing single database into the nine service databases. It only ever connects to the compose Postgres.

```bash
pnpm local stop
pnpm local import ~/Downloads/adhyayaan-sanitized.dump --dev-password "local dev password" [--replace]
```

1. It restores the dump into a temporary database, `adhyayaan_import_<time>`, which is dropped afterwards unless you pass `--keep-temp`. The dump can be custom format (`pg_dump -Fc`) or plain SQL, and the restore runs inside the container, so Postgres client tools on the host are not needed.
2. It sanitizes the temporary copy, whatever the snapshot already did:
   - deletes sessions, sign-up codes and password-reset tokens;
   - clears Google tokens;
   - masks every email column as `learner-<hash>@example.invalid`, giving the same address in every table.

   `--dev-password` sets every account's password to the one you give. Without it, the imported password hashes are kept, so a learner whose password you know can sign in with it.
3. It builds Profile's activity from the existing learning activity. This has to run while every table is still in one database.
4. It copies each service's own tables into its database with the same ids, timestamps, values and relationships:
   - Columns both schemas share are copied.
   - A column that exists only in the new schema takes its default.
   - A column that exists only in the snapshot stops the import before anything is copied, because that data would be lost.
   - The old plumbing tables (`event_deliveries`, `event_failures`) are reported and not copied.
5. It verifies the result:
   - identical row counts and checksums for every table;
   - no broken foreign key inside any service;
   - no reference to a missing learner or enrolment;
   - sequences continue past every copied id;
   - storage references (`object_path`, `storage_key`) are kept and counted.

   The files those references point to are not in the dump. Copy them into `.local/storage` if you need to open them.
6. It starts the stack and fills each service's directories from Identity and Learning over gRPC, using `tools/projection-backfill.mts`. Run `pnpm local backfill` to do this step again on its own.

If the service databases already hold data, the import refuses unless you pass `--replace`, which discards the local data.

### Making the sanitized snapshot (operator, never on a laptop)

On the database host, dump the production database into a scratch database there, run your sanitization, then dump the scratch database. Never sanitize in place. A sanitized snapshot still contains real learning records, so keep it encrypted and delete it when you are done.

```bash
sudo -u postgres pg_dump -Fc adhyayaan > /root/adhyayaan-raw.dump
sudo -u postgres createdb adhyayaan_sanitize && sudo -u postgres pg_restore -d adhyayaan_sanitize /root/adhyayaan-raw.dump
# Anything the importer does not already clear (it removes credentials and masks emails) is removed here, for example names:
sudo -u postgres psql -d adhyayaan_sanitize -c "UPDATE learners SET name = 'Learner ' || left(md5(id), 6)"
sudo -u postgres pg_dump -Fc adhyayaan_sanitize > /root/adhyayaan-sanitized.dump
sudo -u postgres dropdb adhyayaan_sanitize; shred -u /root/adhyayaan-raw.dump
```

## Integration tests against this stack

```bash
pnpm local env                 # prints TEST_DATABASE_URL, TEST_REDIS_URL, TEST_REDIS_APP_URL
export TEST_DATABASE_URL=postgresql://adhyayaan_local:local-postgres-password@127.0.0.1:15432/adhyayaan_test
DATABASE_URL=$TEST_DATABASE_URL pnpm --filter @workspace/db run push </dev/null      # the test database only
DATABASE_URL=$TEST_DATABASE_URL STORAGE_PROVIDER=local pnpm --filter @workspace/scripts run content:seed
pnpm local stop                # the suites share Kafka's consumer groups with the local processes
pnpm --filter @workspace/scripts exec tsx --test --test-concurrency=1 ../artifacts/api-server/tests/local-architecture.test.ts
```

| Suite | What it covers |
|---|---|
| `local-architecture` | The nine service databases from the migrations. A monolith snapshot built from `origin/main`'s schema is imported, sanitized and verified. Then it checks: sign-in with imported passwords; learning progress; sequences; storage references; database isolation per login; projection backfills over gRPC; outbox → Kafka → consumers; WebSockets through the gateway, closed by a password reset in Identity; a stopped consumer catching up; a stopped broker. |
| `migrations` | `tools/migrate.mts`: approval by plan hash, the ledger, ownership, rollback of a failing migration, and refusal of edited, missing or out-of-order migrations. |
| `services`, `mtls`, `tracing`, `load` | The split processes, gRPC permissions, mutual TLS, traces, and load with a service killed. |
| `kafka-events`, `erasure` | Ordering, retries, dead letters, replay, ACLs, Kafka outages, erasure end to end. |
| `limits` | Redis across replicas, Redis and Postgres outages, and each limiter's failure policy. |
| `account-and-chat`, `reels`, `reels-learning`, `logbook-notes`, `service-routes` | Product flows and the route contract. |

The section on integration suites in [CLAUDE.md](../CLAUDE.md) lists what each one needs.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Docker with the compose plugin is required` | Start Docker Desktop, or install the compose plugin. |
| A port is already in use (3000, 5173, 15432, ...) | Stop whatever holds it, or `pnpm local down`. |
| `<process> exited during start` | `pnpm local logs <process>`. A migration added since the last `up` needs `pnpm local setup`. |
| `Redis ACL is not applied` | `docker compose -f deploy/local/compose.yaml up -d --force-recreate redis` |
| Kafka consumers log "Unknown topic" | `pnpm local setup`, or both `node deploy/kafka/provision.mjs --local` and `KAFKA_NAMESPACE=test node deploy/kafka/provision.mjs --local` (after adding a consumer group). |
| `NODE_MODULE_VERSION` error from `confluent-kafka-javascript.node` | The native Kafka client was built for another Node. `pnpm rebuild @confluentinc/kafka-javascript`; if that keeps the old binary, delete its `build/` folder first. |
| A test says to stop the local processes | `pnpm local stop`; the processes share consumer groups with the test. |
