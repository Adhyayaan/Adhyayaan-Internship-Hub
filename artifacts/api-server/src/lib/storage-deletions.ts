import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { db, storageDeletions } from "@workspace/db";
import type { ServiceName } from "../services/registry";
import { logger } from "./logger";

type Executor = Pick<typeof db, "insert">;
export type StoredFile = { store: "mentorship" | "portfolio" | "projects"; objectPath: string };

const SWEEP_MS = 60_000;
const BATCH = 100;
const PRUNE_AFTER_MS = 30 * 24 * 60 * 60_000;

/**
 * Queues files for removal from storage, in the transaction that deletes their metadata rows, so a
 * crash between the two cannot leave a file behind. The service's sweep removes them.
 */
export async function queueStorageDeletions(executor: Executor, service: ServiceName, files: StoredFile[], reason: string): Promise<number> {
  if (!files.length) return 0;
  await executor.insert(storageDeletions).values(files.map((file) => ({ service, store: file.store, objectPath: file.objectPath, reason })));
  return files.length;
}

async function remove(file: StoredFile): Promise<void> {
  switch (file.store) {
    case "mentorship": return (await import("./mentorship-storage")).deleteMentorshipObject(file.objectPath);
    case "portfolio": return (await import("./portfolio-storage")).deletePortfolioObject(file.objectPath);
    case "projects": return (await import("./project-storage")).deleteProjectObject(file.objectPath);
  }
}

/** Removes queued files for one service; each failure is recorded and retried on the next run. Returns how many were removed. */
export async function runStorageDeletions(service: ServiceName): Promise<number> {
  const pending = await db.select().from(storageDeletions)
    .where(and(eq(storageDeletions.service, service), isNull(storageDeletions.deletedAt)))
    .orderBy(asc(storageDeletions.id)).limit(BATCH);
  let removed = 0;
  for (const row of pending) {
    try {
      await remove(row);
      await db.update(storageDeletions).set({ deletedAt: new Date(), attempts: sql`${storageDeletions.attempts} + 1`, lastError: null })
        .where(eq(storageDeletions.id, row.id));
      removed += 1;
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      await db.update(storageDeletions).set({ attempts: sql`${storageDeletions.attempts} + 1`, lastError: message }).where(eq(storageDeletions.id, row.id));
      logger.warn({ service, store: row.store, attempts: row.attempts + 1, err: message }, "A stored file could not be removed yet");
    }
  }
  await db.delete(storageDeletions).where(and(eq(storageDeletions.service, service), lt(storageDeletions.deletedAt, new Date(Date.now() - PRUNE_AFTER_MS))));
  return removed;
}

/** Runs the service's storage deletions now and every minute (one run at a time). Returns a stop function. */
export function startStorageDeletions(service: ServiceName): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runStorageDeletions(service); } catch (error) { logger.warn({ err: error, service }, "Storage deletion sweep failed"); } finally { running = false; }
  };
  void tick();
  const interval = setInterval(() => void tick(), SWEEP_MS);
  return () => clearInterval(interval);
}
