// Integration tests run the real event path: outbox -> local Kafka (deploy/local/compose.yaml) -> consumers.
import { withSchedulerLease } from "../../src/lib/scheduler-lease";

export function useLocalKafka() {
  process.env.KAFKA_BROKERS ??= "127.0.0.1:19092";
  process.env.KAFKA_NAMESPACE ??= "test"; // the tests' own topics and groups, apart from a running local stack
  process.env.KAFKA_USERNAME ??= "svc-monolith";
  process.env.KAFKA_PASSWORD ??= "local-svc-monolith-password";
}

/** Starts every relay and consumer group in this (single) process. Returns a stop function. */
export async function startTestMessaging(): Promise<() => Promise<void>> {
  useLocalKafka();
  const { startMessaging } = await import("../../src/lib/kafka/start");
  const leases: (() => void)[] = [];
  const stops = await startMessaging((name, start) => { leases.push(withSchedulerLease(name, start)); }, () => true);
  return async () => {
    leases.forEach((stop) => stop());
    await Promise.allSettled(stops.map((stop) => stop()));
  };
}

/**
 * Copies fixture rows written straight to the database (no events) into every directory, as the
 * operator backfill does. Version-guarded, so it never overwrites newer state from events.
 */
export async function syncDirectories(): Promise<void> {
  const { backfillDirectories, DIRECTORY_SERVICES } = await import("../../src/lib/directory-backfill");
  for (const service of DIRECTORY_SERVICES) await backfillDirectories(service);
}

/** Polls until the check returns something truthy (an event has been applied), or fails after the timeout. */
export async function eventually<T>(check: () => Promise<T | undefined | null | false> | T | undefined | null | false, label: string, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
