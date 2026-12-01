import { Router, type IRouter } from "express";
import { and, eq, ilike } from "drizzle-orm";
import { db, jobhuntExams } from "@workspace/db";
import {
  GetJobhuntExamParams,
  GetJobhuntExamResponse,
  ListJobhuntExamsQueryParams,
  ListJobhuntExamsResponse,
} from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";

const router: IRouter = Router();
router.use("/jobhunt", requireStudent);

router.get("/jobhunt/exams", async (req, res): Promise<void> => {
  const query = ListJobhuntExamsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Check the exam search and try again." }); return; }
  const term = query.data.search?.trim();
  const rows = await db.select().from(jobhuntExams).where(and(
    eq(jobhuntExams.verificationState, "verified"),
    ...(term ? [ilike(jobhuntExams.name, `%${term}%`)] : []),
  )).orderBy(jobhuntExams.name);
  res.json(ListJobhuntExamsResponse.parse({
    exams: rows.map((exam) => ({
      id: exam.id,
      name: exam.name,
      authority: exam.authority,
      cycle: exam.cycle,
      stageCount: exam.stages.length,
      languages: exam.languages,
      officialSyllabusUrl: exam.officialSyllabusUrl,
      version: exam.version,
      lastVerifiedAt: exam.lastVerifiedAt?.toISOString() ?? null,
    })),
  }));
});

router.get("/jobhunt/exams/:id", async (req, res): Promise<void> => {
  const params = GetJobhuntExamParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Verified exam not found." }); return; }
  const [exam] = await db.select().from(jobhuntExams).where(and(
    eq(jobhuntExams.id, params.data.id),
    eq(jobhuntExams.verificationState, "verified"),
  )).limit(1);
  if (!exam) { res.status(404).json({ error: "Verified exam not found." }); return; }
  res.json(GetJobhuntExamResponse.parse({
    ...exam,
    lastVerifiedAt: exam.lastVerifiedAt?.toISOString() ?? null,
  }));
});

export default router;
