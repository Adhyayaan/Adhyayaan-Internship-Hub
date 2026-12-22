import { db } from "@workspace/db";
import type { ServiceName } from "../services/registry";
import { emitEvent } from "./events";
import { logger } from "./logger";

/** A notification for one person. Communication stores it, applies their preferences and pushes it live. */
export type NotificationDraft = {
  recipientId: string;
  actorId?: string | null;
  type: string;
  title: string;
  body?: string;
  href?: string;
  dedupeKey?: string | null;
};

type Executor = Pick<typeof db, "insert">;

/**
 * Asks Communication to notify people: a notification.requested event per draft, in the caller's own
 * outbox (pass the transaction of the change it is about, to commit both or neither). A draft with a
 * dedupe key is sent at most once per recipient. Returns how many were queued.
 */
export async function requestNotifications(producer: ServiceName, drafts: NotificationDraft[], executor: Executor = db): Promise<number> {
  const valid = drafts.filter((draft) => draft.recipientId && draft.title.trim());
  try {
    for (const draft of valid) {
      await emitEvent(executor, {
        type: "notification.requested",
        producer,
        learnerId: draft.recipientId,
        key: draft.dedupeKey ? `${draft.recipientId}:${draft.dedupeKey.slice(0, 240)}` : undefined,
        payload: {
          userId: draft.recipientId,
          actorId: draft.actorId ?? "",
          kind: draft.type.slice(0, 80),
          title: draft.title.trim().slice(0, 120),
          body: (draft.body ?? "").trim().slice(0, 1000),
          link: draft.href ?? "",
          dedupeKey: draft.dedupeKey?.slice(0, 240) ?? "",
        },
      });
    }
    return valid.length;
  } catch (error) {
    // Inside a transaction the caller's change fails with it; outside one, a lost notification must not fail the request.
    if (executor !== db) throw error;
    logger.warn({ err: error, producer, count: valid.length }, "Could not queue notifications");
    return 0;
  }
}

export const requestNotification = (producer: ServiceName, draft: NotificationDraft, executor: Executor = db) =>
  requestNotifications(producer, [draft], executor);

/** Asks Communication to remove a notification whose subject is gone (matched by recipient and dedupe key). */
export async function withdrawNotification(producer: ServiceName, recipientId: string, dedupeKey: string, executor: Executor = db): Promise<void> {
  await emitEvent(executor, {
    type: "notification.withdrawn", producer, learnerId: recipientId, partitionKey: recipientId,
    payload: { userId: recipientId, dedupeKey: dedupeKey.slice(0, 240) },
  });
}
