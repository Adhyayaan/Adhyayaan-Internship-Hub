import { dedicatedClient } from "@workspace/db";
import { logger } from "./logger";
import { selfName } from "./runtime";

const RETRY_MS = 30_000;

type Lease = { name: string; start: () => () => void; stopJob: (() => void) | null; ended: boolean };
const leases = new Set<Lease>();
type LeaseClient = ReturnType<typeof dedicatedClient>;
let client: LeaseClient | null = null;
let connecting: Promise<LeaseClient> | null = null;
/** Claims run one at a time: advisory locks are re-entrant, so two overlapping claims could start a job twice. */
let claimChain: Promise<void> = Promise.resolve();
let retry: ReturnType<typeof setTimeout> | null = null;

function lostConnection(error: Error) {
  logger.warn({ err: error.message }, "Scheduler lease connection lost; schedulers stop until it is regained");
  const dropped = client;
  client = null;
  connecting = null;
  for (const lease of leases) { lease.stopJob?.(); lease.stopJob = null; }
  void dropped?.end().catch(() => {});
  scheduleRetry();
}

/** One connection outside the request pool holds every advisory lock this process owns. */
async function leaseClient(): Promise<LeaseClient> {
  if (client) return client;
  connecting ??= (async () => {
    const next = dedicatedClient();
    next.on("error", lostConnection);
    await next.connect();
    client = next;
    return next;
  })().catch((error) => { connecting = null; throw error; });
  return connecting;
}

function scheduleRetry() {
  if (retry || ![...leases].some((lease) => !lease.ended && !lease.stopJob)) return;
  retry = setTimeout(() => { retry = null; claimSoon(); }, RETRY_MS);
  retry.unref();
}

function claimSoon() {
  claimChain = claimChain.then(claimAll);
}

async function claimAll() {
  try {
    const held = await leaseClient();
    for (const lease of leases) {
      if (lease.ended || lease.stopJob) continue;
      const { rows } = await held.query<{ locked: boolean }>("select pg_try_advisory_lock(hashtext($1)) as locked", [`adhyayaan:${lease.name}`]);
      if (rows[0]?.locked && !lease.ended) {
        logger.info({ scheduler: lease.name, process: selfName() }, "Scheduler lease acquired");
        lease.stopJob = lease.start();
      }
    }
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not take scheduler leases");
  }
  scheduleRetry();
}

/**
 * Runs a scheduler only while this process holds its Postgres advisory lock, so two processes
 * configured to run the same job never both run it. If the lock connection drops, every job here
 * stops and a standby process (or this one, once reconnected) takes the lock within 30 seconds.
 */
export function withSchedulerLease(name: string, start: () => () => void): () => void {
  const lease: Lease = { name, start, stopJob: null, ended: false };
  leases.add(lease);
  claimSoon();
  return () => {
    lease.ended = true;
    lease.stopJob?.();
    lease.stopJob = null;
    leases.delete(lease);
    if (client && ![...leases].length) {
      const closing = client;
      client = null;
      connecting = null;
      void closing.end().catch(() => {});
    } else if (client) {
      void client.query("select pg_advisory_unlock(hashtext($1))", [`adhyayaan:${name}`]).catch(() => {});
    }
  };
}
