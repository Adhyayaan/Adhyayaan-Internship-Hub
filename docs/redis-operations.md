# Redis: rate limits and the AI lock (phase 5)

## What Redis holds

Redis is used only to coordinate the processes. It holds two kinds of keys:

- **Rate-limit counters:** `rl:<limiter>:<key>`.
- **The one-AI-request-at-a-time lock:** `ai-lock:<learner>`.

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

## Install (production, one instance on the database host's private network)

```bash
sudo apt-get install -y redis-server            # Redis 7.2 or newer; 8.x from packages.redis.io is what the stack is tested with
PRIVATE_IP=10.0.0.5                              # this host's private address
sudo env REDIS_PRIVATE_ADDRESS=$PRIVATE_IP envsubst < deploy/redis/redis.conf | sudo tee /etc/redis/redis.conf >/dev/null

PASS=$(openssl rand -hex 32)
HASH=$(printf %s "$PASS" | sha256sum | cut -d' ' -f1)
sudo tee /etc/redis/users.acl >/dev/null <<EOF
user default off
user adhyayaan on #$HASH resetkeys ~rl:* ~ai-lock:* resetchannels -@all +eval +get +set +del +incr +decr +pttl +pexpire +exists +ping +info +quit +select +client|setinfo +client|setname
EOF
sudo chown redis:redis /etc/redis/users.acl && sudo chmod 600 /etc/redis/users.acl
sudo systemctl restart redis-server

# Allow only the application hosts on the private network.
sudo ufw allow from 10.0.0.0/24 to any port 6379 proto tcp
```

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
