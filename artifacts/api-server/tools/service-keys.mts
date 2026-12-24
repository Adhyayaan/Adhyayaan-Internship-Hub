/**
 * Operator tool for service signing keys (src/lib/service-identity.ts).
 *
 *   tsx tools/service-keys.mts init   --dir /etc/adhyayaan/keys          # one key per signer + jwks.json
 *   tsx tools/service-keys.mts rotate --dir /etc/adhyayaan/keys courses  # new key; old public key stays valid
 *   tsx tools/service-keys.mts retire --dir /etc/adhyayaan/keys <kid>    # drop a retired public key
 *   tsx tools/service-keys.mts list   --dir /etc/adhyayaan/keys
 *
 * Rotation: `rotate`, restart that signer's units so they sign with the new key (verifiers pick up
 * jwks.json within 30 s without a restart), wait at least 2 minutes (token lifetime 60 s), then
 * `retire` the old kid. Private key files are written 0600; deploy/systemd/install-users.sh hands
 * each one to its service's Linux user.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateSignerKey, SIGNERS, type Jwks, type Signer } from "../src/lib/service-identity.ts";

const [command, ...rest] = process.argv.slice(2);
const dirIndex = rest.indexOf("--dir");
if (dirIndex < 0 || !rest[dirIndex + 1]) usage();
const dir = path.resolve(rest[dirIndex + 1]!);
const args = rest.filter((_, i) => i !== dirIndex && i !== dirIndex + 1);
const jwksFile = path.join(dir, "jwks.json");

function usage(): never {
  console.error("Usage: service-keys.mts init|rotate <signer>|retire <kid>|list --dir <keys dir>");
  process.exit(2);
}

function atomicWrite(file: string, content: string, mode: number) {
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, content, { mode });
  renameSync(temp, file);
}

const readJwks = (): Jwks => (existsSync(jwksFile) ? JSON.parse(readFileSync(jwksFile, "utf8")) : { keys: [] });
const writeJwks = (jwks: Jwks) => atomicWrite(jwksFile, `${JSON.stringify(jwks, null, 2)}\n`, 0o644);

function newKey(signer: Signer, jwks: Jwks) {
  const { file, jwk } = generateSignerKey(signer);
  // Public key first, so a verifier never sees a token signed with a key it does not know.
  jwks.keys.push(jwk);
  writeJwks(jwks);
  atomicWrite(path.join(dir, `${signer}.key.json`), `${JSON.stringify(file, null, 2)}\n`, 0o600);
  console.log(`${signer}: ${file.kid}`);
}

switch (command) {
  case "init": {
    mkdirSync(dir, { recursive: true, mode: 0o755 });
    const jwks = readJwks();
    for (const signer of SIGNERS) {
      if (existsSync(path.join(dir, `${signer}.key.json`))) { console.log(`${signer}: kept existing key`); continue; }
      newKey(signer, jwks);
    }
    break;
  }
  case "rotate": {
    const signer = args[0] as Signer;
    if (!(SIGNERS as readonly string[]).includes(signer)) usage();
    newKey(signer, readJwks());
    console.log(`Restart ${signer}'s units, wait 2 minutes, then retire the previous kid.`);
    break;
  }
  case "retire": {
    const kid = args[0];
    if (!kid) usage();
    const jwks = readJwks();
    const key = jwks.keys.find((k) => k.kid === kid);
    if (!key) { console.error(`No key ${kid}.`); process.exit(1); }
    const current = JSON.parse(readFileSync(path.join(dir, `${key.signer}.key.json`), "utf8")) as { kid: string };
    if (current.kid === kid) { console.error(`${kid} is ${key.signer}'s current signing key. Rotate first.`); process.exit(1); }
    writeJwks({ keys: jwks.keys.filter((k) => k.kid !== kid) });
    console.log(`Retired ${kid}.`);
    break;
  }
  case "list":
    for (const key of readJwks().keys) console.log(`${key.signer.padEnd(14)} ${key.kid}`);
    break;
  default:
    usage();
}
