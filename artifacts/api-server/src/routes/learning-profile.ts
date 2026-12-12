import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db, enrollments, learners, learningProfileAttempts, learningProfiles } from "@workspace/db";
import {
  GetLearnerProfileSummaryResponse, GetProfileCourseMatchesResponse, GetLearningProfileReportResponse, GetLearningProfileResponse, SaveLearningProfileConsentBody,
  SaveLearningProfileContextBody, SaveLearningProfileFeedbackBody, SaveLearningProfileResponsesBody, SaveLearningProfileResponsesParams,
  SkipLearningProfileResponse, StartLearningProfileSittingResponse, SubmitLearningProfileAttemptParams,
} from "@workspace/api-zod";
import { publicUser, requireLearner, requireStudent, skipAssessmentForSession } from "../lib/auth";
import { bankVersion, partsForSitting, scaleTitles, type ScaleId } from "../data/learning-profile-v1";
import {
  assessQuality, attemptOrder, knownItem, scoreInterests, scoreReasoning, scoreScales, scoreScenarios, sittingComplete, validValue,
  type ProfileResponse, type Quality,
} from "../lib/learning-profile-score";
import {
  CONSENT_VERSION, SITTING_TWO_DUE_DAYS, attemptView, canRetake, deriveFromProfile, isLang, latestCompleted, learnerSummary,
  loadProfile, mergeResponses, openAttempt, profileCourseMatches, profileReport, profileState,
} from "../lib/learning-profile";

const router: IRouter = Router();
const lockLearner = (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string) =>
  tx.select({ id: learners.id }).from(learners).where(eq(learners.id, userId)).for("update");

// Guides and admins read a support summary; registered before the student-only gate below.
router.get("/learning-profile/learners/:id", requireLearner, async (req, res): Promise<void> => {
  const viewer = req.learner!;
  const learnerId = String(req.params.id ?? "");
  if (viewer.role === "guide") {
    const [link] = await db.select({ id: enrollments.id }).from(enrollments)
      .where(and(eq(enrollments.userId, learnerId), eq(enrollments.guideId, viewer.id))).limit(1);
    if (!link) { res.status(403).json({ error: "Only this learner's guide can view their profile." }); return; }
  } else if (viewer.role !== "admin" && viewer.role !== "superadmin") {
    res.status(403).json({ error: "Only the learner's guide or an admin can view this." }); return;
  }
  const summary = await learnerSummary(learnerId);
  if (!summary) { res.status(404).json({ error: "This learner has not completed their learning profile yet." }); return; }
  res.json(GetLearnerProfileSummaryResponse.parse(summary));
});

router.use("/learning-profile", requireStudent);

router.get("/learning-profile", async (req, res): Promise<void> => {
  res.json(GetLearningProfileResponse.parse(await profileState(req.learner!)));
});

router.get("/learning-profile/recommendations", async (req, res): Promise<void> => {
  const joined = (await db.select({ courseId: enrollments.courseId }).from(enrollments).where(eq(enrollments.userId, req.learner!.id))).map((r) => r.courseId);
  res.json(GetProfileCourseMatchesResponse.parse(await profileCourseMatches(req.learner!, joined)));
});

router.post("/learning-profile/skip", async (req, res): Promise<void> => {
  await skipAssessmentForSession(req);
  res.json(SkipLearningProfileResponse.parse({ user: publicUser(req.learner!) }));
});

router.post("/learning-profile/consent", async (req, res): Promise<void> => {
  const input = SaveLearningProfileConsentBody.safeParse(req.body);
  if (!input.success || input.data.consentVersion !== CONSENT_VERSION) {
    res.status(400).json({ error: "Please reload the page and read the latest consent text." }); return;
  }
  const userId = req.learner!.id;
  const now = new Date();
  const { language } = input.data;
  await db.insert(learningProfiles)
    .values({ userId, bankVersion, language, consentVersion: CONSENT_VERSION, consentedAt: now })
    .onConflictDoUpdate({ target: learningProfiles.userId, set: { language, consentVersion: CONSENT_VERSION, consentedAt: now, updatedAt: now } });
  await db.update(learningProfileAttempts).set({ language })
    .where(and(eq(learningProfileAttempts.userId, userId), isNull(learningProfileAttempts.completedAt)));
  res.json(GetLearningProfileResponse.parse(await profileState(req.learner!)));
});

router.put("/learning-profile/context", async (req, res): Promise<void> => {
  const input = SaveLearningProfileContextBody.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Answer each question to continue." }); return; }
  const userId = req.learner!.id;
  const profile = await loadProfile(db, userId);
  if (!profile?.consentedAt) { res.status(409).json({ code: "CONSENT_REQUIRED", error: "Give your consent first." }); return; }
  const next = { ...profile, context: input.data };
  // Derived guidance only changes once there are scores to combine with the new context.
  const full = profile.coreCompletedAt ? await latestCompleted(db, userId, 2) : null;
  const derived = profile.coreCompletedAt ? deriveFromProfile(next, (full?.quality as Quality | null)?.level === "retake") : null;
  await db.update(learningProfiles).set({
    context: input.data, updatedAt: new Date(),
    ...(derived ? { aiProfile: derived.aiProfile, guideSummary: derived.guideSummary } : {}),
  }).where(eq(learningProfiles.userId, userId));
  res.json(GetLearningProfileResponse.parse(await profileState(req.learner!)));
});

router.post("/learning-profile/sittings/:sitting/start", async (req, res): Promise<void> => {
  const sitting = Number(req.params.sitting);
  if (sitting !== 1 && sitting !== 2) { res.status(404).json({ error: "Sitting not found." }); return; }
  const userId = req.learner!.id;
  const result = await db.transaction(async (tx) => {
    await lockLearner(tx, userId);
    const profile = await loadProfile(tx, userId);
    if (!profile?.consentedAt) return { error: { code: "CONSENT_REQUIRED", error: "Give your consent first." } };
    if (!Object.keys(profile.context ?? {}).length) return { error: { code: "CONTEXT_REQUIRED", error: "Tell us a little about yourself first." } };
    if (sitting === 2 && !profile.coreCompletedAt) return { error: { code: "SITTING_ONE_REQUIRED", error: "Finish part one first." } };
    const lang = isLang(profile.language) ? profile.language : "en";
    const open = await openAttempt(tx, userId, sitting);
    if (open) return { attempt: open, lang };
    const done = await latestCompleted(tx, userId, sitting);
    if (done && !canRetake(done)) return { error: { code: "SITTING_DONE", error: "You have already finished this part." } };
    const id = randomUUID();
    const [created] = await tx.insert(learningProfileAttempts)
      .values({ id, userId, bankVersion, sitting, language: lang, itemOrder: attemptOrder(sitting, id) as never })
      .returning();
    return { attempt: created!, lang };
  });
  if ("error" in result) { res.status(409).json(result.error); return; }
  res.json(StartLearningProfileSittingResponse.parse(attemptView(result.attempt!, result.lang!)));
});

router.patch("/learning-profile/attempts/:id", async (req, res): Promise<void> => {
  const params = SaveLearningProfileResponsesParams.safeParse(req.params);
  const input = SaveLearningProfileResponsesBody.safeParse(req.body);
  if (!params.success || !input.success) { res.status(400).json({ error: "Those answers could not be saved." }); return; }
  const userId = req.learner!.id;
  const where = and(eq(learningProfileAttempts.id, params.data.id), eq(learningProfileAttempts.userId, userId));
  const result = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(learningProfileAttempts).where(where).for("update");
    if (!row) return { status: 404 as const, body: { error: "Test not found." } };
    if (row.completedAt) return { status: 409 as const, body: { error: "You have already submitted this part." } };
    const sitting = row.sitting as 1 | 2;
    for (const r of input.data.responses) {
      const item = knownItem(sitting, r.itemId);
      if (!item || !validValue(item, r.value)) return { status: 400 as const, body: { error: "Those answers could not be saved." } };
    }
    const responses = mergeResponses(row.responses, input.data.responses as ProfileResponse[]);
    await tx.update(learningProfileAttempts).set({ responses, updatedAt: new Date() }).where(where);
    const total = partsForSitting(sitting).reduce((n, p) => n + p.items.length, 0);
    return { status: 200 as const, body: { answered: responses.length, total } };
  });
  res.status(result.status).json(result.body);
});

router.post("/learning-profile/attempts/:id/submit", async (req, res): Promise<void> => {
  const params = SubmitLearningProfileAttemptParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Test not found." }); return; }
  const userId = req.learner!.id;
  const where = and(eq(learningProfileAttempts.id, params.data.id), eq(learningProfileAttempts.userId, userId));
  const result = await db.transaction(async (tx) => {
    await lockLearner(tx, userId);
    const [row] = await tx.select().from(learningProfileAttempts).where(where).for("update");
    if (!row) return { status: 404 as const, body: { error: "Test not found." } };
    if (row.completedAt) return { status: 200 as const };
    const sitting = row.sitting as 1 | 2;
    const responses = row.responses as ProfileResponse[];
    if (!sittingComplete(sitting, responses)) {
      const total = partsForSitting(sitting).reduce((n, p) => n + p.items.length, 0);
      return { status: 400 as const, body: { code: "INCOMPLETE", error: "Answer every statement before you finish.", missing: total - responses.length } };
    }
    const now = new Date();
    const quality: Quality = assessQuality(sitting, responses, row.itemOrder as unknown as Record<string, string[]>);
    const profile = (await loadProfile(tx, userId))!;
    const scored = sitting === 1
      ? { scales: scoreScales(responses) }
      : { reasoning: scoreReasoning(responses), interests: scoreInterests(responses), scenarios: scoreScenarios(responses) };
    const otherDone = await latestCompleted(tx, userId, sitting === 1 ? 2 : 1);
    const next = { ...profile, ...scored };
    const otherLevel = (otherDone?.quality as Quality | null)?.level ?? null;
    const coreLevel = sitting === 1 ? quality.level : otherLevel;
    const fullLevel = sitting === 2 ? quality.level : otherLevel;
    // Rushed part 2 answers stay in the report but are left out of the guidance AI and guides use.
    const derived = deriveFromProfile(next, fullLevel === "retake");
    await tx.update(learningProfileAttempts).set({ completedAt: now, updatedAt: now, result: scored, quality }).where(where);
    await tx.update(learningProfiles).set({
      ...scored, ...derived, bankVersion, updatedAt: now,
      // Part 1 quality decides whether AI features use the profile at all.
      quality: coreLevel,
      ...(sitting === 1
        ? { coreCompletedAt: now, dueAt: profile.fullCompletedAt ? null : profile.dueAt ?? new Date(now.getTime() + SITTING_TWO_DUE_DAYS * 86_400_000) }
        : { fullCompletedAt: now, dueAt: null }),
    }).where(eq(learningProfiles.userId, userId));
    // Sitting 1 is enough to use the platform, so it satisfies the existing assessment gate.
    if (sitting === 1) {
      await tx.update(learners).set({ assessmentCompletedAt: now }).where(eq(learners.id, userId));
    }
    return { status: 200 as const };
  });
  if (result.status !== 200) { res.status(result.status).json(result.body); return; }
  res.json(GetLearningProfileReportResponse.parse(await profileReport(userId)));
});

router.post("/learning-profile/feedback", async (req, res): Promise<void> => {
  const input = SaveLearningProfileFeedbackBody.safeParse(req.body);
  if (!input.success || !(input.data.insight in scaleTitles)) { res.status(400).json({ error: "Choose an answer." }); return; }
  const userId = req.learner!.id;
  const profile = await loadProfile(db, userId);
  if (!profile?.coreCompletedAt) { res.status(404).json({ error: "Finish part one first." }); return; }
  const feedback = { ...(profile.feedback as Record<string, number>), [input.data.insight as ScaleId]: input.data.fit };
  await db.update(learningProfiles).set({ feedback, updatedAt: new Date() }).where(eq(learningProfiles.userId, userId));
  res.json(GetLearningProfileReportResponse.parse(await profileReport(userId)));
});

router.get("/learning-profile/report", async (req, res): Promise<void> => {
  const report = await profileReport(req.learner!.id);
  if (!report) { res.status(404).json({ error: "Finish part one to see your profile." }); return; }
  res.json(GetLearningProfileReportResponse.parse(report));
});

export default router;
