import { randomUUID } from "node:crypto";
import { and, count, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db, enrollments, internshipGuides, learningLearnerDirectory } from "@workspace/db";
import { lockGuideAssignmentPool } from "./guide-assignment";
import { publishEnrollmentChange } from "./learning-events";
import { requestNotifications, type NotificationDraft } from "./notify";

/** Learning's assignment pool (learning_internship_guides). Identity decides who is a guide. */
export type GuidePoolRow = { guideId: string; supportedCourseIds: string[]; availableForAssignments: boolean; lastAssignedAt: Date | null };
export type CourseLoad = { courseId: string; enrollmentCount: number; activeEnrollmentCount: number; completedEnrollmentCount: number; activeLearnerCount: number };

const asList = (value: unknown) => Array.isArray(value) ? value as string[] : [];

export async function listGuidePools(guideIds: string[]) {
  const where = guideIds.length ? inArray(internshipGuides.userId, guideIds) : undefined;
  const pools = (await db.select().from(internshipGuides).where(where)).map((row): GuidePoolRow => ({
    guideId: row.userId, supportedCourseIds: asList(row.supportedCourseIds), availableForAssignments: row.availableForAssignments, lastAssignedAt: row.lastAssignedAt,
  }));
  const stats = {
    enrollmentCount: count(),
    activeEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
    completedEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} = 'completed')`.mapWith(Number),
    activeLearnerCount: sql<number>`count(distinct ${enrollments.userId}) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
  };
  const guideFilter = guideIds.length ? inArray(enrollments.guideId, guideIds) : isNotNull(enrollments.guideId);
  const [perCourse, totals, demand] = await Promise.all([
    db.select({ guideId: enrollments.guideId, courseId: enrollments.courseId, ...stats }).from(enrollments).where(guideFilter)
      .groupBy(enrollments.guideId, enrollments.courseId),
    db.select({ guideId: enrollments.guideId, ...stats }).from(enrollments).where(guideFilter).groupBy(enrollments.guideId),
    db.select({
      courseId: enrollments.courseId, active: count(),
      unassigned: sql<number>`count(*) filter (where ${enrollments.guideId} is null)`.mapWith(Number),
    }).from(enrollments).where(ne(enrollments.status, "completed")).groupBy(enrollments.courseId),
  ]);
  const workloads = new Map<string, { guideId: string; totals: CourseLoad; courses: CourseLoad[] }>();
  for (const row of totals) if (row.guideId) workloads.set(row.guideId, { guideId: row.guideId, totals: { ...row, courseId: "" }, courses: [] });
  for (const row of perCourse) if (row.guideId) workloads.get(row.guideId)?.courses.push(row);
  return { pools, workloads: [...workloads.values()], demand };
}

/** Changes a guide's coverage or availability; with create, adds them to the pool. */
export async function setGuidePool(input: { guideId: string; supportedCourseIds?: string[]; availableForAssignments?: boolean; create: boolean }) {
  return db.transaction(async (tx) => {
    await lockGuideAssignmentPool(tx);
    const set = {
      ...(input.supportedCourseIds !== undefined && { supportedCourseIds: [...new Set(input.supportedCourseIds)] }),
      ...(input.availableForAssignments !== undefined && { availableForAssignments: input.availableForAssignments }),
    };
    const [row] = input.create
      ? await tx.insert(internshipGuides).values({ userId: input.guideId, supportedCourseIds: [], availableForAssignments: true, ...set })
        .onConflictDoUpdate({ target: internshipGuides.userId, set: Object.keys(set).length ? set : { userId: input.guideId } }).returning()
      : Object.keys(set).length
        ? await tx.update(internshipGuides).set(set).where(eq(internshipGuides.userId, input.guideId)).returning()
        : await tx.select().from(internshipGuides).where(eq(internshipGuides.userId, input.guideId));
    return row ? { guideId: row.userId, supportedCourseIds: asList(row.supportedCourseIds), availableForAssignments: row.availableForAssignments, lastAssignedAt: row.lastAssignedAt } : null;
  });
}

/**
 * Someone stopped being a guide (Identity changed their role): take them out of the pool, detach their
 * active learners (who then need a new guide) and renew the conversation keys of every enrolment they
 * guided. Runs from the learner.changed consumer, so it happens once per change and survives restarts.
 */
export async function releaseGuide(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], guideId: string, changeId: string): Promise<NotificationDraft[]> {
  await lockGuideAssignmentPool(tx);
  const [pool] = await tx.delete(internshipGuides).where(eq(internshipGuides.userId, guideId)).returning();
  const guided = await tx.select({ id: enrollments.id, userId: enrollments.userId, courseId: enrollments.courseId, status: enrollments.status })
    .from(enrollments).where(eq(enrollments.guideId, guideId));
  const active = guided.filter((row) => row.status !== "completed");
  // Already released (the event after the direct call, or a later change to the same account): nothing to do.
  if (!pool && !active.length) return [];
  // Loaded here: the catalogue reads content at import, and this module loads with the gRPC services, before content.
  const { findCourse } = await import("./catalog");
  if (active.length) {
    await tx.update(enrollments).set({ guideId: null, mentorshipGuideAssignedAt: null, mentorshipKeyEpoch: randomUUID() })
      .where(and(eq(enrollments.guideId, guideId), ne(enrollments.status, "completed")));
  }
  await tx.update(enrollments).set({ mentorshipKeyEpoch: randomUUID() }).where(and(eq(enrollments.guideId, guideId), eq(enrollments.status, "completed")));
  for (const row of guided) await publishEnrollmentChange(tx, row.id);
  const notices: NotificationDraft[] = active.map((enrollment) => ({
    recipientId: enrollment.userId,
    type: "guide_removed",
    title: "Your Guide assignment changed",
    body: `Your previous Guide is no longer assigned to ${findCourse(enrollment.courseId)?.title ?? "your learning pathway"}. Check My learning for your current Guide status.`,
    href: "/my-learning",
    dedupeKey: `guide-removed:${changeId}:${enrollment.id}`,
  }));
  if (active.length) {
    const superadmins = await tx.select({ id: learningLearnerDirectory.id }).from(learningLearnerDirectory)
      .where(and(eq(learningLearnerDirectory.role, "superadmin"), eq(learningLearnerDirectory.erased, false)));
    notices.push(...superadmins.map(({ id }) => ({
      recipientId: id,
      type: "guide_assignment_attention",
      title: "Learners need a new Guide",
      body: `${active.length} learner${active.length === 1 ? "" : "s"} now need a Guide.`,
      href: "/superadmin/enrollments",
      dedupeKey: `guide-detach-review:${changeId}`,
    })));
  }
  await requestNotifications("learning", notices, tx);
  return notices;
}

/** Enrolments without a guide, newest first (admins assign them). */
export const unassignedEnrollments = () =>
  db.select().from(enrollments).where(isNull(enrollments.guideId)).orderBy(sql`${enrollments.createdAt} desc`);
