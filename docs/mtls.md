# Mutual TLS and private networking (phase 6)

## The rule

Internal traffic that leaves a host is encrypted, and both ends are authenticated.

- **Between Adhyayaan processes** (gateway → service REST, WebSocket upgrades, all gRPC): mutual TLS 1.3. Certificates come from the internal CA. A service refuses to listen on a non-loopback `SERVICE_BIND` unless `INTERNAL_TLS=on`. The Ed25519 service assertions (`src/lib/service-identity.ts`) still say who is calling and what it may call. mTLS protects and authenticates the channel.
- **Kafka, Postgres and Redis across hosts:** TLS 1.3 with the internal CA verifying the server. The client is authenticated by its own credentials over that channel:
  - Kafka: a SCRAM-SHA-512 user per service, with ACLs.
  - Postgres: a login per service (phase 3).
  - Redis: an ACL user.

  They do not use client certificates. librdkafka, libpq through `pg`, and ioredis load a client certificate once, at connect. Short-lived certificates would then force restarts, while the per-service credentials already identify the client.
- **On one host**, everything listens on loopback (127.0.0.1). TLS is allowed there but not required.

Tests:
- `tests/mtls.test.ts`: the split API over mTLS. It checks what a listener refuses (plain HTTP, no certificate, another CA's certificate, TLS 1.2) and that a certificate is replaced without a restart.
- `tests/kafka-tls.test.ts`: a broker on SASL_SSL with an internal-CA certificate, against the services' own client.
- `tests/stores-tls.test.ts`: Postgres `verify-full` and Redis `rediss://` against the internal CA.

## The internal CA

`deploy/pki/internal-ca.sh` uses ECDSA P-256 keys:
- The CA certificate is valid for 5 years.
- Leaf certificates are valid for 30 days and are renewed when 10 days are left.
- Files are replaced atomically.

The CA key stays on one host, the CA host, in `/etc/adhyayaan/pki` (mode 0700).

```bash
sudo deploy/pki/internal-ca.sh init --pki /etc/adhyayaan/pki
```

### Certificates for one host (today's production)

The DNS names match `SERVICE_DOMAIN=adhyayaan.internal`.

The gateway's certificate is its client certificate towards the services. Identity's gRPC server, which runs in the gateway process, presents it as well, so it also carries `identity.adhyayaan.internal`:

```bash
sudo deploy/pki/internal-ca.sh issue --pki /etc/adhyayaan/pki --out /etc/adhyayaan/tls --name gateway \
  --dns gateway.adhyayaan.internal,identity.adhyayaan.internal --ip 127.0.0.1
for name in profile courses reels learning projects communication ai jobhunt jobhunt-worker; do
  sudo deploy/pki/internal-ca.sh issue --pki /etc/adhyayaan/pki --out /etc/adhyayaan/tls \
    --name $name --dns $name.adhyayaan.internal --ip 127.0.0.1
done
sudo deploy/systemd/install-users.sh      # each key to its process's user
```

### Certificates for another host

Issue the certificates into `/etc/adhyayaan/pki/hosts/<host>/`, give their private addresses, then copy them over:

```bash
H=app2.adhyayaan.internal
sudo deploy/pki/internal-ca.sh issue --pki /etc/adhyayaan/pki --out /etc/adhyayaan/pki/hosts/$H \
  --name learning --dns learning.adhyayaan.internal --ip 10.0.0.12
echo "/etc/apps/Adhyayaan-Internship-Hub/deploy/systemd/install-users.sh" | sudo tee /etc/adhyayaan/pki/hosts/$H.after
sudo rsync -rt --chmod=D750,F600 /etc/adhyayaan/pki/hosts/$H/ root@$H:/etc/adhyayaan/tls/ && ssh root@$H "$(cat /etc/adhyayaan/pki/hosts/$H.after)"
```

### Renewal

```bash
sudo install -m 644 deploy/systemd/adhyayaan-pki-renew.service deploy/systemd/adhyayaan-pki-renew.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now adhyayaan-pki-renew.timer
sudo deploy/pki/internal-ca.sh status --out /etc/adhyayaan/tls        # expiry of each certificate
```

`deploy/pki/renew-all.sh` runs daily. It renews this host's certificates, and each other host's set under `pki/hosts/`. For other hosts it copies a renewed set over SSH and runs that host's after-hook.

Adhyayaan processes load replaced files within `INTERNAL_TLS_CHECK_SECONDS` (default 60), without a restart. The other servers need their after-hooks to reload:

| Server | After-hook |
| --- | --- |
| Postgres | `systemctl reload postgresql` |
| Redis | `redis-cli ... CONFIG SET tls-cert-file /etc/redis/tls/redis.crt` |
| Kafka (one node at a time) | `systemctl restart kafka`. Services keep their events in the outbox meanwhile. |

**Renewing the CA**, every 5 years:
1. Create the new CA and concatenate both CA certificates into every `ca.crt`, so both are trusted.
2. Reissue every leaf certificate from the new CA.
3. After 30 days, remove the old CA from `ca.crt`.

## Application settings

In `/etc/adhyayaan/app.env` on every application host:

```
INTERNAL_TLS=on
INTERNAL_TLS_DIR=/etc/adhyayaan/tls
SERVICE_DOMAIN=adhyayaan.internal
# One host: 127.0.0.1. Across hosts: this host's private address (refused without INTERNAL_TLS=on).
SERVICE_BIND=127.0.0.1
# Trust the internal CA for outbound TLS that has no explicit CA setting (Tempo's OTLP endpoint).
NODE_EXTRA_CA_CERTS=/etc/adhyayaan/tls/ca.crt
```

## Internal DNS (service discovery)

A service is reached at `<service>.adhyayaan.internal`, with ports from the registry (HTTP 3101–3108, gRPC 4100–4108).

- **One host.** Add to `/etc/hosts`:
  ```
  127.0.0.1 identity.adhyayaan.internal profile.adhyayaan.internal courses.adhyayaan.internal reels.adhyayaan.internal learning.adhyayaan.internal projects.adhyayaan.internal communication.adhyayaan.internal ai.adhyayaan.internal jobhunt.adhyayaan.internal
  ```
- **Several hosts.** Create a private DNS zone `adhyayaan.internal` at the cloud provider, visible only inside the private network. Give each service an A record with its host's private address, and add `kafka`, `db` and `redis` records. With no provider zone, copy the same lines to every host's `/etc/hosts`, pointing at the private addresses.

## Kafka across hosts

1. Issue the broker certificate with `--bundle`:
   ```bash
   sudo deploy/pki/internal-ca.sh issue --pki /etc/adhyayaan/pki --out /etc/kafka/tls --name kafka \
     --dns kafka.adhyayaan.internal --ip <private address> --bundle --owner kafka:kafka
   ```
2. In `/etc/adhyayaan/kafka.env`, set:
   ```
   KAFKA_CLIENT_PROTOCOL=SASL_SSL
   KAFKA_INTERNAL_PROTOCOL=SASL_SSL
   KAFKA_CONTROLLER_PROTOCOL=SASL_SSL
   KAFKA_TLS_KEYSTORE=/etc/kafka/tls/kafka.pem
   KAFKA_TLS_TRUSTSTORE=/etc/kafka/tls/ca.crt
   ```
3. Render, then restart the broker.
4. In each application host's `app.env`, set:
   ```
   KAFKA_TLS=on
   KAFKA_TLS_CA=/etc/adhyayaan/tls/ca.crt
   KAFKA_PASSWORDS_DIR=/etc/adhyayaan/kafka-users
   ```

## Postgres across hosts

1. Issue the server certificate, then point Postgres at it in `postgresql.conf`:
   ```bash
   sudo deploy/pki/internal-ca.sh issue --pki /etc/adhyayaan/pki --out /etc/postgresql/tls --name db \
     --dns db.adhyayaan.internal --ip <private address> --owner postgres:postgres
   ```
   ```
   ssl = on
   ssl_cert_file = '/etc/postgresql/tls/db.crt'
   ssl_key_file = '/etc/postgresql/tls/db.key'
   ssl_min_protocol_version = 'TLSv1.3'
   ```
2. In `pg_hba.conf`, accept remote logins only over TLS: `hostssl ... scram-sha-256`, and no `host` lines for the private network.
3. Write the logins with TLS settings:
   ```bash
   deploy/postgres/create-logins.sh ... --host db.adhyayaan.internal \
     --sslmode verify-full --sslrootcert /etc/adhyayaan/tls/ca.crt
   ```

## Redis across hosts

1. Issue `redis.crt`/`redis.key` the same way, with `--owner redis:redis`.
2. Add to `/etc/redis/redis.conf`:
   ```
   port 0
   tls-port 6379
   tls-cert-file /etc/redis/tls/redis.crt
   tls-key-file /etc/redis/tls/redis.key
   tls-ca-cert-file /etc/redis/tls/ca.crt
   tls-auth-clients no
   tls-protocols "TLSv1.3"
   ```
3. On the application hosts, set:
   ```
   REDIS_URL=rediss://adhyayaan:<PASS>@redis.adhyayaan.internal:6379
   REDIS_TLS_CA=/etc/adhyayaan/tls/ca.crt
   ```

## Tempo across hosts

Give Tempo's OTLP receiver a certificate. In `tempo.yaml`, under `distributor.receivers.otlp.protocols.http`, add `tls: { cert_file, key_file }`. Point `OTEL_EXPORTER_OTLP_ENDPOINT` at `https://tempo.adhyayaan.internal:4318`. `NODE_EXTRA_CA_CERTS` makes Node trust it.

## Private network and firewall

Only Nginx (80/443) and SSH face the internet. Everything else is reachable from the private network only. With `ufw`, where 10.0.0.0/24 is the private network:

```bash
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw allow from 10.0.0.0/24 to any port 3101:3108 proto tcp     # services, REST (mTLS)
sudo ufw allow from 10.0.0.0/24 to any port 4100:4108 proto tcp     # gRPC (mTLS)
sudo ufw allow from 10.0.0.0/24 to any port 9092,9094,9093 proto tcp   # Kafka (on its host)
sudo ufw allow from 10.0.0.0/24 to any port 5432 proto tcp          # Postgres (on its host)
sudo ufw allow from 10.0.0.0/24 to any port 6379 proto tcp          # Redis (on its host)
sudo ufw allow from 10.0.0.0/24 to any port 4318 proto tcp          # Tempo OTLP (on its host)
sudo ufw enable
```

On one host none of these ports needs to be open: every listener is on 127.0.0.1.

## Dedicated Linux users

`deploy/systemd/install-users.sh` creates `adhyayaan-<instance>` for each service instance. It makes each one the only reader of its own secrets:
- signing key
- database login
- mTLS key
- Kafka password

It also makes each one the only writer of its own store. The group `adhyayaan` can read `app.env` and the public material.

`scripts/services-mode.sh on` runs the script itself. `install-users.sh --check` reports any drift. `adhyayaan-svc@.service` runs each instance as its user, with `ProtectSystem=full`, `PrivateTmp` and `UMask=0027`.
