import { Code, ConnectError } from "@connectrpc/connect";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { db, learners, superadminRoleAudit } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import { CalendarNotConnectedError } from "../lib/google-calendar-errors";
import { recordAssessmentCompleted } from "../lib/identity/assessment-results";
import { calendarAccessToken } from "../lib/identity/google-account";
import { getLearnerForSessionDigest, markSessionAssessmentSkipped } from "../lib/identity/sessions";
import { learnerToWire } from "../lib/learner-wire";
import { defineRpc } from "../lib/rpc/define";
import { SERVICES } from "../services/registry";

const DIGEST = /^[0-9a-f]{64}$/;
const everyService = [...SERVICES];

export const identityRpc = defineRpc({
  owner: "identity",
  service: identityV1.IdentityService,
  callers: {
    // Communication re-checks long-lived WebSocket sessions.
    getSession: ["communication"],
    // Profile's learning profile offers "take the assessment later".
    markAssessmentSkipped: ["profile", "learning"],
    // Learning (the assessment) and Profile (part one of the learning profile) open the assessment gate.
    markAssessmentCompleted: ["learning", "profile"],
    batchGetLearners: everyService,
    getRole: everyService,
    snapshotLearners: everyService,
    // Learning's Superadmin analytics page lists recent role changes.
    listRoleChanges: ["learning"],
  },
  impl: {
    async getSession({ sessionDigest }) {
      if (!DIGEST.test(sessionDigest)) throw new ConnectError("Invalid session digest.", Code.InvalidArgument);
      const learner = await getLearnerForSessionDigest(sessionDigest);
      return learner ? { learner: learnerToWire(learner), assessmentSkipped: !learner.assessmentRequired } : {};
    },
    async markAssessmentSkipped({ sessionDigest }) {
      if (!DIGEST.test(sessionDigest)) throw new ConnectError("Invalid session digest.", Code.InvalidArgument);
      await markSessionAssessmentSkipped(sessionDigest);
      return {};
    },
    async markAssessmentCompleted({ learnerId, completedAt }) {
      const at = new Date(completedAt);
      if (!learnerId || Number.isNaN(at.getTime())) throw new ConnectError("Give learnerId and completedAt.", Code.InvalidArgument);
      await db.transaction((tx) => recordAssessmentCompleted(tx, learnerId, at));
      return {};
    },
    async batchGetLearners({ learnerIds }) {
      const ids = [...new Set(learnerIds)].filter(Boolean);
      if (ids.length > 1000) throw new ConnectError("At most 1000 ids per call.", Code.InvalidArgument);
      if (!ids.length) return { learners: [] };
      // An account being erased is gone as far as other services are concerned.
      const rows = await db.select().from(learners).where(and(inArray(learners.id, ids), isNull(learners.erasedAt)));
      return { learners: rows.map(learnerToWire) };
    },
    async getRole({ learnerId }) {
      const [row] = await db.select({ role: learners.role }).from(learners).where(and(eq(learners.id, learnerId), isNull(learners.erasedAt))).limit(1);
      return { role: row?.role ?? "" };
    },
    async *snapshotLearners({ pageSize }) {
      const size = Math.min(Math.max(pageSize || 500, 1), 2000);
      let after = "";
      for (;;) {
        const rows = await db.select().from(learners)
          .where(and(after ? gt(learners.id, after) : undefined, isNull(learners.erasedAt)))
          .orderBy(learners.id).limit(size);
        if (!rows.length) return;
        yield { learners: rows.map(learnerToWire) };
        after = rows[rows.length - 1]!.id;
        if (rows.length < size) return;
      }
    },
    async listRoleChanges({ limit }) {
      const rows = await db.select().from(superadminRoleAudit)
        .orderBy(desc(superadminRoleAudit.createdAt)).limit(Math.min(Math.max(limit || 12, 1), 100));
      const ids = [...new Set(rows.flatMap((row) => [row.actorId, row.targetId].filter((id): id is string => !!id)))];
      const names = new Map((ids.length ? await db.select({ id: learners.id, name: learners.name }).from(learners).where(inArray(learners.id, ids)) : [])
        .map((row) => [row.id, row.name]));
      return {
        changes: rows.map((row) => ({
          id: row.id, actorName: (row.actorId && names.get(row.actorId)) || "", targetName: (row.targetId && names.get(row.targetId)) || "",
          previousRole: row.previousRole, newRole: row.newRole, createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  },
});

export const calendarRpc = defineRpc({
  owner: "identity",
  service: identityV1.CalendarService,
  callers: {
    // Communication books mentorship calls on the guide's Google Calendar.
    getCalendarAccessToken: ["communication"],
  },
  impl: {
    async getCalendarAccessToken({ learnerId }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      try {
        return { connected: true, accessToken: await calendarAccessToken(learnerId) };
      } catch (error) {
        if (error instanceof CalendarNotConnectedError) return { connected: false, message: error.message };
        throw error;
      }
    },
  },
});
