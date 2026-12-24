#!/usr/bin/env node
// Runs the API as separate processes from the built bundle: the gateway (with Identity), each
// service and the JobHunt worker. For local development and the services tests; production runs
// the same commands under systemd (deploy/systemd).
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVICES = ["courses", "profile", "reels", "learning", "projects", "communication", "ai", "jobhunt"];
const ORDER = ["identity", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"];
const DEFAULT_PORTS = { identity: 3000, profile: 3101, courses: 3102, reels: 3103, learning: 3104, projects: 3105, communication: 3106, ai: 3107, jobhunt: 3108 };
const SIGNERS = ["gateway", ...ORDER];

/** A throwaway key directory in the format tools/service-keys.mts writes (src/lib/service-identity.ts). */
export function createKeysDir(dir = mkdtempSync(path.join(tmpdir(), "adhyayaan-keys-"))) {
  const jwks = { keys: [] };
  for (const signer of SIGNERS) {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const kid = `${signer}-dev-${randomUUID().slice(0, 8)}`;
    jwks.keys.push({ kty: "OKP", crv: "Ed25519", x: publicKey.export({ format: "jwk" }).x, kid, signer, use: "sig", alg: "EdDSA" });
    writeFileSync(path.join(dir, `${signer}.key.json`), JSON.stringify({ kid, signer, privateKeyPem: privateKey.export({ format: "pem", type: "pkcs8" }) }), { mode: 0o600 });
  }
  writeFileSync(path.join(dir, "jwks.json"), JSON.stringify(jwks));
  return dir;
}

/**
 * Starts every process and resolves once each answers. basePort 0 uses the usual ports (gateway
 * 3000, services 3101-3108, gRPC 4100-4108); otherwise HTTP is basePort+i and gRPC basePort+20+i.
 * env.INTERNAL_TLS=on with env.INTERNAL_TLS_DIR runs every internal hop over mutual TLS.
 * onLog(process, line) sees every log line (tests use it to fail on database permission errors).
 */
/**
 * Ports, URLs and per-process environment of the split API (shared by startServices and tools/local-stack.mts).
 * basePort 0 uses the usual ports (gateway 3000, services 3101-3108, gRPC 4100-4108); otherwise HTTP is
 * basePort+i and gRPC basePort+20+i.
 */
export function topology({ basePort = 0, env = {}, keysDir, inheritEnv = true } = {}) {
  const gatewayPort = basePort || Number(env.API_PORT ?? process.env.API_PORT ?? DEFAULT_PORTS.identity);
  const httpPort = (name) => (name === "identity" ? gatewayPort : basePort ? basePort + ORDER.indexOf(name) : DEFAULT_PORTS[name]);
  const grpcPort = (name) => (basePort ? basePort + 20 + ORDER.indexOf(name) : 4100 + ORDER.indexOf(name));
  const ports = Object.fromEntries(SERVICES.map((name) => [name, httpPort(name)]));
  const grpcPorts = Object.fromEntries(ORDER.map((name) => [name, grpcPort(name)]));
  const keys = keysDir ?? env.SERVICE_KEYS_DIR ?? process.env.SERVICE_KEYS_DIR;
  const tlsOn = (env.INTERNAL_TLS ?? process.env.INTERNAL_TLS) === "on";
  const scheme = tlsOn ? "https" : "http";
  const shared = {
    // inheritEnv false: the processes get env alone (tools/local-stack.mts keeps the shell's settings out).
    ...(inheritEnv ? process.env : {}),
    ...env,
    ...(keys ? { SERVICE_KEYS_DIR: keys } : {}),
    ...Object.fromEntries(ORDER.map((name) => [`SERVICE_URL_${name.toUpperCase()}`, `${scheme}://127.0.0.1:${httpPort(name)}`])),
    ...Object.fromEntries(ORDER.map((name) => [`SERVICE_GRPC_URL_${name.toUpperCase()}`, `${scheme}://127.0.0.1:${grpcPorts[name]}`])),
  };
  delete shared.API_PORT;
  delete shared.PORT;

  /** The node arguments and environment of one process: gateway, a service, or jobhunt-worker. */
  function processSpec(name) {
    const owner = name === "gateway" ? "identity" : name;
    const childEnv = { ...shared, SERVICE: name };
    // DATABASE_URL_<SERVICE> gives a process its own credentials (phase 3 roles) or its own database (phase 4).
    const ownDatabase = childEnv[`DATABASE_URL_${(name === "jobhunt-worker" ? "jobhunt" : owner).toUpperCase()}`];
    if (ownDatabase) childEnv.DATABASE_URL = ownDatabase;
    if (name !== "jobhunt-worker") Object.assign(childEnv, { PORT: String(httpPort(owner)), GRPC_PORT: String(grpcPorts[owner]) });
    if (childEnv.KAFKA_BROKERS) {
      // Each service has its own Kafka user. KAFKA_PASSWORDS_DIR holds <user>.password (deploy/kafka/provision.mjs);
      // without it, the local broker's passwords (deploy/local) are used.
      // KAFKA_USER_FORMAT as in src/services/messaging.ts (kafkaUser).
      const user = (childEnv.KAFKA_USER_FORMAT?.trim() || "svc-{service}").replaceAll("{service}", name === "jobhunt-worker" ? "jobhunt" : owner);
      delete childEnv.KAFKA_PASSWORD;
      Object.assign(childEnv, { KAFKA_USERNAME: user }, childEnv.KAFKA_PASSWORDS_DIR
        ? { KAFKA_PASSWORD_FILE: path.join(childEnv.KAFKA_PASSWORDS_DIR, `${user}.password`) }
        : { KAFKA_PASSWORD: `local-${user}-password` });
    }
    if (childEnv.REDIS_URL && childEnv.REDIS_PASSWORDS_DIR) {
      // One Redis ACL user per service: REDIS_USER_FORMAT (default "{service}"), its password in REDIS_PASSWORDS_DIR/<user>.password.
      const user = (childEnv.REDIS_USER_FORMAT?.trim() || "{service}").replaceAll("{service}", name === "jobhunt-worker" ? "jobhunt" : owner);
      const url = new URL(childEnv.REDIS_URL);
      url.username = user;
      url.password = encodeURIComponent(readFileSync(path.join(childEnv.REDIS_PASSWORDS_DIR, `${user}.password`), "utf8").trim());
      childEnv.REDIS_URL = url.toString();
    }
    const args = ["--enable-source-maps", "--import", path.join(here, "dist/tracing-preload.mjs"), path.join(here, "dist/index.mjs")];
    return { args, env: childEnv, port: name === "jobhunt-worker" ? null : httpPort(owner) };
  }

  return { gatewayPort, httpPort, grpcPort, ports, grpcPorts, tlsOn, scheme, processSpec };
}

/**
 * Starts every process and resolves once each answers (ports as in topology()).
 * env.INTERNAL_TLS=on with env.INTERNAL_TLS_DIR runs every internal hop over mutual TLS.
 * onLog(process, line) sees every log line (tests use it to fail on database permission errors).
 */
export async function startServices({ basePort = 0, env = {}, quiet = false, keysDir, onLog } = {}) {
  const ownKeys = !keysDir && !env.SERVICE_KEYS_DIR && !process.env.SERVICE_KEYS_DIR;
  const keys = keysDir ?? env.SERVICE_KEYS_DIR ?? process.env.SERVICE_KEYS_DIR ?? createKeysDir();
  const { gatewayPort, ports, grpcPorts, tlsOn, scheme, processSpec } = topology({ basePort, env, keysDir: keys });
  const tlsDir = env.INTERNAL_TLS_DIR ?? process.env.INTERNAL_TLS_DIR;
  const children = new Map();

  function start(name) {
    const spec = processSpec(name);
    const child = spawn(process.execPath, spec.args, { env: spec.env, stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [child.stdout, child.stderr]) {
      let buffered = "";
      stream.on("data", (chunk) => {
        buffered += chunk;
        const lines = buffered.split("\n");
        buffered = lines.pop() ?? "";
        for (const line of lines) {
          onLog?.(name, line);
          if (!quiet) process.stdout.write(`[${name}] ${line}\n`);
        }
      });
    }
    child.on("exit", (code, signal) => {
      if (children.get(name) === child) children.delete(name);
      if (!quiet && !stopping) process.stdout.write(`[${name}] exited (${signal ?? code})\n`);
    });
    children.set(name, child);
    return child;
  }

  /** GET with this tool's own client certificate when TLS is on (services require one). */
  function get(url) {
    if (!tlsOn || url.startsWith(`http://127.0.0.1:${gatewayPort}`)) return fetch(url, { signal: AbortSignal.timeout(1_000) }).then((r) => r.status);
    return new Promise((resolve, reject) => {
      const req = httpsRequest(url, {
        ca: readFileSync(path.join(tlsDir, "ca.crt")), cert: readFileSync(path.join(tlsDir, "gateway.crt")), key: readFileSync(path.join(tlsDir, "gateway.key")), timeout: 1_000,
      }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", reject);
      req.end();
    });
  }

  async function healthy(port, timeoutMs = 60_000, isGateway = false) {
    const deadline = Date.now() + timeoutMs;
    const url = `${isGateway ? "http" : scheme}://127.0.0.1:${port}/api/healthz`;
    while (Date.now() < deadline) {
      try { if ((await get(url)) === 200) return; } catch { /* not up yet */ }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Nothing answered on port ${port} within ${timeoutMs / 1000}s`);
  }

  let stopping = false;
  const stopOne = (name) => new Promise((resolve) => {
    const child = children.get(name);
    if (!child) { resolve(); return; }
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
  });

  // Courses first: every other process copies the catalogue from it at startup.
  start("courses");
  await healthy(ports.courses);
  for (const name of SERVICES.filter((name) => name !== "courses")) start(name);
  start("jobhunt-worker");
  start("gateway");
  await Promise.all([...SERVICES.filter((name) => name !== "courses").map((name) => healthy(ports[name])), healthy(gatewayPort, 60_000, true)]);

  return {
    gateway: `http://127.0.0.1:${gatewayPort}`,
    ports,
    grpcPorts,
    keysDir: keys,
    stopOne,
    start: async (name) => { start(name); if (name !== "jobhunt-worker") await healthy(name === "gateway" ? gatewayPort : ports[name], 60_000, name === "gateway"); },
    async restart(name) {
      await stopOne(name);
      start(name);
      if (name !== "jobhunt-worker") await healthy(name === "gateway" ? gatewayPort : ports[name], 60_000, name === "gateway");
    },
    async stop() {
      stopping = true;
      await Promise.all([...children.keys()].map(stopOne));
      if (ownKeys) rmSync(keys, { recursive: true, force: true });
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const running = await startServices({ basePort: Number(process.env.SERVICES_BASE_PORT ?? 0) });
  process.stdout.write(`All services are up. Gateway: ${running.gateway}\n`);
  const stop = () => void running.stop().then(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
