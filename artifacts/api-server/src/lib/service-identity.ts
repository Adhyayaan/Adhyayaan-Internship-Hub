import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign, verify, type KeyObject } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Learner } from "@workspace/db";
import { SERVICES } from "../services/registry";
import { runtime, type Runtime } from "./runtime";

/**
 * Asymmetric service identity (docs/migration-progress.md, "Service identity").
 *
 * Every signer (the gateway and each service) has its own Ed25519 key. Tokens are compact JWS
 * (EdDSA). A verifier accepts a token only when its key id belongs to the issuer the token names, so
 * one service's key can never speak for another. Public keys come from a JWKS file every process
 * reads; private keys are one file per signer, readable only by that signer's Linux user.
 *
 *   SERVICE_KEYS_DIR/jwks.json            public keys of every signer
 *   SERVICE_KEYS_DIR/<signer>.key.json    { kid, signer, privateKeyPem } for each signer this process runs as
 *
 * In single-process mode (SERVICE=all) without SERVICE_KEYS_DIR, keys are generated in memory at
 * start: nothing leaves the process, so nothing else needs to trust them.
 */

export const SIGNERS = ["gateway", ...SERVICES] as const;
export type Signer = typeof SIGNERS[number];

/** HTTP header carrying the gateway's user assertion to a service. Never accepted from browsers. */
export const USER_ASSERTION_HEADER = "x-adhyayaan-assertion";

export type PublicJwk = { kty: "OKP"; crv: "Ed25519"; x: string; kid: string; signer: Signer; use: "sig"; alg: "EdDSA" };
export type Jwks = { keys: PublicJwk[] };
export type PrivateKeyFile = { kid: string; signer: Signer; privateKeyPem: string };

/** The learner as a service sees it: no password hash ever leaves the gateway. */
export type AssertedLearner = Omit<Learner, "passwordHash">;

/** The gateway's statement about who is making a request, for one service. */
export type UserAssertion = {
  typ: "user";
  iss: "gateway";
  aud: string;
  iat: number;
  exp: number;
  jti: string;
  learner?: AssertedLearner;
  /** SHA-256 of the session token, so Communication can recheck a long-lived WebSocket without the cookie. */
  sid?: string;
};

/** One service calling one method of another. */
export type ServiceAssertion = {
  typ: "service";
  iss: Signer;
  aud: Signer;
  iat: number;
  exp: number;
  jti: string;
  /** The RPC this token authorizes, "package.Service/Method". The token is good for nothing else. */
  scope: string;
};

type Claims = UserAssertion | ServiceAssertion;

const TYP = { user: "adhyayaan-user+jws", service: "adhyayaan-svc+jws" } as const;
const MAX_TOKEN = 16_384;
const CLOCK_SKEW_S = 30;

/** The signers a process acts as. The JobHunt worker is JobHunt; the gateway also hosts Identity. */
export function signersFor(current: Runtime = runtime): Signer[] {
  switch (current.mode) {
    case "all": return [...SIGNERS];
    case "gateway": return ["gateway", "identity"];
    case "service": return [current.service];
    case "worker": return ["jobhunt"];
  }
}

const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");

function publicJwk(key: KeyObject, kid: string, signer: Signer): PublicJwk {
  const jwk = key.export({ format: "jwk" }) as { x: string };
  return { kty: "OKP", crv: "Ed25519", x: jwk.x, kid, signer, use: "sig", alg: "EdDSA" };
}

/** A new key pair for a signer, as the private key file and its public JWK. */
export function generateSignerKey(signer: Signer): { file: PrivateKeyFile; jwk: PublicJwk } {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const kid = `${signer}-${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  return {
    file: { kid, signer, privateKeyPem: privateKey.export({ format: "pem", type: "pkcs8" }).toString() },
    jwk: publicJwk(publicKey, kid, signer),
  };
}

type KeyRing = {
  signing: Map<Signer, { kid: string; key: KeyObject }>;
  verifying: Map<string, { signer: Signer; key: KeyObject }>;
};

function ringFromJwks(jwks: Jwks): KeyRing["verifying"] {
  const verifying: KeyRing["verifying"] = new Map();
  for (const jwk of jwks.keys) {
    if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || !(SIGNERS as readonly string[]).includes(jwk.signer)) continue;
    verifying.set(jwk.kid, { signer: jwk.signer, key: createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: jwk.x }, format: "jwk" }) });
  }
  return verifying;
}

let ring: KeyRing | null = null;
let jwksPath: string | null = null;
let jwksMtime = 0;
let jwksCheckedAt = 0;

/** Loads this process's keys. Called once at start; tests call it with an explicit directory. */
export function loadServiceIdentity({ dir = process.env.SERVICE_KEYS_DIR, current = runtime }: { dir?: string; current?: Runtime } = {}): void {
  const signers = signersFor(current);
  if (!dir) {
    if (current.mode !== "all") throw new Error("SERVICE_KEYS_DIR must point at the service keys when services run separately (see tools/service-keys.mts).");
    const signing: KeyRing["signing"] = new Map();
    const jwks: Jwks = { keys: [] };
    for (const signer of signers) {
      const { file, jwk } = generateSignerKey(signer);
      signing.set(signer, { kid: file.kid, key: createPrivateKey(file.privateKeyPem) });
      jwks.keys.push(jwk);
    }
    ring = { signing, verifying: ringFromJwks(jwks) };
    jwksPath = null;
    return;
  }
  const signing: KeyRing["signing"] = new Map();
  for (const signer of signers) {
    const file = JSON.parse(readFileSync(path.join(dir, `${signer}.key.json`), "utf8")) as PrivateKeyFile;
    if (file.signer !== signer) throw new Error(`${signer}.key.json holds a key for ${file.signer}.`);
    signing.set(signer, { kid: file.kid, key: createPrivateKey(file.privateKeyPem) });
  }
  jwksPath = path.join(dir, "jwks.json");
  jwksMtime = statSync(jwksPath).mtimeMs;
  jwksCheckedAt = Date.now();
  const verifying = ringFromJwks(JSON.parse(readFileSync(jwksPath, "utf8")) as Jwks);
  for (const [signer, { kid }] of signing) {
    if (verifying.get(kid)?.signer !== signer) throw new Error(`jwks.json does not list ${signer}'s current key ${kid}.`);
  }
  ring = { signing, verifying };
}

/** Picks up keys added to or retired from jwks.json (rotation) without a restart. */
function currentRing(now = Date.now()): KeyRing {
  if (!ring) loadServiceIdentity();
  if (jwksPath && now - jwksCheckedAt > 30_000) {
    jwksCheckedAt = now;
    try {
      const mtime = statSync(jwksPath).mtimeMs;
      if (mtime !== jwksMtime) {
        ring!.verifying = ringFromJwks(JSON.parse(readFileSync(jwksPath, "utf8")) as Jwks);
        jwksMtime = mtime;
      }
    } catch {
      // Keep the keys already loaded; a missing or half-written file must not lock every service out.
    }
  }
  return ring!;
}

function signClaims(claims: Claims, signer: Signer): string {
  const own = currentRing().signing.get(signer);
  if (!own) throw new Error(`This process cannot sign as ${signer}.`);
  const header = b64(JSON.stringify({ alg: "EdDSA", typ: TYP[claims.typ], kid: own.kid }));
  const payload = b64(JSON.stringify(claims));
  const signature = sign(null, Buffer.from(`${header}.${payload}`), own.key);
  return `${header}.${payload}.${b64(signature)}`;
}

/** Signature and key checks shared by both token kinds. Null when anything is off. */
function verifiedClaims(token: string | undefined, typ: keyof typeof TYP, now: number): Claims | null {
  if (!token || token.length > MAX_TOKEN) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  let header: { alg?: string; typ?: string; kid?: string };
  let claims: Claims;
  try {
    header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (header.alg !== "EdDSA" || header.typ !== TYP[typ] || !header.kid || claims.typ !== typ) return null;
  const key = currentRing(now).verifying.get(header.kid);
  // The key must belong to the issuer the token names.
  if (!key || key.signer !== claims.iss) return null;
  if (!verify(null, Buffer.from(`${headerPart}.${payloadPart}`), key.key, Buffer.from(signaturePart, "base64url"))) return null;
  const seconds = now / 1000;
  if (typeof claims.exp !== "number" || claims.exp < seconds || typeof claims.iat !== "number" || claims.iat > seconds + CLOCK_SKEW_S) return null;
  return claims;
}

export function signUserAssertion(
  { aud, learner, sid }: { aud: string; learner?: Learner | AssertedLearner | null; sid?: string },
  { ttlSeconds = 60, now = Date.now() }: { ttlSeconds?: number; now?: number } = {},
): string {
  const iat = Math.floor(now / 1000);
  const visible = learner ? (({ passwordHash: _hidden, ...rest }) => rest)(learner as Learner) : undefined;
  return signClaims({ typ: "user", iss: "gateway", aud, iat, exp: iat + ttlSeconds, jti: randomUUID(), learner: visible, sid }, "gateway");
}

/** The gateway's claims when genuine, unexpired and meant for this audience; otherwise null. */
export function verifyUserAssertion(token: string | undefined, audience: string, { now = Date.now() } = {}): UserAssertion | null {
  const claims = verifiedClaims(token, "user", now);
  if (!claims || claims.typ !== "user" || claims.iss !== "gateway" || claims.aud !== audience || typeof claims.jti !== "string") return null;
  if (!firstUse(claims.jti, claims.exp, now)) return null;
  return claims;
}

export function signServiceAssertion(
  { iss, aud, scope }: { iss: Signer; aud: Signer; scope: string },
  { ttlSeconds = 60, now = Date.now() }: { ttlSeconds?: number; now?: number } = {},
): string {
  const iat = Math.floor(now / 1000);
  return signClaims({ typ: "service", iss, aud, iat, exp: iat + ttlSeconds, jti: randomUUID(), scope }, iss);
}

/** Tokens already used, until they expire: a captured token cannot be replayed within its minute. */
const seenTokens = new Map<string, number>();
function firstUse(jti: string, exp: number, now: number): boolean {
  if (seenTokens.size > 50_000) for (const [id, expiry] of seenTokens) if (expiry * 1000 < now) seenTokens.delete(id);
  if (seenTokens.has(jti)) return false;
  seenTokens.set(jti, exp);
  return true;
}

/** A calling service's claims when genuine, for this audience and scope, and not replayed; otherwise null. */
export function verifyServiceAssertion(
  token: string | undefined, { audience, scope }: { audience: Signer; scope: string }, { now = Date.now() } = {},
): ServiceAssertion | null {
  const claims = verifiedClaims(token, "service", now);
  if (!claims || claims.typ !== "service" || claims.aud !== audience || claims.scope !== scope || typeof claims.jti !== "string") return null;
  if (!firstUse(claims.jti, claims.exp, now)) return null;
  return claims;
}

/** Rebuilds the Learner shape route handlers expect. The password hash stays empty outside Identity. */
export function learnerFromAssertion(learner: AssertedLearner): Learner {
  return {
    ...learner,
    passwordHash: "",
    createdAt: new Date(learner.createdAt),
    assessmentCompletedAt: learner.assessmentCompletedAt ? new Date(learner.assessmentCompletedAt) : null,
  };
}
