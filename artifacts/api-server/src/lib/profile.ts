import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import {
  db, profileAccessAudit, profileActivity, profileConsents, profileDetails, profileSignals,
  type Learner,
} from "@workspace/db";
import type { DeliveredEvent } from "./events";
import type { EventHandler } from "./kafka/consumer";
import { logger } from "./logger";
import {
  CONSENT_VERSION, deriveSignals, PERSONALISATION_PURPOSES, signalsForPurpose, type PersonalisationPurpose, type Signals,
} from "./profile-signals";
import { learningV1 } from "@workspace/contracts";
import { rpc } from "./rpc/client";

export { PERSONALISATION_PURPOSES, type PersonalisationPurpose };

const DETAIL_EVENTS = new Set(["learner.registered", "learner.details_updated"]);
const FOREIGN_KEY_VIOLATION = "23503";

/** Profile's consumer: copies each event into the learner's timeline and marks their signals stale. */
export const handleProfileEvent: EventHandler = async (event: DeliveredEvent, tx) => {
  const learnerId = event.learnerId;
  if (!learnerId) return;
  try {
    // A savepoint, so a learner deleted since the event leaves the delivery committed and nothing else.
    await tx.transaction(async (inner) => {
      if (DETAIL_EVENTS.has(event.type)) {
        const p = (event.payload.details ?? {}) as Partial<Record<"name" | "college" | "discipline" | "lifeStage" | "role", string>>;
        const details = {
          ...(p.name !== undefined && { name: p.name }), ...(p.college !== undefined && { college: p.college }),
          ...(p.discipline !== undefined && { discipline: p.discipline }), ...(p.lifeStage !== undefined && { lifeStage: p.lifeStage }),
          ...(p.role !== undefined && { role: p.role }),
        };
        await inner.insert(profileDetails).values({ learnerId, ...details, updatedAt: event.occurredAt })
          .onConflictDoUpdate({ target: profileDetails.learnerId, set: { ...details, updatedAt: event.occurredAt } });
      }
      await inner.insert(profileActivity).values({
        eventId: event.eventId, learnerId, type: event.type, source: event.producer, occurredAt: event.occurredAt, payload: event.payload,
      }).onConflictDoNothing({ target: profileActivity.eventId });
      await inner.insert(profileSignals).values({ learnerId, dirtySince: new Date() })
        .onConflictDoUpdate({ target: profileSignals.learnerId, set: { dirtySince: sql`coalesce(${profileSignals.dirtySince}, now())` } });
    });
  } catch (error) {
    if ((error as { code?: string; cause?: { code?: string } }).code === FOREIGN_KEY_VIOLATION
      || (error as { cause?: { code?: string } }).cause?.code === FOREIGN_KEY_VIOLATION) return;
    throw error;
  }
};

/** Recomputes one learner's signals from the last 90 days of their timeline. */
export async function recomputeSignals(learnerId: string, now = new Date()): Promise<Signals> {
  const [state] = await db.select({ dirtySince: profileSignals.dirtySince }).from(profileSignals).where(eq(profileSignals.learnerId, learnerId));
  const rows = await db.select({ type: profileActivity.type, occurredAt: profileActivity.occurredAt, payload: profileActivity.payload })
    .from(profileActivity)
    .where(and(eq(profileActivity.learnerId, learnerId), gte(profileActivity.occurredAt, new Date(now.getTime() - 90 * 24 * 60 * 60_000))));
  const signals = deriveSignals(rows, now);
  await db.insert(profileSignals).values({ learnerId, signals, computedAt: now })
    .onConflictDoUpdate({ target: profileSignals.learnerId, set: { signals, computedAt: now } });
  // Activity that arrived while computing keeps the row stale for the next pass.
  if (state?.dirtySince) {
    await db.update(profileSignals).set({ dirtySince: null })
      .where(and(eq(profileSignals.learnerId, learnerId), eq(profileSignals.dirtySince, state.dirtySince)));
  }
  return signals;
}

export function startSignalsWorker(intervalMs = 60_000) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const stale = await db.select({ learnerId: profileSignals.learnerId }).from(profileSignals)
        .where(and(isNotNull(profileSignals.dirtySince), lt(profileSignals.dirtySince, new Date()))).limit(200);
      for (const { learnerId } of stale) await recomputeSignals(learnerId);
    } catch (error) {
      logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Profile signals pass failed");
    } finally {
      running = false;
    }
  };
  const interval = setInterval(() => void tick(), intervalMs);
  void tick();
  return () => clearInterval(interval);
}

async function storedSignals(learnerId: string): Promise<Partial<Signals>> {
  const [row] = await db.select({ signals: profileSignals.signals }).from(profileSignals).where(eq(profileSignals.learnerId, learnerId));
  return (row?.signals ?? {}) as Partial<Signals>;
}

export async function consentsFor(learnerId: string) {
  const rows = await db.select().from(profileConsents).where(eq(profileConsents.learnerId, learnerId));
  return PERSONALISATION_PURPOSES.map((purpose) => {
    const row = rows.find((candidate) => candidate.purpose === purpose);
    return { purpose, granted: !!row?.granted && row.version === CONSENT_VERSION, updatedAt: row?.updatedAt.toISOString() ?? null };
  });
}

export async function setConsent(learnerId: string, purpose: PersonalisationPurpose, granted: boolean) {
  await db.insert(profileConsents).values({ learnerId, purpose, granted, version: CONSENT_VERSION })
    .onConflictDoUpdate({ target: [profileConsents.learnerId, profileConsents.purpose], set: { granted, version: CONSENT_VERSION, updatedAt: new Date() } });
}

/** What another service may use for one purpose: nothing at all without the learner's current consent. */
export async function profileSignalsForPurpose(learnerId: string, purpose: PersonalisationPurpose) {
  const consent = (await consentsFor(learnerId)).find((item) => item.purpose === purpose);
  if (!consent?.granted) return { purpose, granted: false, signals: {} };
  return { purpose, granted: true, signals: signalsForPurpose(await storedSignals(learnerId), purpose) };
}

type Details = { id: string; name: string; college: string; discipline: string; lifeStage: string; language: string; studyWindow: string };

/** Details from Profile's copy; the signed-in account fills them in before that copy exists. */
async function detailsFor(learnerId: string, fallback?: Pick<Learner, "name" | "college" | "discipline" | "lifeStage">): Promise<Details | null> {
  const [row] = await db.select().from(profileDetails).where(eq(profileDetails.learnerId, learnerId));
  if (!row && !fallback) return null;
  return {
    id: learnerId,
    name: row?.name || fallback?.name || "",
    college: row?.college ?? fallback?.college ?? "",
    discipline: row?.discipline ?? fallback?.discipline ?? "",
    lifeStage: row?.lifeStage ?? fallback?.lifeStage ?? "",
    language: row?.language ?? "",
    studyWindow: row?.studyWindow ?? "",
  };
}

export async function updatePreferences(learner: Learner, changes: { language?: string; studyWindow?: string }) {
  const current = (await detailsFor(learner.id, learner))!;
  await db.insert(profileDetails).values({
    learnerId: learner.id, name: current.name, college: current.college, discipline: current.discipline,
    lifeStage: current.lifeStage, role: learner.role, ...changes,
  }).onConflictDoUpdate({ target: profileDetails.learnerId, set: { ...changes, updatedAt: new Date() } });
}

export async function activityPage(learnerId: string, { before, limit }: { before?: number; limit: number }) {
  const rows = await db.select({ id: profileActivity.id, type: profileActivity.type, source: profileActivity.source, occurredAt: profileActivity.occurredAt, payload: profileActivity.payload })
    .from(profileActivity)
    .where(and(eq(profileActivity.learnerId, learnerId), before ? lt(profileActivity.id, before) : undefined))
    .orderBy(desc(profileActivity.id))
    .limit(limit + 1);
  return {
    items: rows.slice(0, limit).map((row) => ({ ...row, occurredAt: row.occurredAt.toISOString() })),
    nextBefore: rows.length > limit ? rows[limit - 1]!.id : null,
  };
}

async function viewOf(details: Details) {
  const [signals, consents] = await Promise.all([storedSignals(details.id), consentsFor(details.id)]);
  return { details, consents, signals };
}

export async function profileView(learner: Learner) {
  return viewOf((await detailsFor(learner.id, learner))!);
}

/**
 * Whether a guide is assigned to a learner, asked of Learning every time (never a projection): an
 * authorization decision. If Learning cannot answer, this throws and the request fails closed.
 */
export async function guideAssignedTo(guideId: string, learnerId: string): Promise<boolean> {
  const { assigned } = await rpc("profile", "learning", learningV1.AssignmentService).isAssigned({ guideId, learnerId });
  return assigned;
}

/**
 * Staff may open a profile: admins any learner, guides only learners assigned to them. Every
 * opening is recorded.
 */
export async function staffProfileView(viewer: Learner, learnerId: string) {
  const isAdmin = viewer.role === "admin" || viewer.role === "superadmin";
  if (!isAdmin && !(viewer.role === "guide" && await guideAssignedTo(viewer.id, learnerId))) return { status: "forbidden" as const };
  const details = await detailsFor(learnerId);
  if (!details) return { status: "missing" as const };
  await db.insert(profileAccessAudit).values({ id: randomUUID(), viewerId: viewer.id, learnerId, viewerRole: viewer.role });
  const [view, activity] = await Promise.all([viewOf(details), activityPage(learnerId, { limit: 50 })]);
  return { status: "ok" as const, profile: { ...view, recentActivity: activity.items } };
}

/** Everything Profile holds about the learner, for download. */
export async function profileExport(learner: Learner) {
  const [view, activity, access] = await Promise.all([
    profileView(learner),
    db.select().from(profileActivity).where(eq(profileActivity.learnerId, learner.id)).orderBy(profileActivity.occurredAt),
    db.select({ viewerRole: profileAccessAudit.viewerRole, viewedAt: profileAccessAudit.viewedAt }).from(profileAccessAudit).where(eq(profileAccessAudit.learnerId, learner.id)),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    ...view,
    activity: activity.map(({ type, source, occurredAt, payload }) => ({ type, source, occurredAt: occurredAt.toISOString(), payload })),
    accessLog: access.map((row) => ({ viewerRole: row.viewerRole, viewedAt: row.viewedAt.toISOString() })),
  };
}

/** Forgets the learner's timeline and patterns. Their account and coursework stay with their owners. */
export async function eraseActivity(learnerId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(profileActivity).where(eq(profileActivity.learnerId, learnerId));
    await tx.delete(profileSignals).where(eq(profileSignals.learnerId, learnerId));
  });
}
