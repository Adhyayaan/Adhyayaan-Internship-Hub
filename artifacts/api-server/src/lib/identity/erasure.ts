import { randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, ne, or } from "drizzle-orm";
import { db, identityErasureCompletions, identityErasureRequests, learners, signupCodes, type IdentityErasureRequest } from "@workspace/db";
import { SERVICES, type ServiceName } from "../../services/registry";
import { plan as identityPlan } from "../erasure/plans/identity";
import { eraseInService } from "../erasure/run";
import { emitEvent } from "../events";
import type { EventHandler } from "../kafka/consumer";
import { logger } from "../logger";
import { publishLearnerChange } from "./learner-events";

/** Every service but Identity erases its own rows and reports back; Identity erases its own and deletes the account last. */
export const ERASURE_SERVICES: ServiceName[] = SERVICES.filter((service) => service !== "identity");
/** A request still open after this long is reported as overdue. */
export const ERASURE_DEADLINE_MS = 24 * 60 * 60_000;

export class ErasureRefusedError extends Error {}

/**
 * Starts erasing an account. In one Identity transaction: records who asked and why, signs the person
 * out everywhere, blanks the account (it can no longer sign in, be found by email, or appear in lists
 * or snapshots), erases Identity's own rows, and emits erasure.requested for every other service.
 * Idempotent: asking again for an account already being erased returns the open request.
 */
export async function requestErasure(input: { learnerId: string; requestedBy: string; reason: string }): Promise<{ requestId: string; created: boolean }> {
  const requestedBy = input.requestedBy.trim();
  const reason = input.reason.trim();
  if (!requestedBy || !reason) throw new ErasureRefusedError("Say who asked for the erasure and why.");
  return db.transaction(async (tx) => {
    const [account] = await tx.select().from(learners).where(eq(learners.id, input.learnerId)).for("update").limit(1);
    if (!account) {
      const [done] = await tx.select({ id: identityErasureRequests.id }).from(identityErasureRequests).where(eq(identityErasureRequests.learnerId, input.learnerId)).limit(1);
      if (done) return { requestId: done.id, created: false };
      throw new ErasureRefusedError("No account has that id.");
    }
    if (account.erasedAt) {
      const [open] = await tx.select({ id: identityErasureRequests.id }).from(identityErasureRequests)
        .where(eq(identityErasureRequests.learnerId, account.id)).orderBy(asc(identityErasureRequests.requestedAt)).limit(1);
      return { requestId: open!.id, created: false };
    }
    if (account.role === "superadmin") {
      const [others] = await tx.select({ total: count() }).from(learners)
        .where(and(eq(learners.role, "superadmin"), ne(learners.id, account.id), isNull(learners.erasedAt)));
      if (!others?.total) throw new ErasureRefusedError("This is the only Superadmin account. Make someone else a Superadmin first.");
    }
    const requestId = randomUUID();
    await tx.insert(identityErasureRequests).values({ id: requestId, learnerId: account.id, requestedBy, reason, services: ERASURE_SERVICES });
    await tx.delete(signupCodes).where(eq(signupCodes.email, account.email));
    await eraseInService(tx, "identity", identityPlan, account.id, requestId);
    // An empty password hash never verifies; the address is unique per account and cannot receive mail.
    await tx.update(learners).set({
      name: "", email: `erased-${account.id}@erased.invalid`, passwordHash: "", college: "", discipline: "", lifeStage: "",
      role: "student", assessmentRequired: false, mustChangePassword: false, assessmentCompletedAt: null, erasedAt: new Date(),
    }).where(eq(learners.id, account.id));
    await publishLearnerChange(tx, account.id);
    await emitEvent(tx, {
      type: "erasure.requested", learnerId: account.id, key: requestId,
      payload: { requestId, learnerId: account.id, services: ERASURE_SERVICES },
    });
    return { requestId, created: true };
  });
}

type Completed = { requestId: string; learnerId: string; service: string; rowsDeleted: string; rowsAnonymised: string };

/**
 * The identity-erasure consumer: records each service's completion. When the last one arrives, the
 * account row is deleted and the request closed, in the same transaction.
 */
export const handleErasureCompleted: EventHandler = async (event, tx) => {
  const done = event.payload as Completed;
  const [request] = await tx.select().from(identityErasureRequests).where(eq(identityErasureRequests.id, done.requestId)).for("update").limit(1);
  if (!request) { logger.warn({ requestId: done.requestId, service: done.service }, "Erasure completion for an unknown request"); return; }
  await tx.insert(identityErasureCompletions).values({
    requestId: request.id, service: done.service, rowsDeleted: Number(done.rowsDeleted), rowsAnonymised: Number(done.rowsAnonymised),
    completedAt: new Date(event.occurredAt),
  }).onConflictDoNothing();
  if (request.completedAt) return;
  const reported = await tx.select({ service: identityErasureCompletions.service }).from(identityErasureCompletions)
    .where(and(eq(identityErasureCompletions.requestId, request.id), inArray(identityErasureCompletions.service, request.services)));
  if (reported.length < request.services.length) return;
  await tx.delete(learners).where(and(eq(learners.id, request.learnerId), isNotNull(learners.erasedAt)));
  await tx.update(identityErasureRequests).set({ completedAt: new Date() }).where(eq(identityErasureRequests.id, request.id));
  logger.info({ requestId: request.id }, "Account erasure completed in every service");
};

export type ErasureStatus = IdentityErasureRequest & {
  completions: { service: string; rowsDeleted: number; rowsAnonymised: number; completedAt: Date }[];
  waitingFor: string[];
};

/** A request with its per-service progress, by request id or learner id. */
export async function erasureStatus(id: string): Promise<ErasureStatus[]> {
  const requests = await db.select().from(identityErasureRequests)
    .where(or(eq(identityErasureRequests.id, id), eq(identityErasureRequests.learnerId, id)))
    .orderBy(asc(identityErasureRequests.requestedAt));
  return Promise.all(requests.map(withProgress));
}

async function withProgress(request: IdentityErasureRequest): Promise<ErasureStatus> {
  const completions = await db.select({
    service: identityErasureCompletions.service, rowsDeleted: identityErasureCompletions.rowsDeleted,
    rowsAnonymised: identityErasureCompletions.rowsAnonymised, completedAt: identityErasureCompletions.completedAt,
  }).from(identityErasureCompletions).where(eq(identityErasureCompletions.requestId, request.id));
  const reported = new Set(completions.map((row) => row.service));
  return { ...request, completions, waitingFor: request.services.filter((service) => !reported.has(service)) };
}

/** Open requests older than the deadline, with the services that have not reported. */
export async function overdueErasures(olderThanMs = ERASURE_DEADLINE_MS, now = new Date()): Promise<ErasureStatus[]> {
  const open = await db.select().from(identityErasureRequests)
    .where(and(isNull(identityErasureRequests.completedAt), lt(identityErasureRequests.requestedAt, new Date(now.getTime() - olderThanMs))))
    .orderBy(asc(identityErasureRequests.requestedAt));
  return Promise.all(open.map(withProgress));
}

/** The alert: logs every overdue request at error level (picked up by log alerting). */
export async function reportOverdueErasures(now = new Date()): Promise<number> {
  const overdue = await overdueErasures(ERASURE_DEADLINE_MS, now);
  for (const request of overdue) {
    logger.error({ requestId: request.id, requestedAt: request.requestedAt, waitingFor: request.waitingFor }, "Account erasure is overdue");
  }
  return overdue.length;
}
