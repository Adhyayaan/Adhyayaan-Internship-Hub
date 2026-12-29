# Redis: rate limits, the AI lock and the query cache

## What Redis holds

Redis is used only to coordinate the processes. It holds three kinds of keys:

- **Rate-limit counters:** `rl:<limiter>:<key>`.
- **The one-AI-request-at-a-time lock:** `ai-lock:<learner>`.
- **The query cache:** `qc:<namespace>:<generation>:<hash>` entries and `qc:gen:<namespace>` generation counters.

All of it can be lost without harm. Nothing is persisted, and a restart only resets the limit windows.

Chat fan-out does not use Redis. Communication replicas already share their events through Postgres `LISTEN/NOTIFY` on Communication's own database. See decision D35 in `migration-progress.md`.

## Failure policies

Each limiter has a failure policy in `LIMITER_POLICIES`, in `artifacts/api-server/src/lib/shared-limits.ts`. A limiter without a policy refuses to start.

| Policy | Limiters | Redis down | Redis and Postgres down |
| --- | --- | --- | --- |
| strict | `auth`, `auth-login`, `auth-register`, `auth-code` (sign-up OTP emails), `auth-reset`, `ai`, `adhya-agent`, `speech`, `live-start`, `live-report` | Counts in Postgres (`service_rate_limits`), so the limit still holds | Refused: 503 with `Retry-After: 60` |
| open | `guide-note`, `study-media`, `study-video`, `reels-like`, `reels-track`, `reels-comment` | Request allowed (logged at warn level) | Request allowed |

The AI lock works the same way as a strict limiter:

1. It is taken in Redis (`SET NX PX 300000`) and released only by its own token.
2. If Redis is down, it is taken in `ai_active_requests` instead.
3. If Postgres is down too, the AI call is refused with 503.

When a strict limiter falls back to Postgres, its window starts again from zero. The limit still applies.

**Timeouts.** Each Redis command times out after `REDIS_COMMAND_TIMEOUT_MS` (default 250 ms), and commands are never queued. During an outage each request learns at once that Redis is down. Only the very first connection after the process starts is waited for, for up to 1 s, so a new process does not split its counts between two stores.

**Configuration.**
- `REDIS_URL` turns Redis on.
- `LIMIT_STORE=postgres` turns it off again without a code change. This is the phase 5 rollback.

`tests/limits.test.ts` checks:
- One sign-in limit and one AI lock shared across two replicas.
- Redis cut: strict limits move to Postgres, open limits stay open, and the AI lock moves to Postgres.
- Redis restored: counting moves back to Redis.
- Redis and Postgres both cut: 503, and the process survives.
- The `LIMIT_STORE` switch.

## Query cache

`cached()` in `artifacts/api-server/src/lib/query-cache.ts` keeps database reads that are the same for every learner. Today that is the JobHunt public catalogue (namespace `jobhunt-catalogue`): the job listing, single notices and "is anything indexed". Entries live 5 minutes.

- **Freshness.** Every writer of notices, posts and readings calls `invalidateCache("jobhunt-catalogue")`: the superadmin JobHunt routes (any successful change), the source indexer and the AI notice reader. It bumps the generation, so every replica stops reading the old entries at once. If Redis is down while a write happens, learners may see the old catalogue for up to 5 minutes after it returns.
- **Failure.** It is best effort. A cache that is not connected is skipped without waiting, and a failed command reads the database. A warning is logged at most every 5 minutes.
- **Never cache** per-learner data or anything an authorisation check reads.
- **Memory.** Redis has 256 MB and never evicts, and the rate limits share it. Free-text searches are not cached (one entry per search), and results over 2 MB are not stored.
- **Off switch.** `QUERY_CACHE=off`. `LIMIT_STORE=postgres` also turns it off, because it turns Redis off.

## Install (production, one instance on the database host's private network)

```bash
sudo apt-get install -y redis-server            # Redis 7.2 or newer; 8.x from packages.redis.io is what the stack is tested with
PRIVATE_IP=10.0.0.5                              # this host's private address
sudo env REDIS_PRIVATE_ADDRESS=$PRIVATE_IP envsubst < deploy/redis/redis.conf | sudo tee /etc/redis/redis.conf >/dev/null

PASS=$(openssl rand -hex 32)
HASH=$(printf %s "$PASS" | sha256sum | cut -d' ' -f1)
sudo tee /etc/redis/users.acl >/dev/null <<EOF
user default off
user adhyayaan on #$HASH resetkeys ~rl:* ~ai-lock:* ~qc:* resetchannels -@all +eval +get +set +del +incr +decr +pttl +pexpire +exists +ping +info +quit +select +client|setinfo +client|setname
EOF
sudo chown redis:redis /etc/redis/users.acl && sudo chmod 600 /etc/redis/users.acl
sudo systemctl restart redis-server

# Allow only the application hosts on the private network.
sudo ufw allow from 10.0.0.0/24 to any port 6379 proto tcp
```

Existing installs: add `~qc:*` to the `adhyayaan` user in `/etc/redis/users.acl` and run `redis-cli ACL LOAD` as the admin. Until then the cache is refused (`NOPERM`) and every read goes to the database.

The `adhyayaan` user can reach only its own keys and the commands the limiters use. `tests/limits.test.ts` passes against exactly this ACL (`TEST_REDIS_APP_URL`).

Add the URL to `/etc/adhyayaan/app.env` on every application host, then restart the units:

```
REDIS_URL=redis://adhyayaan:<PASS>@redis.adhyayaan.internal:6379
```

## Checks

```bash
redis-cli -h redis.adhyayaan.internal --user adhyayaan --pass "$PASS" --no-auth-warning ping   # PONG
journalctl -u adhyayaan -u 'adhyayaan-svc@*' --since -1h | grep -E 'Redis unavailable|counting in Postgres|No rate limit store'   # nothing while Redis is up
```

## Rollback

Set `LIMIT_STORE=postgres` in `/etc/adhyayaan/app.env` (or remove `REDIS_URL`) and restart the units. The limits go back to being counted in Postgres.
