import { Router, type IRouter, type Request, type Response } from "express";
import type { z } from "zod";
import { randomUUID } from "node:crypto";
import { ai, AI_MODEL } from "../lib/openrouter";
import { db, enrollments, practiceAttempts } from "@workspace/db";
import { emitEvent } from "../lib/events";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { AskAiBody, AskAiResponse, ListAiMessagesResponse, ListAiConversationsResponse, ListAiConversationMessagesResponse, StartPracticeBody, StartPracticeResponse, ListPracticeResponse, SubmitPracticeBody, SubmitPracticeParams, SubmitPracticeResponse } from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";
import { findCourse } from "../lib/catalog";
import { generateQuestions, learnerProfile, practiceView } from "../lib/adaptive";
import { aiLimit, oneAtATime } from "../lib/ai-guard";
import { plainLanguage } from "../lib/plain-language";
import { VISUAL_GUIDE } from "../lib/answer-visuals";

const router: IRouter = Router();
router.get("/practice", requireStudent, async (req, res): Promise<void> => {
  const rows = await db.select().from(practiceAttempts).where(eq(practiceAttempts.userId, req.learner!.id)).orderBy(desc(practiceAttempts.createdAt)).limit(50);
  res.json(ListPracticeResponse.parse(rows.map(practiceView)));
});
/** Earlier sets checked for repeats: at the 50-question maximum this is 2,000 questions. */
const PRACTICE_HISTORY_SETS = 40;
router.post("/practice", requireStudent, aiLimit, oneAtATime, async (req, res): Promise<void> => {
  const parsed = StartPracticeBody.safeParse(req.body);
  const course = parsed.success ? findCourse(parsed.data.courseId) : undefined;
  if (!parsed.success || !course) { res.status(400).json({ error: "Choose a valid course, language and practice level, with 2 to 50 questions." }); return; }
  const enrolled = await db.$count(enrollments, and(eq(enrollments.userId, req.learner!.id), eq(enrollments.courseId, course.id)));
  if (!enrolled) { res.status(403).json({ error: "Enrol in this course before you start practice." }); return; }
  try {
    const [profile, recent] = await Promise.all([
      learnerProfile(req.learner!.id, course.id),
      db.select({ questions: practiceAttempts.questions }).from(practiceAttempts)
        .where(and(eq(practiceAttempts.userId, req.learner!.id), eq(practiceAttempts.courseId, course.id)))
        // Every level, newest first: questions must not repeat across Foundation, Intermediate and Advanced either.
        .orderBy(desc(practiceAttempts.createdAt)).limit(PRACTICE_HISTORY_SETS),
    ]);
    const difficulty = parsed.data.difficulty ?? profile.difficulty;
    const levelName = ["", "Foundation", "Intermediate", "Advanced"][difficulty];
    const adaptationReason = parsed.data.difficulty === undefined
      ? profile.reason
      : `You chose ${levelName}.${profile.weakConcepts.length ? ` Topics to review: ${profile.weakConcepts.join(", ")}.` : ""}`;
    const history = recent.flatMap((attempt, set) => attempt.questions.map((q) => ({ question: q.question, concept: q.concept, module: q.module, set })));
    const questions = await generateQuestions({ title: course.title, modules: course.modules.map((m) => m.title) }, parsed.data.language, { ...profile, difficulty }, history, parsed.data.questionCount);
    const [row] = await db.insert(practiceAttempts).values({ id: randomUUID(), userId: req.learner!.id, courseId: course.id, language: parsed.data.language, difficulty, adaptationReason, questions }).returning();
    res.status(201).json(StartPracticeResponse.parse(practiceView(row!)));
  } catch (error) {
    req.log.error({ err: error }, "Adaptive questionnaire generation failed");
    res.status(502).json({ error: "We couldn't prepare a reliable question set right now. Please try again." });
  }
});
router.post("/practice/:id/submit", requireStudent, async (req, res): Promise<void> => {
  const params = SubmitPracticeParams.safeParse(req.params);
  const parsed = SubmitPracticeBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Answer every question before submitting." }); return; }
  let result: ReturnType<typeof practiceView> | undefined;
  let failure = "";
  await db.transaction(async (tx) => {
    const owner = and(eq(practiceAttempts.id, params.data.id), eq(practiceAttempts.userId, req.learner!.id));
    const [attempt] = await tx.select().from(practiceAttempts).where(owner).for("update").limit(1);
    if (!attempt) { failure = "Practice attempt not found."; return; }
    if (attempt.score !== null) { result = practiceView(attempt); return; }
    const answers = parsed.data.answers;
    const answersById = new Map(answers.map((answer) => [answer.questionId, answer.selectedIndex]));
    if (answers.length !== attempt.questions.length || attempt.questions.some((q) => !answersById.has(q.id))) {
      failure = "Choose exactly one answer for each question."; return;
    }
    const score = attempt.questions.reduce((sum, q) => sum + Number(answersById.get(q.id) === q.correctIndex), 0);
    const [saved] = await tx.update(practiceAttempts).set({ answers, score, submittedAt: new Date() }).where(owner).returning();
    await emitEvent(tx, {
      type: "practice.submitted", learnerId: attempt.userId, key: attempt.id,
      payload: {
        courseId: attempt.courseId, score, total: attempt.questions.length, difficulty: attempt.difficulty,
        concepts: attempt.questions.map((q) => ({ concept: q.concept, correct: answersById.get(q.id) === q.correctIndex })),
      },
    });
    result = practiceView(saved!);
  });
  if (!result) { res.status(400).json({ error: failure }); return; }
  res.json(SubmitPracticeResponse.parse(result));
});

export default router;
