# Production deployment of the new architecture (app.adhyayaan.com)

The new architecture runs as a **separate installation** on the existing Ubuntu host. The existing installation keeps running as it is, and nothing here modifies it:
- `/etc/apps/Adhyayaan-Internship-Hub`
- `/etc/adhyayaan`
- `adhyayaan.service`
- `demo-v1.adhyayaan.com`
- its database `adhyayaan`

Its CI deploy job has been removed in this version. It keeps the release it runs, and this version's `scripts/deploy-ci.sh` refuses to run.

**Release gate.** Do not bootstrap or deploy until the whole local architecture has passed ([local-development.md](local-development.md)) and the release owner has approved the release in writing. Merging to `main` deploys nothing until `PRODUCTION_DEPLOY_ENABLED` is set and a reviewer approves the `production-app` environment.

## Layout

| What | Where |
|---|---|
| Checkout (deploys move it to the released commit) | `/etc/apps/Adhyayaan-Production` |
| Settings and secrets | `/etc/adhyayaan-production`: `app.env`, `<process>.db.env`, `db/`, `keys/`, `tls/`, `pki/`, `kafka/`, `kafka-users/`, `redis/` |
| Data | `/var/lib/adhyayaan-production`: `storage/`, `kafka/`, `redis/`, `tempo/` |
| Database backups (each deploy) | `/var/backups/adhyayaan-production/<time>-<sha>/` |
| Web app | `/var/www/app.adhyayaan.com` |
| Units | `adhyayaan-prod.target`, `adhyayaan-prod-gateway.service`, `adhyayaan-prod@<service>.service` (courses, profile, reels, learning, projects, communication, ai, jobhunt, jobhunt-worker), `adhyayaan-prod-kafka`, `adhyayaan-prod-redis`, `adhyayaan-prod-tempo`, `adhyayaan-prod-pki-renew.timer` |
| Linux users | `adhyayaan-prod-<process>` per process, `adhyayaan-prod-kafka`, `-redis`, `-tempo`; shared group `adhyayaan-prod` |
| Databases (existing Postgres server) | `adhyayaan_prod_<service>` (9), roles `adhyayaan_prod_<service>[_owner,_app,_migrate]` |

All ports are on loopback and differ from the existing installation's:

| Component | Port |
|---|---|
| Gateway | 3400 |
| Services | 3401–3408 |
| gRPC | 4400–4408 |
| Kafka | 9192–9194 |
| Redis | 6390 |
| Tempo | 4328 (OTLP), 3210 (query) |

Internal names are `<service>.prod.adhyayaan.internal`, mapped to 127.0.0.1 in `/etc/hosts`.

## First installation

### 1. Prerequisites (root)

```bash
node --version            # 24 or newer
apt install -y postgresql-client redis-server nginx certbot rsync
systemctl disable --now redis-server   # only if nothing else uses the distribution's Redis; the installation runs its own
```

Install Kafka 4.1 to `/opt/kafka` and Tempo to `/usr/local/bin/tempo`, following [kafka-operations.md](kafka-operations.md) steps 1 and "Tracing". Install only the binaries: the units come from this repository.

### 2. DNS

Point an `A` record (and `AAAA` if the host has IPv6) for `app.adhyayaan.com` at the host.

### 3. Bootstrap (root, idempotent)

```bash
git clone <repository URL> /tmp/adhyayaan-bootstrap && cd /tmp/adhyayaan-bootstrap && git checkout <approved commit>
sudo deploy/production/bootstrap.sh --ref <approved commit>
# or, when the nine adhyayaan_prod_<service> databases already exist and are owned by one existing login:
sudo deploy/production/bootstrap.sh --ref <approved commit> --shared-db-login <login>
```

With `--shared-db-login`, no database roles are created and nothing in Postgres changes. It asks for the login's password once, checks that the login owns each database, and writes every `<process>.db.env` with that login. It also leaves `db/shared-login`, so `production-migrations.sh` runs migrations as that login. The cost is isolation: one login reaches all nine databases, and every other database it owns.

It creates only new things:
- the checkout, directories, users and `/etc/hosts` names;
- signing keys (`tools/service-keys.mts`);
- the internal CA and a certificate for each process;
- the nine databases and their logins (`deploy/production/create-databases.sh`);
- Kafka, which it formats and starts before provisioning topics, users and ACLs;
- Redis, with its ACL and a generated password written into `app.env`;
- Tempo, the units and file ownership (`deploy/systemd/install-users.sh` with `ADHYAYAAN_USER_PREFIX=adhyayaan-prod`);
- a temporary HTTP-only Nginx site for the certificate challenge.

It does not apply migrations or start the application.

### 4. Settings

Edit `/etc/adhyayaan-production/app.env` (template: `deploy/production/app.env.example`) and replace every `REPLACE`:
- **New `SESSION_SECRET` and `CHAT_KEY_SECRET`** (`openssl rand -hex 32`). Never reuse the existing installation's.
- **S3.** Give this installation its own bucket, or at least its own prefix, and its own CloudFront key, so neither installation can delete the other's files.
- **Resend.** The API key and `MAIL_FROM`.
- **Google OAuth.** Add `https://app.adhyayaan.com/api/auth/google/callback` to the client's redirect URIs.
- **AI provider keys.**

Leave `EXTERNAL_SIDE_EFFECTS` unset: production sends email.

### 5. Deploy user

Use the existing deploy account, or a new one that owns `/etc/apps/Adhyayaan-Production`. The bootstrap installs the deploy's root actions as a root-owned helper outside the checkout (`/usr/local/sbin/adhyayaan-prod-deploy-root`, from `deploy/production/deploy-root.sh`), so nothing the deploy user can edit runs as root. The deploy account needs exactly these sudo rights, in `/etc/sudoers.d/adhyayaan-production` (edit with `sudo visudo -f /etc/sudoers.d/adhyayaan-production`):

```
deploy ALL=(root) NOPASSWD: /usr/local/sbin/adhyayaan-prod-deploy-root
deploy ALL=(adhyayaan-prod-courses) NOPASSWD: /etc/apps/Adhyayaan-Production/scripts/production-migrations.sh content
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl is-active --quiet adhyayaan-prod@jobhunt-worker.service
```

The helper's `check-migrations` compares each database's ledger (read as `postgres`) with the commit's migration files, which it only hashes, so the deploy account never gets a migration login and cannot change a schema. The content seed runs as Courses' own user, whose code the deploy account ships anyway. The web app is published by the deploy account itself into `/var/www/app.adhyayaan.com`, which it owns (group `www-data`). Changes to the units, `deploy-root.sh` or `install-users.sh` take effect only when an operator reruns `sudo deploy/production/bootstrap.sh`.

`apply` is deliberately not in this list: only an operator applies migrations.

For CI, add a dedicated key to the deploy user's `~/.ssh/authorized_keys`, restricted to the deploy script:

```
command="/etc/apps/Adhyayaan-Production/scripts/deploy-production.sh --from-ssh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA... ci-production-app
```

### 6. Database schemas (operator approval)

```bash
sudo /etc/apps/Adhyayaan-Production/scripts/production-migrations.sh plan       # read every statement
sudo /etc/apps/Adhyayaan-Production/scripts/production-migrations.sh apply --approve <plan hash> --by "<your name>"
```

See [schema-migrations.md](schema-migrations.md) for the procedure and its rules.

### 7. Data

Choose one, and record the decision with the release approval:
- **Start empty.** New accounts only, on the new domain.
- **Move the existing data.** This is a separate, approved cutover that needs a maintenance window:
  1. Take a read-only `pg_dump` of the existing database. Reading it does not change it.
  2. Restore it into a scratch database on the host.
  3. Copy it into the `adhyayaan_prod_*` databases.

  The verification `tools/import-snapshot.mts` does locally applies here too: counts, checksums, relationships and sequences. Rehearse the cutover locally first with a sanitized snapshot (`pnpm local import`).

  The local importer refuses any server other than the local one. A production run of the same steps is written up and approved as its own change.

### 8. TLS certificate and the full Nginx site

```bash
sudo certbot certonly --webroot -w /var/www/app.adhyayaan.com -d app.adhyayaan.com
sudo install -m 0644 /etc/apps/Adhyayaan-Production/deploy/production/nginx/app.adhyayaan.com.conf /etc/nginx/sites-available/app.adhyayaan.com
sudo nginx -t && sudo systemctl reload nginx
```

### 9. First release (after approval)

```bash
sudo -iu deploy /etc/apps/Adhyayaan-Production/scripts/deploy-production.sh <approved 40-character sha>
```

For later releases, `/etc/apps/Adhyayaan-Production/deploy.sh` (run as the deploy user) fetches `main` and runs the same script on its latest commit; it does nothing if that commit is already live, unless given `--force`.

It runs these steps, stopping at the first failure:
1. Checks out the commit, installs dependencies and builds the web app and the API.
2. **Refuses if any migration is pending.** It never changes a schema.
3. Backs up all nine databases.
4. Adds new course content, without overwriting edits.
5. Publishes the web app and installs the units.
6. Restarts Courses first, then the other services and the worker, then the gateway, waiting for each to be healthy over mutual TLS.
7. Checks `https://app.adhyayaan.com/`, `/api/healthz` and the WebSocket (an unauthenticated upgrade gets 401).

### 10. CI deploys (optional, after the first release)

In GitHub:
1. Create the environment `production-app` with required reviewers.
2. Add the secret `PRODUCTION_APP_SSH_PRIVATE_KEY`; reuse `SSH_HOST`, `SSH_USER`, `SSH_PORT` and `SSH_KNOWN_HOSTS`.
3. Set the variable `PRODUCTION_DEPLOY_ENABLED=true`.

A push to `main` then validates the commit and waits for a reviewer before `deploy-production` runs.

## Operating

```bash
systemctl status adhyayaan-prod.target 'adhyayaan-prod*'
journalctl -u adhyayaan-prod@learning -f
sudo /etc/apps/Adhyayaan-Production/scripts/production-migrations.sh status
sudo ADHYAYAAN_ETC=/etc/adhyayaan-production LOCAL_STORAGE_ROOT=/var/lib/adhyayaan-production/storage ADHYAYAAN_USER_PREFIX=adhyayaan-prod \
  ADHYAYAAN_GATEWAY_UNIT=adhyayaan-prod-gateway.service /etc/apps/Adhyayaan-Production/deploy/systemd/install-users.sh --check
```

Kafka topics, consumer lag and dead letters work as in [kafka-operations.md](kafka-operations.md), with two differences: the bootstrap server is `127.0.0.1:9194`, and the admin config is `/etc/adhyayaan-production/kafka/admin.properties`. Redis works as in [redis-operations.md](redis-operations.md), on port 6390 with the ACL file `/etc/adhyayaan-production/redis/users.acl`. Certificates work as in [mtls.md](mtls.md), with `PKI_DIR=/etc/adhyayaan-production/pki` and `LOCAL_TLS_DIR=/etc/adhyayaan-production/tls`, renewed daily by `adhyayaan-prod-pki-renew.timer`.

## Rolling back

| What went wrong | Do |
|---|---|
| A release misbehaves, with no migration in it | `deploy-production.sh <previous sha>` |
| A release included migrations | Migrations are forward-only. Deploy the previous sha only if its code works with the new schema (additive changes do). Otherwise restore the backup taken before the release: `pg_restore --clean -d adhyayaan_prod_<service> /var/backups/adhyayaan-production/<time>-<sha>/adhyayaan_prod_<service>.dump`, with the units stopped. |
| The new installation must be switched off | `systemctl disable --now adhyayaan-prod.target`. The existing installation is unaffected. |
