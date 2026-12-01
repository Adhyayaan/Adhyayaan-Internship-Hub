import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import {
  careerPreferences,
  careerProfiles,
  careerQualifications,
  db,
  learners,
} from "@workspace/db";
import {
  CreateJobhuntQualificationBody,
  CreateJobhuntQualificationResponse,
  DeleteJobhuntQualificationParams,
  GetJobhuntProfileResponse,
  UpdateJobhuntPreferencesBody,
  UpdateJobhuntPreferencesResponse,
  UpdateJobhuntProfileBody,
  UpdateJobhuntProfileResponse,
  UpdateJobhuntQualificationBody,
  UpdateJobhuntQualificationParams,
  UpdateJobhuntQualificationResponse,
} from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";
import { categoriesForQualifications, profileCompleteness } from "../lib/jobhunt-categories";

const router: IRouter = Router();
router.use("/jobhunt", requireStudent);

function validDateOnly(value: Date | string | null | undefined) {
  if (value == null) return true;
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function dateOnly(value: Date | string | null | undefined) {
  if (value == null) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function cleanText(value: string | null | undefined) {
  if (value == null) return value;
  const trimmed = value.trim();
  return trimmed || null;
}

function cleanStringArray(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function qualificationResponse(qualification: typeof careerQualifications.$inferSelect) {
  return { ...qualification, createdAt: qualification.createdAt.toISOString() };
}

async function ensureProfileRows(userId: string) {
  await Promise.all([
    db.insert(careerProfiles).values({ userId }).onConflictDoNothing(),
    db.insert(careerPreferences).values({ userId }).onConflictDoNothing(),
  ]);
}

async function profileResponse(userId: string) {
  await ensureProfileRows(userId);
  const [[user], [profile], qualifications, [preferences]] = await Promise.all([
    db.select({ id: learners.id, name: learners.name, email: learners.email }).from(learners).where(eq(learners.id, userId)).limit(1),
    db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)).limit(1),
    db.select().from(careerQualifications).where(eq(careerQualifications.userId, userId)).orderBy(careerQualifications.createdAt),
    db.select().from(careerPreferences).where(eq(careerPreferences.userId, userId)).limit(1),
  ]);
  const categoryList = categoriesForQualifications(qualifications);
  const preferenceValue = {
    governmentLevels: preferences?.governmentLevels ?? [],
    sectors: preferences?.sectors ?? [],
    preferredStates: preferences?.preferredStates ?? [],
    jobTypes: preferences?.jobTypes ?? [],
    careerDomains: preferences?.careerDomains ?? [],
    examLanguages: preferences?.examLanguages ?? ["English"],
    dailyStudyMinutes: preferences?.dailyStudyMinutes ?? null,
    notificationsEnabled: preferences?.notificationsEnabled ?? false,
  };
  return GetJobhuntProfileResponse.parse({
    userId,
    name: user?.name ?? "",
    email: user?.email ?? "",
    dateOfBirth: profile?.dateOfBirth ?? null,
    nationality: profile?.nationality ?? null,
    residenceState: profile?.residenceState ?? null,
    district: profile?.district ?? null,
    domicileState: profile?.domicileState ?? null,
    qualifications: qualifications.map(qualificationResponse),
    preferences: preferenceValue,
    categories: categoryList.map((category) => ({ ...category })),
    completeness: profileCompleteness({
      dateOfBirth: profile?.dateOfBirth ?? null,
      nationality: profile?.nationality ?? null,
      residenceState: profile?.residenceState ?? null,
      domicileState: profile?.domicileState ?? null,
      qualifications,
      preferenceCount: preferenceValue.sectors.length + preferenceValue.preferredStates.length + preferenceValue.careerDomains.length,
    }),
  });
}

router.get("/jobhunt/profile", async (req, res): Promise<void> => {
  res.json(await profileResponse(req.learner!.id));
});

router.patch("/jobhunt/profile", async (req, res): Promise<void> => {
  const input = UpdateJobhuntProfileBody.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Check the profile details and try again." }); return; }
  const values = input.data;
  if (!validDateOnly(values.dateOfBirth)) { res.status(400).json({ error: "Enter a valid date of birth." }); return; }
  await ensureProfileRows(req.learner!.id);
  const update: Record<string, unknown> = { updatedAt: new Date() };
  for (const field of ["dateOfBirth", "nationality", "residenceState", "district", "domicileState"] as const) {
    if (Object.hasOwn(values, field)) update[field] = field === "dateOfBirth" ? dateOnly(values[field]) : cleanText(values[field]);
  }
  await db.update(careerProfiles).set(update).where(eq(careerProfiles.userId, req.learner!.id));
  res.json(await profileResponse(req.learner!.id));
});

router.put("/jobhunt/profile/preferences", async (req, res): Promise<void> => {
  const input = UpdateJobhuntPreferencesBody.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Check your job preferences and try again." }); return; }
  const values = input.data;
  const saved = {
    governmentLevels: cleanStringArray(values.governmentLevels),
    sectors: cleanStringArray(values.sectors),
    preferredStates: cleanStringArray(values.preferredStates),
    jobTypes: cleanStringArray(values.jobTypes),
    careerDomains: cleanStringArray(values.careerDomains),
    examLanguages: cleanStringArray(values.examLanguages),
    dailyStudyMinutes: values.dailyStudyMinutes ?? null,
    notificationsEnabled: values.notificationsEnabled,
    updatedAt: new Date(),
  };
  const [preferences] = await db.insert(careerPreferences).values({ userId: req.learner!.id, ...saved })
    .onConflictDoUpdate({ target: careerPreferences.userId, set: saved }).returning();
  res.json(UpdateJobhuntPreferencesResponse.parse(preferences));
});

router.post("/jobhunt/profile/qualifications", async (req, res): Promise<void> => {
  const input = CreateJobhuntQualificationBody.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Add a qualification level, name and status." }); return; }
  const values = input.data;
  if (!validDateOnly(values.completionDate) || !validDateOnly(values.expectedCompletionDate)) {
    res.status(400).json({ error: "Enter valid qualification dates." }); return;
  }
  const [qualification] = await db.insert(careerQualifications).values({
    id: randomUUID(),
    userId: req.learner!.id,
    level: values.level,
    title: values.title.trim(),
    institution: cleanText(values.institution),
    boardUniversity: cleanText(values.boardUniversity),
    stream: cleanText(values.stream),
    specialisation: cleanText(values.specialisation),
    subjects: cleanStringArray(values.subjects ?? []),
    passingYear: values.passingYear ?? null,
    completionDate: dateOnly(values.completionDate),
    expectedCompletionDate: dateOnly(values.expectedCompletionDate),
    status: values.status,
    percentage: values.percentage ?? null,
    cgpa: values.cgpa ?? null,
    cgpaScale: values.cgpaScale ?? null,
    recognized: values.recognized ?? null,
  }).returning();
  res.status(201).json(CreateJobhuntQualificationResponse.parse(qualificationResponse(qualification!)));
});

router.patch("/jobhunt/profile/qualifications/:id", async (req, res): Promise<void> => {
  const params = UpdateJobhuntQualificationParams.safeParse(req.params);
  const input = UpdateJobhuntQualificationBody.safeParse(req.body);
  if (!params.success) { res.status(404).json({ error: "Qualification not found." }); return; }
  if (!input.success || Object.keys(input.data).length === 0) {
    res.status(400).json({ error: "Add at least one valid qualification change." }); return;
  }
  if (!validDateOnly(input.data.completionDate) || !validDateOnly(input.data.expectedCompletionDate)) {
    res.status(400).json({ error: "Enter valid qualification dates." }); return;
  }
  const values: Partial<typeof careerQualifications.$inferInsert> = { updatedAt: new Date() };
  if (Object.hasOwn(input.data, "level") && input.data.level) values.level = input.data.level;
  if (Object.hasOwn(input.data, "title") && input.data.title) values.title = input.data.title.trim();
  if (Object.hasOwn(input.data, "institution")) values.institution = cleanText(input.data.institution);
  if (Object.hasOwn(input.data, "boardUniversity")) values.boardUniversity = cleanText(input.data.boardUniversity);
  if (Object.hasOwn(input.data, "stream")) values.stream = cleanText(input.data.stream);
  if (Object.hasOwn(input.data, "specialisation")) values.specialisation = cleanText(input.data.specialisation);
  if (Object.hasOwn(input.data, "status") && input.data.status) values.status = input.data.status;
  if (Object.hasOwn(input.data, "subjects")) values.subjects = cleanStringArray(input.data.subjects ?? []);
  if (Object.hasOwn(input.data, "passingYear")) values.passingYear = input.data.passingYear ?? null;
  if (Object.hasOwn(input.data, "completionDate")) values.completionDate = dateOnly(input.data.completionDate);
  if (Object.hasOwn(input.data, "expectedCompletionDate")) values.expectedCompletionDate = dateOnly(input.data.expectedCompletionDate);
  if (Object.hasOwn(input.data, "percentage")) values.percentage = input.data.percentage ?? null;
  if (Object.hasOwn(input.data, "cgpa")) values.cgpa = input.data.cgpa ?? null;
  if (Object.hasOwn(input.data, "cgpaScale")) values.cgpaScale = input.data.cgpaScale ?? null;
  if (Object.hasOwn(input.data, "recognized")) values.recognized = input.data.recognized ?? null;
  const [qualification] = await db.update(careerQualifications).set(values)
    .where(and(eq(careerQualifications.id, params.data.id), eq(careerQualifications.userId, req.learner!.id)))
    .returning();
  if (!qualification) { res.status(404).json({ error: "Qualification not found." }); return; }
  res.json(UpdateJobhuntQualificationResponse.parse(qualificationResponse(qualification)));
});

router.delete("/jobhunt/profile/qualifications/:id", async (req, res): Promise<void> => {
  const params = DeleteJobhuntQualificationParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Qualification not found." }); return; }
  const [removed] = await db.delete(careerQualifications)
    .where(and(eq(careerQualifications.id, params.data.id), eq(careerQualifications.userId, req.learner!.id)))
    .returning({ id: careerQualifications.id });
  if (!removed) { res.status(404).json({ error: "Qualification not found." }); return; }
  res.status(204).end();
});

export default router;
