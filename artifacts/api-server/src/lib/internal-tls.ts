import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { selfName } from "./runtime";

/**
 * Mutual TLS between Adhyayaan processes (docs/migration-progress.md, "mTLS").
 *
 * INTERNAL_TLS=on makes every internal listener (REST from the gateway, gRPC) require a client
 * certificate signed by the internal CA, and every internal client present its own. Turn it on
 * wherever traffic crosses hosts or a network that is not loopback. Files, from
 * INTERNAL_TLS_DIR (default /etc/adhyayaan/tls):
 *   ca.crt                    the internal CA (deploy/pki/internal-ca.sh)
 *   <process>.crt/.key        this process's certificate: gateway, a service name, or jobhunt-worker
 * Certificates are short-lived; the renewal timer replaces the files and processes pick them up
 * within INTERNAL_TLS_CHECK_SECONDS (default 60) without restarting.
 */
export function internalTlsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = (env.INTERNAL_TLS ?? "off").trim().toLowerCase();
  if (value !== "on" && value !== "off") throw new Error(`INTERNAL_TLS must be "on" or "off", not "${env.INTERNAL_TLS}".`);
  return value === "on";
}

/** Whether an address only reaches this host. */
export function isLoopbackAddress(host: string): boolean {
  return host === "localhost" || host === "::1" || /^127\.\d+\.\d+\.\d+$/.test(host);
}

/** How often the certificate files are checked for replacement. */
export function tlsCheckMs(env: NodeJS.ProcessEnv = process.env): number {
  const seconds = Number(env.INTERNAL_TLS_CHECK_SECONDS ?? 60);
  if (!Number.isFinite(seconds) || seconds < 1) throw new Error("INTERNAL_TLS_CHECK_SECONDS must be at least 1.");
  return seconds * 1000;
}

export type TlsMaterial = { ca: Buffer; cert: Buffer; key: Buffer; generation: number };

let material: TlsMaterial | null = null;
let stamp = "";
let checkedAt = 0;

function filesFor(env: NodeJS.ProcessEnv) {
  const dir = env.INTERNAL_TLS_DIR ?? "/etc/adhyayaan/tls";
  const name = env.INTERNAL_TLS_NAME ?? selfName();
  return { ca: path.join(dir, "ca.crt"), cert: path.join(dir, `${name}.crt`), key: path.join(dir, `${name}.key`) };
}

/** This process's TLS material, reloaded when the files change. Null when INTERNAL_TLS is off. */
export function tlsMaterial(env: NodeJS.ProcessEnv = process.env, now = Date.now()): TlsMaterial | null {
  if (!internalTlsEnabled(env)) return null;
  if (material && now - checkedAt < tlsCheckMs(env)) return material;
  checkedAt = now;
  const files = filesFor(env);
  const nextStamp = Object.values(files).map((file) => statSync(file).mtimeMs).join(":");
  if (material && nextStamp === stamp) return material;
  material = {
    ca: readFileSync(files.ca), cert: readFileSync(files.cert), key: readFileSync(files.key),
    generation: (material?.generation ?? 0) + 1,
  };
  stamp = nextStamp;
  return material;
}

/** Options for an internal TLS server: client certificates from the internal CA are required. */
export function serverTlsOptions(tls: TlsMaterial) {
  return { ca: tls.ca, cert: tls.cert, key: tls.key, requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.3" as const };
}

/** Options for an internal TLS client: trust only the internal CA, present this process's certificate. */
export function clientTlsOptions(tls: TlsMaterial) {
  return { ca: tls.ca, cert: tls.cert, key: tls.key, rejectUnauthorized: true, minVersion: "TLSv1.3" as const };
}
