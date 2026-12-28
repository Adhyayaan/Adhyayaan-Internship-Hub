import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { sharedStore } from "../lib/shared-limits";
import { and, avg, count, countDistinct, desc, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db, enrollments, internshipGuides, learningLearnerDirectory, practiceAttempts, studyProgress, studyTeaching, workLogNotes, workLogs } from "@workspace/db";
import {
  GetGuideDashboardQueryParams, GetGuideDashboardResponse, ListGuideLogbookQueryParams, ListGuideLogbookResponse,
  GetGuideLearningReportParams, GetGuideLearningReportResponse,
  CreateGuideLogNoteParams, CreateGuideLogNoteBody, CreateGuideLogNoteResponse,
  DeleteGuideLogNoteParams, DeleteGuideLogNoteResponse,
} from "@workspace/api-zod";
import { requireGuide } from "../lib/auth";
import { reportSummariesForUsers, savedReport } from "../lib/assessment";
import { enrollmentViews, notesForLogs, type LogNoteView } from "../lib/learning";
import { cleanLogNote, LOG_NOTES_PER_ENTRY, logNoteDedupeKey, logNoteNotification } from "../lib/logbook-note-rules";
import { requestNotification, withdrawNotification } from "../lib/notify";
import { courses, findCourse } from "../lib/catalog";

const router: IRouter = Router();
const noteLimit = rateLimit({ store: sharedStore("guide-note"), windowMs: 60_000, limit: 10, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Please wait a minute before adding another note." } });

/** Learners or log entries per page on the guide pages. */
const GUIDE_PAGE = 20;

router.get("/guide/dashboard", requireGuide, async (req, res): Promise<void> => {
  const query = GetGuideDashboardQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose a supported internship." }); return; }
  const [guide] = await db.select({ supportedCourseIds: internshipGuides.supportedCourseIds })
    .from(internshipGuides).where(eq(internshipGuides.userId, req.learner!.id)).limit(1);
  if (!guide) { res.status(403).json({ error: "Your guide account is not set up yet." }); return; }

  const supportedCourseIds = Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : [];
  const selectedCourseId = query.data.courseId ?? null;
  const allAssignments = await db.select().from(enrollments)
    .where(eq(enrollments.guideId, req.learner!.id))
    .orderBy(desc(enrollments.createdAt));
  const courseCoverage = new Set([...supportedCourseIds, ...allAssignments.map((row) => row.courseId)]);
  const supportedCourses = courses.filter((course) => courseCoverage.has(course.id));
  if (selectedCourseId && !courseCoverage.has(selectedCourseId)) {
    res.status(400).json({ error: "That internship is not in your guide coverage." }); return;
  }

  let assignments = selectedCourseId
    ? allAssignments.filter((row) => row.courseId === selectedCourseId)
    : allAssignments;
  // With page: one page of learners (by name, optionally searched) and only their records below.
  let paging: { page: number; pageSize: number; total: number } | undefined;
  if (query.data.page) {
    const { page } = query.data;
    const term = (query.data.search ?? "").trim().replace(/[\\%_]/g, "\\$&");
    const mine = and(
      eq(enrollments.guideId, req.learner!.id),
      selectedCourseId ? eq(enrollments.courseId, selectedCourseId) : undefined,
      term ? or(ilike(learningLearnerDirectory.name, `%${term}%`), ilike(learningLearnerDirectory.email, `%${term}%`)) : undefined,
    );
    const [[counted], rows] = await Promise.all([
      db.select({ total: countDistinct(learningLearnerDirectory.id) }).from(enrollments)
        .innerJoin(learningLearnerDirectory, eq(learningLearnerDirectory.id, enrollments.userId)).where(mine),
      db.selectDistinct({ id: learningLearnerDirectory.id, name: learningLearnerDirectory.name }).from(enrollments)
        .innerJoin(learningLearnerDirectory, eq(learningLearnerDirectory.id, enrollments.userId)).where(mine)
        .orderBy(learningLearnerDirectory.name, learningLearnerDirectory.id)
        .limit(GUIDE_PAGE).offset((page - 1) * GUIDE_PAGE),
    ]);
    const onPage = new Set(rows.map((row) => row.id));
    assignments = assignments.filter((row) => onPage.has(row.userId));
    paging = { page, pageSize: GUIDE_PAGE, total: counted?.total ?? 0 };
  }
  const learnerIds = [...new Set(assignments.map((row) => row.userId))];
  if (!assignments.length) {
    res.set("Cache-Control", "private, no-store");
    res.json(GetGuideDashboardResponse.parse({
      supportedCourses: supportedCourses.map(({ id, title }) => ({ id, title })),
      selectedCourseId, learnerCount: paging?.total ?? 0, learners: [], ...paging,
    }));
    return;
  }

  const assignmentIds = assignments.map((row) => row.id);
  const [learnerRows, logs, practices, reading, checks, reportRows] = await Promise.all([
    db.select({
      id: learningLearnerDirectory.id, name: learningLearnerDirectory.name, email: learningLearnerDirectory.email,
      college: learningLearnerDirectory.college, discipline: learningLearnerDirectory.discipline,
    }).from(learningLearnerDirectory).where(inArray(learningLearnerDirectory.id, learnerIds)),
    db.select({
      id: workLogs.id, enrollmentId: workLogs.enrollmentId, date: workLogs.date,
      hours: workLogs.hours, activity: workLogs.activity, learning: workLogs.learning,
    }).from(workLogs)
      .where(inArray(workLogs.enrollmentId, assignmentIds)),
    db.select({
      userId: practiceAttempts.userId, courseId: practiceAttempts.courseId,
      total: count(),
      average: avg(sql`100.0 * ${practiceAttempts.score} / nullif(jsonb_array_length(${practiceAttempts.questions}), 0)`),
    }).from(practiceAttempts)
      .where(and(inArray(practiceAttempts.userId, learnerIds), isNotNull(practiceAttempts.score)))
      .groupBy(practiceAttempts.userId, practiceAttempts.courseId),
    db.select({
      userId: studyProgress.userId, courseId: studyProgress.courseId, total: count(),
    }).from(studyProgress)
      .where(and(inArray(studyProgress.userId, learnerIds), eq(studyProgress.read, true)))
      .groupBy(studyProgress.userId, studyProgress.courseId),
    db.select({
      userId: studyTeaching.userId,
      courseId: studyTeaching.courseId,
      total: count(),
      secure: sql<number>`count(*) filter (where ${studyTeaching.verdict} = 'secure')`.mapWith(Number),
    }).from(studyTeaching)
      .where(inArray(studyTeaching.userId, learnerIds))
      .groupBy(studyTeaching.userId, studyTeaching.courseId),
    reportSummariesForUsers(learnerIds),
  ]);
  const [pacedAssignments, logNotes] = await Promise.all([enrollmentViews(assignments, logs), notesForLogs(logs.map((log) => log.id))]);
  const learnerMap = new Map(learnerRows.map((row) => [row.id, {
    ...row,
    reports: [] as { id: string; version: number; completedAt: string }[],
    courses: [] as {
      enrollmentId: string; courseId: string; courseTitle: string; hours: number;
      completedModules: number; totalModules: number; loggedHours: number; status: string;
      pacing: (typeof pacedAssignments)[number]["pacing"];
      practiceCount: number; practiceAverage: number | null; lessonsRead: number;
      studyChecks: number; secureChecks: number;
      practicalLogs: { id: string; date: string; hours: number; activity: string; learning: string; notes: LogNoteView[] }[];
      projectUrl: string;
      reflection: string;
      portfolioFiles: (typeof pacedAssignments)[number]["portfolioFiles"];
    }[],
  }]));
  for (const report of reportRows) learnerMap.get(report.userId)?.reports.push({
    id: report.id, version: report.version, completedAt: report.completedAt,
  });
  const metricKey = (userId: string, courseId: string) => `${userId}\u0000${courseId}`;
  const practiceMap = new Map(practices.map((row) => [metricKey(row.userId, row.courseId), row]));
  const readingMap = new Map(reading.map((row) => [metricKey(row.userId, row.courseId), row.total]));
  const checksMap = new Map(checks.map((row) => [metricKey(row.userId, row.courseId), row]));

  for (let index = 0; index < assignments.length; index++) {
    const enrollment = assignments[index]!;
    const view = pacedAssignments[index]!;
    const course = findCourse(enrollment.courseId);
    const learner = learnerMap.get(enrollment.userId);
    if (!course || !learner) continue;
    const key = metricKey(enrollment.userId, enrollment.courseId);
    const practice = practiceMap.get(key);
    const teaching = checksMap.get(key);
    learner.courses.push({
      enrollmentId: enrollment.id,
      courseId: enrollment.courseId,
      courseTitle: course.title,
      hours: enrollment.hours,
      completedModules: enrollment.completedModules.length,
      totalModules: view.pacing.moduleSchedule.length,
      loggedHours: logs.filter((log) => log.enrollmentId === enrollment.id).reduce((total, log) => total + log.hours, 0),
      status: enrollment.status,
      pacing: view.pacing,
      practiceCount: practice?.total ?? 0,
      practiceAverage: practice?.average == null ? null : Number(practice.average),
      lessonsRead: readingMap.get(key) ?? 0,
      studyChecks: teaching?.total ?? 0,
      secureChecks: teaching?.secure ?? 0,
      practicalLogs: logs.filter((log) => log.enrollmentId === enrollment.id)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map(({ id, date, hours, activity, learning }) => ({ id, date, hours, activity, learning, notes: logNotes.get(id) ?? [] })),
      projectUrl: enrollment.projectUrl,
      reflection: enrollment.reflection,
      portfolioFiles: view.portfolioFiles,
    });
  }

  const result = [...learnerMap.values()].sort((a, b) => a.name.localeCompare(b.name));
  res.set("Cache-Control", "private, no-store");
  res.json(GetGuideDashboardResponse.parse({
    supportedCourses: supportedCourses.map(({ id, title }) => ({ id, title })),
    selectedCourseId,
    learnerCount: paging?.total ?? result.length,
    learners: result,
    ...paging,
  }));
});

router.get("/guide/logbook", requireGuide, async (req, res): Promise<void> => {
  const query = ListGuideLogbookQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose a supported internship." }); return; }
  const page = query.data.page ?? 1;
  const guideId = req.learner!.id;
  const [guide] = await db.select({ supportedCourseIds: internshipGuides.supportedCourseIds })
    .from(internshipGuides).where(eq(internshipGuides.userId, guideId)).limit(1);
  if (!guide) { res.status(403).json({ error: "Your guide account is not set up yet." }); return; }
  const assigned = await db.selectDistinct({ courseId: enrollments.courseId }).from(enrollments).where(eq(enrollments.guideId, guideId));
  const coverage = new Set([...(Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : []), ...assigned.map((row) => row.courseId)]);
  const courseId = query.data.courseId ?? null;
  if (courseId && !coverage.has(courseId)) { res.status(400).json({ error: "That internship is not in your guide coverage." }); return; }
  const term = (query.data.search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const mine = and(
    eq(enrollments.guideId, guideId),
    courseId ? eq(enrollments.courseId, courseId) : undefined,
    term ? or(...[learningLearnerDirectory.name, learningLearnerDirectory.email, learningLearnerDirectory.college, workLogs.activity, workLogs.learning]
      .map((column) => ilike(column, `%${term}%`))) : undefined,
  );
  const from = () => db.select().from(workLogs)
    .innerJoin(enrollments, eq(enrollments.id, workLogs.enrollmentId))
    .innerJoin(learningLearnerDirectory, eq(learningLearnerDirectory.id, enrollments.userId));
  const [[counted], rows] = await Promise.all([
    db.select({ total: count(), learners: countDistinct(enrollments.userId), hours: sql<string>`coalesce(sum(${workLogs.hours}), 0)` }).from(workLogs)
      .innerJoin(enrollments, eq(enrollments.id, workLogs.enrollmentId))
      .innerJoin(learningLearnerDirectory, eq(learningLearnerDirectory.id, enrollments.userId)).where(mine),
    from().where(mine).orderBy(desc(workLogs.date), desc(workLogs.id))
      .limit(GUIDE_PAGE).offset((page - 1) * GUIDE_PAGE),
  ]);
  const notes = await notesForLogs(rows.map((row) => row.learning_work_logs.id));
  res.set("Cache-Control", "private, no-store");
  res.json(ListGuideLogbookResponse.parse({
    supportedCourses: courses.filter((course) => coverage.has(course.id)).map(({ id, title }) => ({ id, title })),
    page, pageSize: GUIDE_PAGE, total: counted?.total ?? 0,
    learnerCount: counted?.learners ?? 0, totalHours: Number(counted?.hours ?? 0),
    entries: rows.map(({ learning_work_logs: log, learning_enrollments: enrollment, learning_learner_directory: learner }) => ({
      id: log.id, date: log.date, hours: log.hours, activity: log.activity, learning: log.learning, notes: notes.get(log.id) ?? [],
      learnerId: learner.id, learnerName: learner.name, email: learner.email, college: learner.college, discipline: learner.discipline, enrollmentId: enrollment.id, courseId: enrollment.courseId,
      courseTitle: findCourse(enrollment.courseId)?.title ?? `Archived course ${enrollment.courseId}`,
    })),
  }));
});


router.post("/guide/logs/:id/notes", requireGuide, noteLimit, async (req, res): Promise<void> => {
  const params = CreateGuideLogNoteParams.safeParse(req.params);
  const body = CreateGuideLogNoteBody.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Write a note of up to 500 characters." }); return; }
  const cleaned = cleanLogNote(body.data.body);
  if (!cleaned.ok) { res.status(400).json({ error: cleaned.error }); return; }
  const guide = req.learner!;
  const found = await assignedLog(params.data.id, guide.id);
  if (!found) { res.status(404).json({ error: "This entry is not from a learner assigned to you." }); return; }

  let created: typeof workLogNotes.$inferSelect | undefined;
  await db.transaction(async (tx) => {
    // One writer per entry at a time, so the per-entry limit holds.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"log-note:" + found.log.id}))`);
    const [{ total }] = await tx.select({ total: count() }).from(workLogNotes).where(eq(workLogNotes.logId, found.log.id));
    if (total >= LOG_NOTES_PER_ENTRY) return;
    [created] = await tx.insert(workLogNotes).values({ id: randomUUID(), logId: found.log.id, authorId: guide.id, body: cleaned.body }).returning();
  });
  if (!created) { res.status(400).json({ error: `An entry can have at most ${LOG_NOTES_PER_ENTRY} notes. Use the conversation for longer discussion.` }); return; }

  const copy = logNoteNotification(guide.name, findCourse(found.courseId)?.title ?? "Your internship", found.log.date, created.body);
  void requestNotification("learning", {
    recipientId: found.log.userId,
    actorId: guide.id,
    type: "logbook_note",
    ...copy,
    href: `/logbook?entry=${encodeURIComponent(found.log.id)}`,
    dedupeKey: logNoteDedupeKey(created.id),
  });
  res.status(201).json(CreateGuideLogNoteResponse.parse({
    id: created.id, body: created.body, createdAt: created.createdAt, authorId: guide.id, authorName: guide.name,
  }));
});

router.delete("/guide/logs/:id/notes/:noteId", requireGuide, async (req, res): Promise<void> => {
  const params = DeleteGuideLogNoteParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid note." }); return; }
  const found = await assignedLog(params.data.id, req.learner!.id);
  if (!found) { res.status(404).json({ error: "Note not found." }); return; }
  const [deleted] = await db.delete(workLogNotes).where(and(
    eq(workLogNotes.id, params.data.noteId), eq(workLogNotes.logId, found.log.id), eq(workLogNotes.authorId, req.learner!.id),
  )).returning({ id: workLogNotes.id });
  if (!deleted) { res.status(404).json({ error: "Note not found." }); return; }
  // The learner's inbox should not keep the text of a note that no longer exists.
  await withdrawNotification("learning", found.log.userId, `logbook-note:${deleted.id}`);
  res.json(DeleteGuideLogNoteResponse.parse({ success: true }));
});

/** The logbook entry, if its learner is currently assigned to this guide. */
async function assignedLog(logId: string, guideId: string) {
  const [row] = await db.select({ log: workLogs, courseId: enrollments.courseId })
    .from(workLogs).innerJoin(enrollments, eq(enrollments.id, workLogs.enrollmentId))
    .where(and(eq(workLogs.id, logId), eq(enrollments.guideId, guideId))).limit(1);
  return row ?? null;
}

export default router;
