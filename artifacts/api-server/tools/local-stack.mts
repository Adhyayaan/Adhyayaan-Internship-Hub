/**
 * The whole platform on one machine, as separate processes on the new infrastructure (docs/local-development.md).
 * macOS (Intel and Apple Silicon), Linux and Windows: needs Node 24+, pnpm and Docker (Desktop or Engine) only.
 *
 *   pnpm local up [--tls] [--no-web] [--jobhunt] [--no-build]   infrastructure, setup, then every process
 *   pnpm local down [--volumes]                                stop every process and the containers (--volumes: and their data)
 *   pnpm local stop | start                                    the processes only (the containers keep running)
 *   pnpm local restart [process]                               one process (gateway, courses, ..., jobhunt-worker, web) or all
 *   pnpm local status                                          containers, processes and their health
 *   pnpm local logs [process] [--follow]                       process logs (.local/logs); containers: docker compose logs
 *   pnpm local psql <service>                                  psql in a service's database (identity, profile, ...)
 *   pnpm local setup                                           databases, migrations, Kafka topics and ACLs, keys (idempotent)
 *   pnpm local import <snapshot.dump> [--dev-password <pw>] [--replace]   a sanitized monolith snapshot into the service databases
 *   pnpm local backfill                                        refill the projections (directories) over gRPC
 *   pnpm local migrations [status|plan|check]                  the version-controlled migrations of the local databases
 *   pnpm local env                                             settings for running the integration tests against this stack
 *
 * Remote infrastructure instead of Docker: .local/remote.env (deploy/local/remote.env.example) points the stack at
 * existing Postgres, Kafka, Redis and OpenTelemetry servers. Only the nine <REMOTE_DB_PREFIX>_<service> databases are
 * used; nothing is created on the server, and the integration-test commands refuse to run.
 *
 * Never reads the repository's .env (it can point at a real database). Optional keys (AI providers, Google sign-in)
 * come from .local/local.env, copied from deploy/local/local.env.example. External side effects are off: email is
 * written to .local/mail, Google Calendar is refused, JobHunt's crawler of government sites stays off unless --jobhunt.
 */
import { execFileSync, spawn, spawnSync, type SpawnOptions } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import path from "node:path";
import pg from "pg";
import { createKeysDir, topology } from "../run-services.mjs";
import { run as runMigrations, SERVICES, type Service } from "./migrate.mts";

const repo = path.join(import.meta.dirname, "../../..");
const apiDir = path.join(repo, "artifacts/api-server");
const state = path.join(repo, ".local");
const dirs = { logs: path.join(state, "logs"), run: path.join(state, "run"), keys: path.join(state, "keys"), tls: path.join(state, "tls"),
  ca: path.join(state, "ca"), storage: path.join(state, "storage"), mail: path.join(state, "mail") };
const compose = ["compose", "-f", path.join(repo, "deploy/local/compose.yaml")];
const isWindows = process.platform === "win32";
const pnpmCmd = isWindows ? "pnpm.cmd" : "pnpm";

export { adminUrl, databaseOf, LOCAL } from "./local-config.mts";
import { adminUrl, databaseOf, LOCAL, pgUrl } from "./local-config.mts";
export const appUrl = (service: Service, prefix = "adhyayaan") => pgUrl(`adhyayaan_${service}_app`, `local-adhyayaan_${service}_app-password`, databaseOf(service, prefix));
export const migrateUrl = (service: Service, prefix = "adhyayaan") => pgUrl(`adhyayaan_${service}_migrate`, `local-adhyayaan_${service}_migrate-password`, databaseOf(service, prefix));
export const TEST_DATABASE = "adhyayaan_test";

/** .local/remote.env: existing servers instead of Docker. One Postgres login that owns the nine service databases. */
type Remote = { pgUrl: URL; prefix: string; kafka?: string; kafkaPasswordsDir?: string; kafkaNamespace?: string; kafkaUserFormat?: string;
  redis?: string; redisPasswordsDir?: string; redisUserFormat?: string; otlp?: string; s3?: Record<string, string> };
let remoteCache: Remote | null | undefined;
export function remote(): Remote | null {
  if (remoteCache !== undefined) return remoteCache;
  const file = path.join(state, "remote.env");
  if (!existsSync(file)) return (remoteCache = null);
  const values: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^(REMOTE_[A-Z0-9_]+)=(.*)$/);
    if (match) values[match[1]!] = match[2]!.trim().replace(/^["']|["']$/g, "");
  }
  if (!values.REMOTE_PG_URL) throw new Error(`${file}: REMOTE_PG_URL is required.`);
  const pgUrl = new URL(values.REMOTE_PG_URL);
  const prefix = values.REMOTE_DB_PREFIX ?? "";
  // Only the nine service databases: never a database the prefix does not name (such as an existing monolith's).
  if (!/^adhyayaan_[a-z0-9]+$/.test(prefix)) throw new Error(`${file}: REMOTE_DB_PREFIX must look like adhyayaan_<name> (e.g. adhyayaan_prod).`);
  return (remoteCache = {
    pgUrl, prefix, kafka: values.REMOTE_KAFKA_BROKERS || undefined, kafkaPasswordsDir: values.REMOTE_KAFKA_PASSWORDS_DIR || undefined,
    kafkaNamespace: values.REMOTE_KAFKA_NAMESPACE || undefined, kafkaUserFormat: values.REMOTE_KAFKA_USER_FORMAT || undefined,
    redisPasswordsDir: values.REMOTE_REDIS_PASSWORDS_DIR || undefined, redisUserFormat: values.REMOTE_REDIS_USER_FORMAT || undefined,
    redis: values.REMOTE_REDIS_URL || undefined, otlp: values.REMOTE_OTLP_ENDPOINT || undefined,
    // Lesson videos, captions and study-book images: S3 (plus signed CloudFront links when REMOTE_CDN_URL and the key pair are set)
    // only when a bucket is named. The keys lose their REMOTE_ prefix.
    s3: values.REMOTE_S3_BUCKET
      ? Object.fromEntries(Object.entries(values).filter(([k, v]) => v && /^REMOTE_(S3_(BUCKET|REGION|ENDPOINT|FORCE_PATH_STYLE)|AWS_(ACCESS_KEY_ID|SECRET_ACCESS_KEY)|CDN_URL|CLOUDFRONT_(KEY_PAIR_ID|PRIVATE_KEY))$/.test(k)).map(([k, v]) => [k.slice(7), v]))
      : undefined,
  });
}
/** A service's database: the remote login on <prefix>_<service>, or the local runtime / migration login. */
function serviceUrl(service: Service, kind: "app" | "migrate"): string {
  const r = remote();
  if (!r) return kind === "app" ? appUrl(service) : migrateUrl(service);
  const url = new URL(r.pgUrl);
  url.pathname = `/${databaseOf(service, r.prefix)}`;
  return url.toString();
}
function refuseRemote(what: string) {
  if (remote()) throw new Error(`${what} is not available with .local/remote.env (it would write to the shared server). Remove that file to use Docker.`);
}

/** Courses first (every other process copies the catalogue from it), the gateway last. */
const API_PROCESSES = ["courses", "profile", "reels", "learning", "projects", "communication", "ai", "jobhunt", "jobhunt-worker", "gateway"] as const;
const ALL_PROCESSES = [...API_PROCESSES, "web"] as const;
type ProcessName = typeof ALL_PROCESSES[number];

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;
const say = (line: string) => console.log(line);

function sh(cmd: string, args: string[], opts: SpawnOptions & { quiet?: boolean } = {}) {
  const result = spawnSync(cmd, args, { stdio: opts.quiet ? "pipe" : "inherit", shell: isWindows && cmd.endsWith(".cmd"), ...opts });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(" ")} exited with ${result.status}${opts.quiet ? `: ${result.stderr?.toString().trim()}` : ""}`);
  return result.stdout?.toString() ?? "";
}

function prerequisites() {
  const [major] = process.versions.node.split(".").map(Number);
  if (major! < 24) throw new Error(`Node 24 or newer is required (this is ${process.versions.node}); with nvm: nvm install 24.`);
  if (remote()) return;
  try { sh("docker", [...compose, "version"], { quiet: true }); } catch { throw new Error("Docker with the compose plugin is required and must be running (Docker Desktop on macOS and Windows)."); }
}

// ---- Settings for the processes ----

function optionalSettings(): Record<string, string> {
  const file = path.join(state, "local.env");
  if (!existsSync(file)) return {};
  const allowed = /^(AI_INTEGRATIONS_OPENAI_BASE_URL|AI_INTEGRATIONS_OPENAI_API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|SARVAM_API_KEY|GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|LOCAL_EMAIL|RESEND_API_KEY|MAIL_FROM|[A-Z_]*_MODEL|LOG_LEVEL|JOBHUNT_READER_ENABLED|LIVE_DAILY_MINUTES)$/;
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    // Anything that could point the stack at real infrastructure or real people is not taken from the file.
    if (!allowed.test(match[1]!)) { console.warn(`.local/local.env: ignoring ${match[1]} (not a local setting)`); continue; }
    out[match[1]!] = match[2]!.trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

/** Kafka, Redis and tracing: Docker's, or what .local/remote.env names (one left out there is off). */
function infraEnvironment(): Record<string, string> {
  const r = remote();
  if (!r) return { KAFKA_BROKERS: LOCAL.kafka, REDIS_URL: LOCAL.redisApp, OTEL_EXPORTER_OTLP_ENDPOINT: LOCAL.otlp };
  return {
    ...(r.kafka ? { KAFKA_BROKERS: r.kafka } : {}),
    ...(r.kafkaPasswordsDir ? { KAFKA_PASSWORDS_DIR: r.kafkaPasswordsDir } : {}),
    ...(r.kafkaNamespace ? { KAFKA_NAMESPACE: r.kafkaNamespace } : {}),
    ...(r.kafkaUserFormat ? { KAFKA_USER_FORMAT: r.kafkaUserFormat } : {}),
    ...(r.redisPasswordsDir ? { REDIS_PASSWORDS_DIR: r.redisPasswordsDir } : {}),
    ...(r.redisUserFormat ? { REDIS_USER_FORMAT: r.redisUserFormat } : {}),
    ...(r.redis ? { REDIS_URL: r.redis } : {}),
    ...(r.otlp ? { OTEL_EXPORTER_OTLP_ENDPOINT: r.otlp } : {}),
    ...r.s3,
  };
}

/** The environment every process gets: the operating system's basics plus local settings, nothing else from the shell. */
function processEnvironment(opts: { tls: boolean; jobhunt: boolean }): Record<string, string> {
  const keep = /^(PATH|Path|PATHEXT|HOME|USERPROFILE|USER|USERNAME|LOGNAME|SHELL|TMPDIR|TEMP|TMP|SystemRoot|SYSTEMROOT|windir|ComSpec|APPDATA|LOCALAPPDATA|ProgramData|ProgramFiles|LANG|LC_ALL|TERM|PNPM_HOME|NVM_DIR|COREPACK_HOME|XDG_[A-Z_]+)$/;
  const base = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => keep.test(k) && v !== undefined)) as Record<string, string>;
  const settings = optionalSettings();
  // Real email only with LOCAL_EMAIL=resend plus RESEND_API_KEY and MAIL_FROM in .local/local.env.
  const realEmail = settings.LOCAL_EMAIL === "resend" && Boolean(settings.RESEND_API_KEY && settings.MAIL_FROM);
  if (settings.LOCAL_EMAIL === "resend" && !realEmail) console.warn(".local/local.env: LOCAL_EMAIL=resend needs RESEND_API_KEY and MAIL_FROM; email stays local");
  return {
    ...base,
    ...settings,
    NODE_ENV: "development",
    ...Object.fromEntries(SERVICES.map((s) => [`DATABASE_URL_${s.toUpperCase()}`, serviceUrl(s, "app")])),
    PUBLIC_APP_ORIGIN: LOCAL.web,
    SESSION_SECRET: "local-development-session-secret-not-for-production",
    CHAT_KEY_SECRET: "local-development-chat-key-secret-not-for-production",
    STORAGE_PROVIDER: "local",
    LOCAL_STORAGE_ROOT: dirs.storage,
    ...infraEnvironment(),
    SERVICE_KEYS_DIR: dirs.keys,
    EXTERNAL_SIDE_EFFECTS: "off",
    LOCAL_MAIL_DIR: dirs.mail,
    ...(realEmail ? {} : { LOCAL_EMAIL: "", MAIL_FROM: "Adhyayaan (local) <noreply@localhost>" }),
    ...(opts.jobhunt ? {} : { JOBHUNT_SCHEDULER: "off" }),
    ...(opts.tls ? { INTERNAL_TLS: "on", INTERNAL_TLS_DIR: dirs.tls } : {}),
  };
}

// ---- Setup: databases, migrations, content, Kafka, keys, TLS ----

async function withPg<T>(url: string, use: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try { return await use(client); } finally { await client.end(); }
}

/**
 * Roles as in production (runtime group + app login, owner group + migration login), one database each.
 * prefix names the databases (the integration tests use their own, adhyayaan_it_<service>); the roles are shared.
 */
export async function createDatabases(prefix = "adhyayaan") {
  await withPg(adminUrl(), async (admin) => {
    for (const service of SERVICES) {
      const runtime = `adhyayaan_${service}`, owner = `${runtime}_owner`;
      for (const [role, login, group] of [[runtime, false, null], [owner, false, null], [`${runtime}_app`, true, runtime], [`${runtime}_migrate`, true, owner]] as const) {
        const exists = (await admin.query(`SELECT 1 FROM pg_roles WHERE rolname = $1`, [role])).rowCount;
        if (!exists) await admin.query(`CREATE ROLE ${ident(role)} ${login ? "LOGIN" : "NOLOGIN"}`);
        if (login) {
          await admin.query(`ALTER ROLE ${ident(role)} LOGIN PASSWORD '${`local-${role}-password`}'`);
          await admin.query(`GRANT ${ident(group!)} TO ${ident(role)}`);
        }
      }
      const database = databaseOf(service, prefix);
      if (!(await admin.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [database])).rowCount) {
        await admin.query(`CREATE DATABASE ${ident(database)} OWNER ${ident(owner)}`);
      }
      await admin.query(`REVOKE CONNECT, TEMPORARY ON DATABASE ${ident(database)} FROM PUBLIC`);
      await admin.query(`GRANT CONNECT ON DATABASE ${ident(database)} TO ${ident(runtime)}, ${ident(owner)}`);
      await withPg(adminUrl(database), async (db) => {
        await db.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
        await db.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${ident(owner)}`);
        await db.query(`GRANT USAGE ON SCHEMA public TO ${ident(runtime)}`);
        await db.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${ident(owner)} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${ident(runtime)}`);
        await db.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${ident(owner)} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${ident(runtime)}`);
      });
    }
    // The integration suites' database (TEST_DATABASE_URL from `pnpm local env`): the single shared schema.
    if (!(await admin.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [TEST_DATABASE])).rowCount) {
      await admin.query(`CREATE DATABASE ${ident(TEST_DATABASE)}`);
    }
  });
}

/** The same version-controlled migrations production applies; locally they are approved automatically. */
export async function migrateAll(log = say, prefix = "adhyayaan") {
  const singleLogin = Boolean(remote()) && prefix === "adhyayaan";
  const targets = SERVICES.map((service) => ({ service, url: singleLogin ? serviceUrl(service, "migrate") : migrateUrl(service, prefix) }));
  const lines: string[] = [];
  await runMigrations("plan", targets, { log: (line) => lines.push(line) });
  const hash = lines.find((line) => line.startsWith("Plan hash: "))?.slice("Plan hash: ".length);
  if (!hash) { log("Migrations: every service database is up to date."); return; }
  await runMigrations("apply", targets, { approve: hash, by: "pnpm local (development)", singleLogin, log });
}

/** Idempotent: adds missing documents and stores missing image bytes in .local/storage (never S3, even when remote.env names a bucket: setup never writes to it). */
function seedContent() {
  say("Course catalogue and study books (Courses database, .local/storage)...");
  const env = { ...processEnvironment({ tls: false, jobhunt: false }), DATABASE_URL: serviceUrl("courses", "app"), S3_BUCKET: "" };
  sh(pnpmCmd, ["--silent", "--filter", "@workspace/scripts", "run", "content:seed"], { cwd: repo, env, quiet: true });
}

function provisionKafka() {
  say("Kafka: topics, service users and ACLs...");
  sh(process.execPath, [path.join(repo, "deploy/kafka/provision.mjs"), "--local"], { cwd: repo, quiet: true });
  // The integration tests' own topics and groups (KAFKA_NAMESPACE=test), so they never share the stack's.
  sh(process.execPath, [path.join(repo, "deploy/kafka/provision.mjs"), "--local"], { cwd: repo, quiet: true, env: { ...process.env, KAFKA_NAMESPACE: "test" } });
}

function serviceKeys() {
  if (existsSync(path.join(dirs.keys, "jwks.json"))) return;
  mkdirSync(dirs.keys, { recursive: true });
  createKeysDir(dirs.keys);
  say(`Service signing keys: ${dirs.keys}`);
}

function internalTls() {
  if (existsSync(path.join(dirs.tls, "gateway.crt"))) return;
  const bash = isWindows ? "bash" : "/bin/bash";
  try { sh(bash, ["-c", "command -v openssl"], { quiet: true }); } catch {
    throw new Error("--tls needs bash and openssl (macOS and Linux have them; on Windows use Git Bash or WSL). Without --tls internal calls stay on 127.0.0.1.");
  }
  const ca = (...args: string[]) => sh(bash, [path.join(repo, "deploy/pki/internal-ca.sh"), ...args], { quiet: true });
  ca("init", "--pki", dirs.ca);
  for (const name of ["gateway", ...SERVICES.filter((s) => s !== "identity"), "jobhunt-worker"]) {
    ca("issue", "--pki", dirs.ca, "--out", dirs.tls, "--name", name, "--dns", "localhost", "--ip", "127.0.0.1");
  }
  say(`Internal TLS certificates: ${dirs.tls}`);
}

async function checkRedis() {
  const r = remote();
  if (r && !r.redis) return;
  const { Redis } = await import("ioredis");
  const client = new Redis(r?.redis ?? LOCAL.redisApp, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await client.connect();
    if ((await client.ping()) !== "PONG") throw new Error("Redis did not answer PING");
    if (r) return; // the remote server's ACLs are its own
    // The ACL keeps the app's user to its own keys and commands.
    const denied = await client.call("KEYS", "*").then(() => false, () => true);
    if (!denied) throw new Error("Redis ACL is not applied: the app user can run KEYS. Recreate the redis container.");
  } finally { client.disconnect(); }
}

export async function setup(opts: { tls?: boolean } = {}) {
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true });
  const r = remote();
  if (r) {
    say(`Remote infrastructure (.local/remote.env): Postgres ${r.pgUrl.hostname}, databases ${r.prefix}_<service>.`);
    // Topics, users and ACLs on a shared broker are provisioned there (deploy/kafka/provision.mjs), not from here.
    if (!r.kafka) say("Kafka: not set (REMOTE_KAFKA_BROKERS); events wait in each service's outbox.");
    if (!r.redis) say("Redis: not set (REMOTE_REDIS_URL); rate limits fall back to Postgres.");
  } else {
    say("Postgres: roles and the nine service databases...");
    await createDatabases();
  }
  await migrateAll();
  seedContent();
  if (!r) provisionKafka();
  await checkRedis();
  serviceKeys();
  if (opts.tls) internalTls();
}

// ---- Processes ----

type PidFile = { pid: number; port: number | null; startedAt: string; tls: boolean };
const pidFile = (name: ProcessName) => path.join(dirs.run, `${name}.json`);
const readPid = (name: ProcessName): PidFile | null => (existsSync(pidFile(name)) ? JSON.parse(readFileSync(pidFile(name), "utf8")) : null);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; } };

function tlsDirIfOn(): string | null {
  return readPid("gateway")?.tls && existsSync(path.join(dirs.tls, "ca.crt")) ? dirs.tls : null;
}

async function healthStatus(port: number, tlsDir: string | null, web = false): Promise<number> {
  if (!tlsDir) {
    const url = web ? `http://localhost:${port}/` : `http://127.0.0.1:${port}/api/healthz`;
    return fetch(url, { signal: AbortSignal.timeout(2_000) }).then((r) => r.status);
  }
  return new Promise((resolve, reject) => {
    const req = httpsRequest(`https://127.0.0.1:${port}/api/healthz`, {
      ca: readFileSync(path.join(tlsDir, "ca.crt")), cert: readFileSync(path.join(tlsDir, "gateway.crt")), key: readFileSync(path.join(tlsDir, "gateway.key")), timeout: 2_000,
    }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

async function waitHealthy(name: ProcessName, port: number, tlsDir: string | null, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const info = readPid(name);
    if (info && !alive(info.pid)) throw new Error(`${name} exited during start. See: pnpm local logs ${name}`);
    try { if ((await healthStatus(port, tlsDir, name === "web")) === 200) return; } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`${name} did not become healthy on port ${port} within ${timeoutMs / 1000}s. See: pnpm local logs ${name}`);
}

function launch(name: ProcessName, cmd: string, args: string[], env: Record<string, string | undefined>, port: number | null, tls: boolean, cwd = apiDir) {
  const current = readPid(name);
  if (current && alive(current.pid)) { say(`${name}: already running (pid ${current.pid})`); return; }
  const log = openSync(path.join(dirs.logs, `${name}.log`), "a");
  // Its own process group (POSIX) so `stop` ends it with everything it started.
  const child = spawn(cmd, args, { cwd, env, detached: true, stdio: ["ignore", log, log], windowsHide: true, shell: isWindows && cmd.endsWith(".cmd") });
  if (!child.pid) throw new Error(`Could not start ${name}`);
  child.unref();
  writeFileSync(pidFile(name), JSON.stringify({ pid: child.pid, port, startedAt: new Date().toISOString(), tls } satisfies PidFile));
}

async function startProcesses(opts: { tls: boolean; jobhunt: boolean; web: boolean; only?: ProcessName[] }) {
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true });
  const env = processEnvironment(opts);
  const topo = topology({ env, keysDir: dirs.keys, inheritEnv: false });
  const tlsDir = opts.tls ? dirs.tls : null;
  const wanted = (name: ProcessName) => !opts.only || opts.only.includes(name);
  const startApi = async (name: (typeof API_PROCESSES)[number]) => {
    const spec = topo.processSpec(name);
    launch(name, process.execPath, spec.args, spec.env, spec.port, opts.tls);
  };
  if (wanted("courses")) {
    await startApi("courses");
    await waitHealthy("courses", topo.ports.courses!, tlsDir);
  }
  const rest = API_PROCESSES.filter((name) => name !== "courses" && wanted(name));
  for (const name of rest) await startApi(name);
  await Promise.all(rest.filter((name) => name !== "jobhunt-worker").map((name) =>
    waitHealthy(name, name === "gateway" ? topo.gatewayPort : topo.ports[name]!, name === "gateway" ? null : tlsDir)));
  if (opts.web && wanted("web")) {
    launch("web", pnpmCmd, ["--filter", "@workspace/adhyayaan", "run", "dev"], { ...env, API_PORT: String(topo.gatewayPort), WEB_PORT: "5173", PORT: "5173", BASE_PATH: "/" }, 5173, false, repo);
    await waitHealthy("web", 5173, null, 120_000);
  }
}

async function stopProcess(name: ProcessName) {
  const info = readPid(name);
  if (!info) return;
  if (alive(info.pid)) {
    if (isWindows) spawnSync("taskkill", ["/PID", String(info.pid), "/T"], { stdio: "ignore" });
    else { try { process.kill(-info.pid, "SIGTERM"); } catch { /* already gone */ } }
    const deadline = Date.now() + 15_000;
    while (alive(info.pid) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 200));
    if (alive(info.pid)) {
      if (isWindows) spawnSync("taskkill", ["/PID", String(info.pid), "/T", "/F"], { stdio: "ignore" });
      else { try { process.kill(-info.pid, "SIGKILL"); } catch { /* already gone */ } }
    }
  }
  rmSync(pidFile(name), { force: true });
}

async function stopProcesses(only?: ProcessName[]) {
  const order = [...ALL_PROCESSES].reverse().filter((name) => !only || only.includes(name));
  // The gateway and web first (no new requests), then the services.
  for (const name of order) await stopProcess(name);
}

/** The read-only directories each service keeps, filled over gRPC as in production (tools/projection-backfill.mts). */
export async function backfillProjections(tls: boolean, log = say) {
  const env = processEnvironment({ tls, jobhunt: false });
  const topo = topology({ env, keysDir: dirs.keys, inheritEnv: false });
  for (const service of ["identity", "profile", "learning", "communication", "projects"] as const) {
    const spec = topo.processSpec(service === "identity" ? "gateway" : service);
    const out = sh(process.execPath, ["--import", "tsx", path.join(apiDir, "tools/projection-backfill.mts"), service],
      { cwd: path.join(repo, "scripts"), env: { ...spec.env, LOG_LEVEL: "warn" }, quiet: true });
    const line = out.trim().split("\n").filter((l) => l.startsWith("{")).pop();
    log(`Projections ${service}: ${line ?? "done"}`);
  }
}

function build() {
  say("Building the API bundle...");
  sh(process.execPath, ["build.mjs"], { cwd: apiDir, quiet: true });
}

async function status() {
  const r = remote();
  if (r) {
    say(`Remote infrastructure (.local/remote.env): Postgres ${r.pgUrl.host} (${r.prefix}_<service>), Kafka ${r.kafka ?? "off"}, Redis ${r.redis ? new URL(r.redis).host : "off"}, tracing ${r.otlp ?? "off"}, S3 ${r.s3?.S3_BUCKET ?? "off"}, CDN ${r.s3?.CDN_URL ?? "off"}\n`);
  } else {
    say(sh("docker", [...compose, "ps", "--format", "table {{.Service}}\t{{.Status}}\t{{.Ports}}"], { quiet: true }).trim());
    const collector = await fetch("http://127.0.0.1:13133/", { signal: AbortSignal.timeout(2_000) }).then((res) => (res.ok ? "healthy" : `HTTP ${res.status}`), () => "down");
    say(`otel-collector health: ${collector}\n`);
  }
  const tlsDir = tlsDirIfOn();
  for (const name of ALL_PROCESSES) {
    const info = readPid(name);
    if (!info) { say(`${name.padEnd(15)} stopped`); continue; }
    if (!alive(info.pid)) { say(`${name.padEnd(15)} EXITED (pid ${info.pid}); see pnpm local logs ${name}`); continue; }
    let health = "running";
    if (info.port) {
      const code = await healthStatus(info.port, name === "gateway" || name === "web" ? null : tlsDir, name === "web").catch(() => 0);
      health = code === 200 ? "healthy" : code ? `HTTP ${code}` : "not answering";
    }
    say(`${name.padEnd(15)} ${health.padEnd(14)} pid ${info.pid}${info.port ? `  port ${info.port}` : ""}`);
  }
}

async function logs(name: string | undefined, follow: boolean) {
  const files = name ? [path.join(dirs.logs, `${name}.log`)] : readdirSync(dirs.logs).filter((f) => f.endsWith(".log")).map((f) => path.join(dirs.logs, f));
  for (const file of files) {
    if (!existsSync(file)) throw new Error(`No log for ${name}. Processes: ${ALL_PROCESSES.join(", ")}`);
    const lines = readFileSync(file, "utf8").split("\n");
    say(`==> ${path.basename(file)} <==\n${lines.slice(-80).join("\n")}`);
  }
  if (!follow || files.length !== 1) return;
  let offset = statSync(files[0]!).size;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const size = statSync(files[0]!).size;
    if (size > offset) {
      const fd = openSync(files[0]!, "r");
      const buffer = Buffer.alloc(size - offset);
      (await import("node:fs")).readSync(fd, buffer, 0, buffer.length, offset);
      process.stdout.write(buffer);
      offset = size;
    }
  }
}

function urls() {
  say(`
Web app        ${LOCAL.web}
API gateway    http://127.0.0.1:3000/api/healthz
Grafana        http://127.0.0.1:3300  (Explore -> Tempo for traces)
Emails         ${processEnvironment({ tls: false, jobhunt: false }).LOCAL_EMAIL === "resend" ? "SENT for real through Resend (LOCAL_EMAIL=resend)" : `${dirs.mail}  (nothing is sent)`}
Logs           pnpm local logs <process> --follow
Databases      pnpm local psql <service>`);
}

function testEnv() {
  refuseRemote("pnpm local env (integration tests)");
  say(`# Integration suites against this stack (docs/local-development.md):
TEST_DATABASE_URL=${adminUrl(TEST_DATABASE)}
TEST_REDIS_URL=${LOCAL.redisAdmin}
TEST_REDIS_APP_URL=${LOCAL.redisApp}
LOCAL_PG_ADMIN_URL=${adminUrl()}`);
}

// ---- Command line ----

if (import.meta.filename === path.resolve(process.argv[1] ?? "")) {
  const [command = "status", ...rest] = process.argv.slice(2);
  const has = (flag: string) => rest.includes(`--${flag}`);
  const value = (flag: string) => { const i = rest.indexOf(`--${flag}`); return i >= 0 ? rest[i + 1] : undefined; };
  const positional = rest.filter((arg, i) => !arg.startsWith("--") && !(i > 0 && rest[i - 1] === "--dev-password"));
  const previousTls = () => Boolean(readPid("gateway")?.tls) || existsSync(path.join(state, "tls-on"));
  try {
    switch (command) {
      case "up": {
        prerequisites();
        const tls = has("tls");
        if (!remote()) {
          say("Starting the containers (first run pulls images)...");
          sh("docker", [...compose, "up", "-d", "--wait"]);
        }
        await setup({ tls });
        if (!has("no-build")) build();
        if (tls) writeFileSync(path.join(state, "tls-on"), ""); else rmSync(path.join(state, "tls-on"), { force: true });
        await startProcesses({ tls, jobhunt: has("jobhunt"), web: !has("no-web") });
        urls();
        break;
      }
      case "setup":
        prerequisites();
        await setup({ tls: has("tls") });
        break;
      case "start": {
        const tls = has("tls") || previousTls();
        if (!has("no-build")) build();
        await startProcesses({ tls, jobhunt: has("jobhunt"), web: !has("no-web") });
        urls();
        break;
      }
      case "stop":
        await stopProcesses();
        say(remote() ? "Stopped every process." : "Stopped every process; the containers are still running (pnpm local down stops them).");
        break;
      case "restart": {
        const name = positional[0] as ProcessName | undefined;
        if (name && !(ALL_PROCESSES as readonly string[]).includes(name)) throw new Error(`Unknown process ${name}. Processes: ${ALL_PROCESSES.join(", ")}`);
        const only = name ? [name] : undefined;
        await stopProcesses(only);
        if (!has("no-build") && name !== "web") build();
        await startProcesses({ tls: previousTls(), jobhunt: has("jobhunt"), web: name ? name === "web" : !has("no-web"), only });
        say(name ? `${name} restarted.` : "Every process restarted.");
        break;
      }
      case "down":
        await stopProcesses();
        if (remote()) { say("Stopped every process. Remote infrastructure is left as it is."); break; }
        sh("docker", [...compose, "down", ...(has("volumes") ? ["--volumes"] : [])]);
        if (has("volumes")) { rmSync(state, { recursive: true, force: true }); say("Removed the containers' data and .local."); }
        break;
      case "status":
        await status();
        break;
      case "logs":
        await logs(positional[0], has("follow") || has("f"));
        break;
      case "psql": {
        const service = positional[0] as Service | undefined;
        const database = service === ("test" as Service) ? TEST_DATABASE : service && (SERVICES as readonly string[]).includes(service) ? databaseOf(service) : null;
        if (!database) throw new Error(`Usage: pnpm local psql <${SERVICES.join("|")}|test>`);
        if (remote()) {
          if (database === TEST_DATABASE) refuseRemote("The test database");
          spawnSync("psql", [serviceUrl(service!, "app")], { stdio: "inherit" });
        } else spawnSync("docker", [...compose, "exec", "postgres", "psql", "-U", LOCAL.pgAdmin, "-d", database], { stdio: "inherit" });
        break;
      }
      case "import": {
        const snapshot = positional[0];
        if (!snapshot) throw new Error("Usage: pnpm local import <snapshot.dump|snapshot.sql> [--dev-password <password>] [--exact] [--replace] [--keep-temp]");
        // Real people's addresses must never meet real email: an exact copy needs email captured in .local/mail.
        if (has("exact") && optionalSettings().LOCAL_EMAIL === "resend") throw new Error("--exact keeps real email addresses: turn LOCAL_EMAIL=resend off in .local/local.env first.");
        if (remote()) {
          say(`Target: the remote databases ${remote()!.prefix}_<service> on ${remote()!.pgUrl.hostname} (staging in the local Docker Postgres).`);
          await migrateAll();
        }
        if (API_PROCESSES.some((name) => { const info = readPid(name); return info && alive(info.pid); })) throw new Error("Stop the processes first: pnpm local stop");
        const { importSnapshot } = await import("./import-snapshot.mts");
        await importSnapshot({
          snapshot: path.resolve(process.env.INIT_CWD ?? process.cwd(), snapshot), devPassword: value("dev-password"), replace: has("replace"), keepTemp: has("keep-temp"),
          exact: has("exact"), targetUrl: remote() ? (service) => serviceUrl(service, "app") : undefined, log: say,
        });
        say("Starting the stack to fill the projections from Identity and Learning...");
        const tls = previousTls();
        if (!has("no-build")) build();
        await startProcesses({ tls, jobhunt: false, web: !has("no-web") });
        await backfillProjections(tls);
        urls();
        break;
      }
      case "backfill":
        await backfillProjections(previousTls());
        break;
      case "env":
        testEnv();
        break;
      case "migrations": {
        await runMigrations(positional[0] ?? "status", SERVICES.map((service) => ({ service, url: serviceUrl(service, "migrate") })));
        break;
      }
      default:
        throw new Error(`Unknown command ${command}. Commands: up, down, start, stop, restart, status, logs, psql, setup, import, backfill, env, migrations`);
    }
  } catch (error) {
    console.error(`\n${(error as Error).message}`);
    process.exitCode = 1;
  }
}

