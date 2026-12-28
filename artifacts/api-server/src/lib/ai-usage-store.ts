import { and, count, countDistinct, desc, eq, gte, inArray, isNull, lt, max, or, sql, sum, type SQL } from "drizzle-orm";
import { aiUsage, db } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import type { EventHandler } from "./kafka/consumer";
import { reportPeriod } from "./ai-usage";
import { rpc } from "./rpc/client";

/** Consumer group "ai-usage": one row per ai.usage_recorded event, from any service that called the AI. */
export const handleAiUsage: EventHandler = async (event, tx) => {
  const payload = event.payload as { area?: string; provider?: string; model?: string; inputTokens?: number; outputTokens?: number };
  await tx.insert(aiUsage).values({
    eventId: event.eventId,
    userId: event.learnerId,
    area: String(payload.area || "unknown").slice(0, 60),
    service: event.producer,
    provider: String(payload.provider || "unknown").slice(0, 40),
    model: String(payload.model || "unknown").slice(0, 120),
    inputTokens: Number(payload.inputTokens) || 0,
    outputTokens: Number(payload.outputTokens) || 0,
    occurredAt: event.occurredAt,
  }).onConflictDoNothing();
};

export const PLATFORM = "platform";
export const REPORT_DAYS = [7, 30, 90] as const;
const day = sql<string>`to_char(${aiUsage.occurredAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;
const tokens = sql<string>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}), 0)`;
const measures = {
  calls: count(),
  inputTokens: sql<string>`coalesce(${sum(aiUsage.inputTokens)}, 0)`,
  outputTokens: sql<string>`coalesce(${sum(aiUsage.outputTokens)}, 0)`,
};
type Measured = { calls: number | string; inputTokens: number | string; outputTokens: number | string };
const totals = (row: Measured | undefined) => ({
  calls: Number(row?.calls ?? 0), inputTokens: Number(row?.inputTokens ?? 0), outputTokens: Number(row?.outputTokens ?? 0),
});

/** Rows of one person ("platform": calls no person asked for), or every row. */
const whoIs = (userId?: string): SQL | undefined =>
  userId === undefined ? undefined : userId === PLATFORM ? isNull(aiUsage.userId) : eq(aiUsage.userId, userId);
const during = (from: Date, to: Date) => and(gte(aiUsage.occurredAt, from), lt(aiUsage.occurredAt, to));

async function breakdown(where: SQL | undefined, keys: string[]) {
  const [daily, areas, models] = await Promise.all([
    db.select({ day, ...measures }).from(aiUsage).where(where).groupBy(day),
    db.select({ area: aiUsage.area, people: countDistinct(aiUsage.userId), ...measures }).from(aiUsage).where(where)
      .groupBy(aiUsage.area).orderBy(desc(tokens)),
    db.select({ provider: aiUsage.provider, model: aiUsage.model, ...measures }).from(aiUsage).where(where)
      .groupBy(aiUsage.provider, aiUsage.model).orderBy(desc(tokens)),
  ]);
  const byDay = new Map(daily.map((row) => [row.day, totals(row)]));
  return {
    daily: keys.map((key) => ({ day: key, ...(byDay.get(key) ?? totals(undefined)) })),
    areas: areas.map((row) => ({ area: row.area, people: Number(row.people), ...totals(row) })),
    models: models.map((row) => ({ provider: row.provider, model: row.model, ...totals(row) })),
  };
}

/** Names from Identity, which owns accounts; an erased account is simply missing. */
async function people(ids: string[]) {
  const found = new Map<string, identityV1.Learner>();
  for (let i = 0; i < ids.length; i += 1000) {
    const { learners } = await rpc("ai", "identity", identityV1.IdentityService).batchGetLearners({ learnerIds: ids.slice(i, i + 1000) });
    for (const learner of learners) found.set(learner.id, learner);
  }
  return found;
}

/** The platform-wide report for the Superadmin AI usage page. */
export async function usageReport(days: number) {
  const period = reportPeriod(days);
  const where = during(period.start, period.end);
  const [[current], [previous], [{ people: activePeople } = { people: 0 }], parts, top] = await Promise.all([
    db.select(measures).from(aiUsage).where(where),
    db.select(measures).from(aiUsage).where(during(period.previousStart, period.start)),
    db.select({ people: countDistinct(aiUsage.userId) }).from(aiUsage).where(where),
    breakdown(where, period.keys),
    db.select({ userId: aiUsage.userId, lastUsedAt: max(aiUsage.occurredAt), ...measures }).from(aiUsage).where(where)
      .groupBy(aiUsage.userId).orderBy(desc(tokens)).limit(200),
  ]);
  const ids = top.flatMap((row) => row.userId ? [row.userId] : []);
  const [names, areaRows] = await Promise.all([
    people(ids),
    // Only the listed people (at most 200), not every account that used AI in the period.
    db.select({ userId: aiUsage.userId, area: aiUsage.area, tokens }).from(aiUsage)
      .where(and(where, top.some((row) => !row.userId)
        ? or(isNull(aiUsage.userId), ids.length ? inArray(aiUsage.userId, ids) : undefined)
        : ids.length ? inArray(aiUsage.userId, ids) : sql`false`))
      .groupBy(aiUsage.userId, aiUsage.area),
  ]);
  const topArea = new Map<string, { area: string; tokens: number }>();
  for (const row of areaRows) {
    const key = row.userId ?? PLATFORM;
    if (Number(row.tokens) > (topArea.get(key)?.tokens ?? -1)) topArea.set(key, { area: row.area, tokens: Number(row.tokens) });
  }
  return {
    days, from: period.from, to: period.to, totals: totals(current), previous: totals(previous), people: Number(activePeople), ...parts,
    users: top.map((row) => {
      const id = row.userId ?? PLATFORM;
      const person = row.userId ? names.get(row.userId) : undefined;
      return {
        userId: id, name: person?.name ?? "", email: person?.email ?? "", role: person?.role ?? "",
        topArea: topArea.get(id)?.area ?? "", lastUsedAt: (row.lastUsedAt ?? new Date(0)).toISOString(), ...totals(row),
      };
    }),
  };
}

/** One person's report ("platform" for calls no person asked for), with their most recent calls. */
export async function personReport(userId: string, days: number) {
  const period = reportPeriod(days);
  const where = and(whoIs(userId), during(period.start, period.end));
  const [[current], parts, recent, found] = await Promise.all([
    db.select(measures).from(aiUsage).where(where),
    breakdown(where, period.keys),
    db.select().from(aiUsage).where(where).orderBy(desc(aiUsage.occurredAt)).limit(100),
    userId === PLATFORM ? Promise.resolve(new Map<string, identityV1.Learner>()) : people([userId]),
  ]);
  const person = found.get(userId);
  return {
    userId, name: person?.name ?? "", email: person?.email ?? "", role: person?.role ?? "", college: person?.college ?? "",
    days, from: period.from, to: period.to, totals: totals(current), ...parts,
    recent: recent.map((row) => ({
      id: row.eventId, occurredAt: row.occurredAt.toISOString(), area: row.area, provider: row.provider, model: row.model,
      inputTokens: row.inputTokens, outputTokens: row.outputTokens,
    })),
  };
}
