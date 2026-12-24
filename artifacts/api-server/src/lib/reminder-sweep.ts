import type { ServiceName } from "../services/registry";
import { logger } from "./logger";
import { requestNotifications, type NotificationDraft } from "./notify";

const SWEEP_INTERVAL_MS = 30 * 60_000;
const REMEMBER_MS = 8 * 24 * 60 * 60_000;
/** Reminders this process already queued, by producer, recipient and dedupe key, so a sweep every 30 minutes does not refill the outbox. */
const queued = new Map<string, number>();

/**
 * Queues scheduled reminders as notification.requested events, skipping ones this process queued before.
 * Communication stores each (recipient, dedupe key) once, so a restart costs at most one repeat request.
 */
export async function requestReminders(producer: ServiceName, drafts: NotificationDraft[]): Promise<number> {
  const now = Date.now();
  for (const [key, at] of queued) if (now - at > REMEMBER_MS) queued.delete(key);
  const keyOf = (draft: NotificationDraft) => draft.dedupeKey ? `${producer}\u0000${draft.recipientId}\u0000${draft.dedupeKey}` : null;
  const fresh = drafts.filter((draft) => { const key = keyOf(draft); return !key || !queued.has(key); });
  if (!fresh.length) return 0;
  const count = await requestNotifications(producer, fresh);
  if (count) for (const draft of fresh) { const key = keyOf(draft); if (key) queued.set(key, now); }
  return count;
}

/** Runs a reminder sweep now and every 30 minutes (one at a time). Returns a stop function. */
export function startReminderSweep(name: string, sweep: (now: Date) => Promise<unknown>): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await sweep(new Date()); } catch (error) { logger.warn({ err: error, sweep: name }, "Reminder sweep failed"); } finally { running = false; }
  };
  void tick();
  const interval = setInterval(() => void tick(), SWEEP_INTERVAL_MS);
  return () => clearInterval(interval);
}
