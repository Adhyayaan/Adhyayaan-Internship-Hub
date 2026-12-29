# Kafka, tracing, metrics and Grafana operations

## Kafka layout

Kafka runs as one KRaft node, a combined broker and controller, with persistent storage. The controller quorum is dynamic (KIP-853), so it grows to three brokers without reformatting. `deploy/kafka/server.properties` is the one template for local and production. `deploy/kafka/render.sh` fills it in from an env file.

| Thing | Where it comes from |
| --- | --- |
| Topics | `<service>.events.v1`, plus a retry and a dead-letter topic per consumer group (`tools/kafka-manifest.mts`, from `src/services/messaging.ts`) |
| Retention | 7 days for event topics, 90 days for dead letters (see "Account erasure" in `migration-progress.md`) |
| Users | `svc-<service>` (SCRAM-SHA-512), plus `admin` (the only super user) |
| ACLs | Each user may write its own topic and read the topics and groups its subscriptions name; nothing else (`allow.everyone.if.no.acl.found=false`) |
| Listeners | `CLIENT` (services, 9092), `INTERNAL` (broker to broker and admin tools, 9094), `CONTROLLER` (9093) |

`provision.mjs` creates and maintains topics, users and ACLs. It is safe to run again, and must be run again whenever consumer groups change.

## Install (production, node 1)

Java 21 and Kafka 4.1.1:

```bash
sudo apt-get install -y openjdk-21-jre-headless
curl -fsSLO https://downloads.apache.org/kafka/4.1.1/kafka_2.13-4.1.1.tgz
curl -fsSL https://downloads.apache.org/kafka/4.1.1/kafka_2.13-4.1.1.tgz.sha512 | sha512sum -c -   # must print OK
sudo tar -xzf kafka_2.13-4.1.1.tgz -C /opt && sudo ln -sfn /opt/kafka_2.13-4.1.1 /opt/kafka
sudo useradd --system --no-create-home --shell /usr/sbin/nologin kafka
sudo install -d -o kafka -g kafka -m 0750 /var/lib/kafka/data /var/log/kafka /etc/kafka
```

Write `/etc/adhyayaan/kafka.env` (root:kafka, mode 0640), using `deploy/local/kafka.env` as the model. Replace these values:

| Setting | Value |
| --- | --- |
| `KAFKA_CLIENT_BIND` | `127.0.0.1:9092` on one host; the private address across hosts |
| `KAFKA_CLIENT_ADVERTISED` | `kafka.adhyayaan.internal:9092` |
| `KAFKA_INTERNAL_BIND` / `_ADVERTISED` | port 9094 |
| `KAFKA_CONTROLLER_BIND` / `_ADVERTISED` | port 9093 |
| `KAFKA_CONTROLLER_BOOTSTRAP` | `kafka.adhyayaan.internal:9093` |
| `KAFKA_ADMIN_PASSWORD` | `$(openssl rand -hex 32)` |
| `KAFKA_LOG_DIRS` | `/var/lib/kafka/data` |
| `*_PROTOCOL` | `SASL_PLAINTEXT` on one host; `SASL_SSL` across hosts (see [mtls.md](mtls.md)) |

Then render the config, format the node once, and start it:

```bash
sudo bash -c 'deploy/kafka/render.sh /etc/adhyayaan/kafka.env > /etc/kafka/server.properties' && sudo chown root:kafka /etc/kafka/server.properties && sudo chmod 0640 /etc/kafka/server.properties
sudo -u kafka env KAFKA_ADMIN_PASSWORD="$(sudo grep ^KAFKA_ADMIN_PASSWORD= /etc/adhyayaan/kafka.env | cut -d= -f2-)" \
  deploy/kafka/format.sh /opt/kafka/bin /etc/kafka/server.properties "$(/opt/kafka/bin/kafka-storage.sh random-uuid)" standalone
sudo install -m 644 deploy/systemd/kafka.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now kafka
```

Write the admin client config, `/etc/kafka/admin.properties` (root only, 0600). It holds the same three lines as `deploy/local/kafka-admin.properties`, with the production password and `security.protocol=SASL_SSL` across hosts. Then provision:

```bash
sudo node deploy/kafka/provision.mjs --bin /opt/kafka/bin --bootstrap kafka.adhyayaan.internal:9094 \
  --command-config /etc/kafka/admin.properties --secrets-dir /etc/adhyayaan/kafka-users --replication-factor 1 --min-insync 1
```

On each application host:
1. Copy `/etc/adhyayaan/kafka-users/svc-*.password` to the same directory.
2. Run `deploy/systemd/install-users.sh`, which gives each password file to its service's user.
3. Set these in `app.env`:
   ```
   KAFKA_BROKERS=kafka.adhyayaan.internal:9092
   KAFKA_PASSWORDS_DIR=/etc/adhyayaan/kafka-users
   ```
   Across hosts, add `KAFKA_TLS=on` and `KAFKA_TLS_CA`.

## Growing to three brokers

1. On nodes 2 and 3:
   - Install Kafka the same way, with `KAFKA_NODE_ID=2` (or 3) and the node's own addresses.
   - Format with `join` instead of `standalone`:
     ```bash
     deploy/kafka/format.sh /opt/kafka/bin /etc/kafka/server.properties <the cluster id of node 1> join
     ```
   - Start the node.
2. Add each new node to the controller quorum. Run this on that node:
   ```bash
   /opt/kafka/bin/kafka-metadata-quorum.sh --command-config /etc/kafka/server.properties --bootstrap-controller kafka.adhyayaan.internal:9093 add-controller
   /opt/kafka/bin/kafka-metadata-quorum.sh --bootstrap-controller kafka.adhyayaan.internal:9093 --command-config /etc/kafka/admin.properties describe --status   # 3 voters
   ```
3. Spread every partition over the three brokers and wait for it to finish:
   ```bash
   node deploy/kafka/provision.mjs --bin /opt/kafka/bin --bootstrap kafka.adhyayaan.internal:9094 --command-config /etc/kafka/admin.properties --reassignment-plan 1,2,3 > /tmp/reassign.json
   /opt/kafka/bin/kafka-reassign-partitions.sh --bootstrap-server kafka.adhyayaan.internal:9094 --command-config /etc/kafka/admin.properties --reassignment-json-file /tmp/reassign.json --execute
   /opt/kafka/bin/kafka-reassign-partitions.sh --bootstrap-server kafka.adhyayaan.internal:9094 --command-config /etc/kafka/admin.properties --reassignment-json-file /tmp/reassign.json --verify   # until all complete
   ```
4. Raise the durability settings:
   - Run `provision.mjs` again with `--replication-factor 3 --min-insync 2`.
   - Set `KAFKA_REPLICATION_FACTOR=3` and `KAFKA_MIN_INSYNC_REPLICAS=2` in every node's `kafka.env`.
   - Render again, and restart the nodes one at a time.
5. Point `KAFKA_BROKERS` at all three (`kafka1...:9092,kafka2...:9092,kafka3...:9092`), then restart the application units.

## When Kafka is down

Writes still commit. Their events wait in each producer's `event_outbox`, and the relays publish them when the broker is back. `tests/kafka-events.test.ts` covers this ("Kafka paused"). No service needs Kafka to answer a request.

Sensitive authorisation never depends on events. Identity is asked over gRPC, and fails closed.

## Delivery tools

Run these on a host of the consumer's service, with that service's `DATABASE_URL` and the admin Kafka user (`KAFKA_USERNAME=admin`, `KAFKA_PASSWORD_FILE`):

```bash
tsx tools/kafka-events.mts status                                  # outbox backlog per producer, parked keys
tsx tools/kafka-events.mts dlq list    --group profile             # dead letters, and whether applied since
tsx tools/kafka-events.mts dlq replay  --group profile [--key K] [--event ID]
tsx tools/kafka-events.mts release     --group profile --key K     # unblock a key without replaying
```

Fix the cause before you replay. Replayed events go through the retry topic in their original order. The consumer's deduplication applies them only once, and its erasure tombstones drop events about erased people.

## Tracing (Tempo) and Grafana

Grafana Tempo 2.9 runs as a single binary with local storage:

```bash
curl -fsSLO https://github.com/grafana/tempo/releases/download/v2.9.0/tempo_2.9.0_linux_amd64.tar.gz
sudo tar -xzf tempo_2.9.0_linux_amd64.tar.gz -C /usr/local/bin tempo
sudo useradd --system --no-create-home --shell /usr/sbin/nologin tempo
sudo install -d -o tempo -g tempo -m 0750 /var/lib/tempo /etc/tempo
sudo install -m 0644 deploy/tempo/tempo.yaml /etc/tempo/tempo.yaml
printf 'TEMPO_OTLP_BIND=127.0.0.1\nTEMPO_HTTP_BIND=127.0.0.1\nTEMPO_DATA=/var/lib/tempo\nTEMPO_RETENTION=336h\n' | sudo tee /etc/tempo/tempo.env
sudo install -m 644 deploy/systemd/tempo.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now tempo
```

Across hosts, bind OTLP to the private address and give it TLS (see [mtls.md](mtls.md)).

On the application hosts, set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`, or `https://tempo.adhyayaan.internal:4318` across hosts. The units start Node with the tracing preload.

For Grafana, install the `grafana` package from Grafana's apt repository. Then copy `deploy/grafana/provisioning/datasources/*` to `/etc/grafana/provisioning/datasources/`. In `/etc/grafana/grafana.ini`, under `[server]`, set `http_addr = 127.0.0.1` and `http_port = 3300`: port 3000 is the gateway's. Restart `grafana-server`, and reach it over an SSH tunnel (`ssh -L 3300:127.0.0.1:3300 <host>`).

## Infrastructure metrics (Prometheus)

The "Adhyayaan infrastructure" dashboard (`deploy/grafana/dashboards/adhyayaan-infrastructure.json`) shows Postgres, Redis, Kafka and Tempo from a Prometheus on the same host. Install or update everything with:

```bash
sudo bash deploy/monitoring/install.sh
```

| Piece | Listens on | Reads |
| --- | --- | --- |
| Prometheus (Ubuntu package, 30 days of data) | 127.0.0.1:9090 | the four targets below, every 30 seconds (`deploy/monitoring/prometheus.yml`) |
| `prometheus-postgres-exporter` | 127.0.0.1:9187 | Postgres as the `prometheus` role (`pg_monitor`, peer authentication); every database's statistics |
| `prometheus-redis-exporter` | 127.0.0.1:9121 | Redis as the `metrics_exporter` ACL user: server stats only, no keys. Its password is in `/etc/default/prometheus-redis-exporter` |
| `kafka-exporter` (v1.12.0, checksum pinned in the script) | 127.0.0.1:9308 | the broker's loopback listener: topic offsets, consumer group lag and members |
| Tempo | 127.0.0.1:3200 | its own `/metrics` |

The script also adds the Grafana data source (`deploy/monitoring/grafana-prometheus.yaml`) and copies the dashboard. The first run restarts Redis once, to load the new user. While Redis is down, strict limits count in Postgres. Later runs restart only the exporters, Prometheus and Grafana.

The dashboard opens with an overview: one "of 5 up" health figure, each component's state and the host panels. Then it shows application health (from Tempo traces), Postgres, Redis, Kafka and observability. Host CPU, RAM, swap, disk, load and network need `node_exporter`, which is not installed. Those panels show "Needs node_exporter" until it is added with a scrape job. Per-statement slow-query statistics need `pg_stat_statements`, and blocked queries need a wait-event query. Until then, slow queries come from the app's traces.

What to watch:

- **Total consumer lag** should stay near 0. A steady climb means a consumer is stuck or down; check **Consumer group members** for a group at 0.
- **New dead letters**: replay them with `tools/kafka-events.mts`.
- **Connections used** above 90%: new connections are refused. Each Node process keeps a pool of up to 10.
- **Longest open transaction**: the app ends queries after 30 seconds and idle transactions after 60, so a long one comes from another client or a tool.
