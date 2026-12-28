import { Code, ConnectError } from "@connectrpc/connect";
import { create } from "@bufbuild/protobuf";
import { and, desc, eq, gt, inArray, isNotNull, isNull, ne, sum, type SQL } from "drizzle-orm";
import { assessmentAttempts, db, enrollments, studyProgress, studyTeaching, workLogs, type LearningEnrollment } from "@workspace/db";
import { learningV1 } from "@workspace/contracts";
import { listGuidePools, releaseGuide, setGuidePool, type GuidePoolRow } from "../lib/guide-pool";
import { defineRpc } from "../lib/rpc/define";

export const learningRpc = defineRpc({
  owner: "learning",
  service: learningV1.AssignmentService,
  callers: {
    // Every service that lets a guide see a learner's data asks here, every time.
    isAssigned: ["profile", "projects", "communication", "ai", "courses"],
  },
  impl: {
    async isAssigned({ guideId, learnerId }) {
      if (!guideId || !learnerId) return { assigned: false };
      const [row] = await db.select({ id: enrollments.id }).from(enrollments)
        .where(and(eq(enrollments.guideId, guideId), eq(enrollments.userId, learnerId))).limit(1);
      return { assigned: !!row };
    },
  },
});

export function enrollmentToWire(row: LearningEnrollment) {
  return create(learningV1.EnrollmentSchema, {
    id: row.id, learnerId: row.userId, courseId: row.courseId, guideId: row.guideId ?? "", status: row.status, hours: row.hours,
    createdAt: row.createdAt.toISOString(), version: BigInt(row.version),
    guideAssignedAt: row.guideId ? row.mentorshipGuideAssignedAt?.toISOString() ?? "" : "",
    mentorshipKeyEpoch: row.mentorshipKeyEpoch,
  });
}

const MAX_LIST = 5_000;

export const enrollmentRpc = defineRpc({
  owner: "learning",
  service: learningV1.EnrollmentService,
  callers: {
    // Projections of enrolments (Profile, Identity, Communication, Projects) seed from the snapshot.
    snapshotEnrollments: ["profile", "identity", "communication", "projects"],
    listEnrollments: ["identity", "profile", "communication", "projects", "ai", "courses", "reels"],
  },
  impl: {
    async *snapshotEnrollments({ pageSize }) {
      const size = Math.min(Math.max(pageSize || 500, 1), 2000);
      let after = "";
      for (;;) {
        const rows = await db.select().from(enrollments).where(after ? gt(enrollments.id, after) : undefined).orderBy(enrollments.id).limit(size);
        if (!rows.length) return;
        yield { enrollments: rows.map(enrollmentToWire) };
        after = rows[rows.length - 1]!.id;
        if (rows.length < size) return;
      }
    },
    async listEnrollments(request) {
      const filters: SQL[] = [];
      if (request.learnerIds.length) filters.push(inArray(enrollments.userId, request.learnerIds));
      if (request.enrollmentIds.length) filters.push(inArray(enrollments.id, request.enrollmentIds));
      if (request.guideId) filters.push(eq(enrollments.guideId, request.guideId));
      if (request.courseId) filters.push(eq(enrollments.courseId, request.courseId));
      if (request.unassignedOnly) filters.push(isNull(enrollments.guideId));
      if (!filters.length && !request.unassignedOnly) throw new ConnectError("Give at least one filter.", Code.InvalidArgument);
      if (request.activeOnly) filters.push(ne(enrollments.status, "completed"));
      const limit = request.limit ? Math.min(request.limit, MAX_LIST) : 0;
      const rows = await db.select().from(enrollments).where(and(...filters)).orderBy(enrollments.createdAt).limit(limit || MAX_LIST + 1);
      if (!limit && rows.length > MAX_LIST) throw new ConnectError(`More than ${MAX_LIST} enrolments match; narrow the filter.`, Code.ResourceExhausted);
      return { enrollments: rows.map(enrollmentToWire) };
    },
  },
});

const poolToWire = (pool: GuidePoolRow) => create(learningV1.GuidePoolSchema, {
  guideId: pool.guideId, supportedCourseIds: pool.supportedCourseIds, availableForAssignments: pool.availableForAssignments,
  lastAssignedAt: pool.lastAssignedAt?.toISOString() ?? "",
});

export const guidePoolRpc = defineRpc({
  owner: "learning",
  service: learningV1.GuidePoolService,
  callers: {
    // Identity's guide pages (admin and Superadmin) show and change the pool.
    listGuidePools: ["identity", "courses"],
    setGuidePool: ["identity"],
    releaseGuide: ["identity"],
  },
  impl: {
    async listGuidePools({ guideIds }) {
      const { pools, workloads, demand } = await listGuidePools(guideIds);
      return { pools: pools.map(poolToWire), workloads, demand };
    },
    async setGuidePool(request) {
      if (!request.guideId) throw new ConnectError("Give guideId.", Code.InvalidArgument);
      const pool = await setGuidePool({
        guideId: request.guideId, create: request.create,
        supportedCourseIds: request.setCourses ? request.supportedCourseIds : undefined,
        availableForAssignments: request.setAvailable ? request.availableForAssignments : undefined,
      });
      return pool ? { found: true, pool: poolToWire(pool) } : { found: false };
    },
    async releaseGuide({ guideId, changeId }) {
      if (!guideId || !changeId) throw new ConnectError("Give guideId and changeId.", Code.InvalidArgument);
      const notices = await db.transaction((tx) => releaseGuide(tx, guideId, changeId));
      return { detachedEnrollments: notices.filter((notice) => notice.type === "guide_removed").length };
    },
  },
});

export const learnerRecordsRpc = defineRpc({
  owner: "learning",
  service: learningV1.LearnerRecordsService,
  callers: {
    // Profile shows a link to the older assessment report when there is one.
    hasAssessmentReport: ["profile"],
    // Courses shows the learner's reading progress and study checks inside the book.
    getStudyRecords: ["courses"],
    // The AI mentor pitches its help at the learner's practice level.
    getPracticeContext: ["ai"],
    // The Adhya agent's "my learning" and course search.
    listPathways: ["ai"],
  },
  impl: {
    async hasAssessmentReport({ learnerId }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      const [row] = await db.select({ id: assessmentAttempts.id }).from(assessmentAttempts)
        .where(and(eq(assessmentAttempts.userId, learnerId), isNotNull(assessmentAttempts.completedAt))).limit(1);
      return { hasReport: !!row };
    },
    async getStudyRecords({ learnerId, courseId }) {
      if (!learnerId || !courseId) throw new ConnectError("Give learnerId and courseId.", Code.InvalidArgument);
      const [progress, teaching] = await Promise.all([
        db.select().from(studyProgress).where(and(eq(studyProgress.userId, learnerId), eq(studyProgress.courseId, courseId))),
        db.select().from(studyTeaching).where(and(eq(studyTeaching.userId, learnerId), eq(studyTeaching.courseId, courseId)))
          .orderBy(desc(studyTeaching.createdAt)).limit(100),
      ]);
      return {
        progress: progress.map((row) => ({ lessonId: row.lessonId, read: row.read, bookmarked: row.bookmarked, updatedAt: row.updatedAt.toISOString() })),
        teaching: teaching.map(({ userId: _user, courseId: _course, createdAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString() })),
      };
    },
    async getPracticeContext({ learnerId, courseId }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      // Lazy: lib/adaptive reads the catalogue at import, and RPC modules load before content does.
      const { learnerProfile } = await import("../lib/adaptive");
      const context = await learnerProfile(learnerId, courseId || undefined);
      return { ...context, profilePrompt: context.profilePrompt ?? "" };
    },
    async listPathways({ learnerId }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      const [rows, logged] = await Promise.all([
        db.select().from(enrollments).where(eq(enrollments.userId, learnerId)).orderBy(desc(enrollments.createdAt)),
        db.select({ enrollmentId: workLogs.enrollmentId, total: sum(workLogs.hours) }).from(workLogs)
          .where(eq(workLogs.userId, learnerId)).groupBy(workLogs.enrollmentId),
      ]);
      const hours = new Map(logged.map((row) => [row.enrollmentId, Number(row.total ?? 0)]));
      return {
        pathways: rows.map((row) => ({
          enrollmentId: row.id, courseId: row.courseId, hours: row.hours, loggedHours: hours.get(row.id) ?? 0,
          modulesDone: row.completedModules.length, status: row.status,
        })),
      };
    },
  },
});
