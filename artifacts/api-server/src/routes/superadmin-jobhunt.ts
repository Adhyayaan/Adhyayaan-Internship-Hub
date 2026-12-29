import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, count, desc, eq, ilike, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import {
  db,
  jobhuntExams,
  jobhuntNoticeReadings,
  jobhuntNotices,
  jobhuntPosts,
} from "@workspace/db";
import {
  BulkPublishSuperadminJobhuntNoticesBody,
  BulkPublishSuperadminJobhuntNoticesResponse,
  CreateSuperadminJobhuntNoticeBody,
  CreateSuperadminJobhuntNoticeResponse,
  ListSuperadminJobhuntNoticesQueryParams,
  ListSuperadminJobhuntNoticesResponse,
  UpdateSuperadminJobhuntNoticeBody,
  UpdateSuperadminJobhuntNoticeParams,
  UpdateSuperadminJobhuntNoticeResponse,
  VerifySuperadminJobhuntNoticeBody,
  VerifySuperadminJobhuntNoticeParams,
  VerifySuperadminJobhuntNoticeResponse,
  ReadSuperadminJobhuntNoticeParams,
  ReadSuperadminJobhuntNoticeResponse,
} from "@workspace/api-zod";
import { requireSuperadmin } from "../lib/auth";
import { readerConfigured, readNotice } from "../lib/jobhunt-notice-reader";
import { JOBHUNT_CATALOGUE } from "../lib/jobhunt-data";
import { invalidateCache } from "../lib/query-cache";

const router: IRouter = Router();
const pageSize = 20;
router.use("/superadmin/jobhunt", requireSuperadmin);
// Any successful change here can alter what learners see in the catalogue.
router.use("/superadmin/jobhunt", (req, res, next) => {
  if (req.method !== "GET") res.once("finish", () => { if (res.statusCode < 400) void invalidateCache(JOBHUNT_CATALOGUE); });
  next();
});

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function validationMessage(error: { issues: Array<{ message: string }> }) {
  return error.issues[0]?.message ?? "Check the notice details and try again.";
}

function dateOnly(value: string | Date | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function crossFieldError(input: {
  openDate: string | Date | null;
  closeDate: string | Date | null;
  posts: Array<{ minimumAge: number | null; maximumAge: number | null }>;
}) {
  const openDate = dateOnly(input.openDate);
  const closeDate = dateOnly(input.closeDate);
  if (openDate && closeDate && closeDate < openDate) {
    return "The closing date must be on or after the opening date.";
  }
  if (input.posts.some((post) => post.minimumAge != null && post.maximumAge != null && post.minimumAge > post.maximumAge)) {
    return "A minimum age cannot be greater than the maximum age.";
  }
  return null;
}

async function hasValidExamLinks(posts: Array<{ examId: string | null }>) {
  const examIds = [...new Set(posts.map((post) => post.examId).filter((id): id is string => Boolean(id)))];
  if (!examIds.length) return true;
  const rows = await db.select({ id: jobhuntExams.id, verificationState: jobhuntExams.verificationState })
    .from(jobhuntExams).where(inArray(jobhuntExams.id, examIds));
  return rows.length === examIds.length && rows.every((row) => row.verificationState === "verified");
}

function noticeValues(input: {
  officialNumber: string | null;
  title: string;
  authority: string;
  department: string | null;
  governmentLevel: string;
  state: string | null;
  sector: string;
  publishedAt: string | Date | null;
  openDate: string | Date | null;
  closeDate: string | Date | null;
  applicationFee: number | null;
  officialNoticeUrl: string;
  applicationUrl: string | null;
  lifecycle: "upcoming" | "open" | "closed" | "exam_announced" | "completed" | "cancelled" | "archived" | "unknown";
}) {
  return {
    officialNumber: input.officialNumber?.trim() || null,
    title: input.title.trim(),
    authority: input.authority.trim(),
    department: input.department?.trim() || null,
    governmentLevel: input.governmentLevel.trim(),
    state: input.state?.trim() || null,
    sector: input.sector.trim(),
    publishedAt: dateOnly(input.publishedAt),
    openDate: dateOnly(input.openDate),
    closeDate: dateOnly(input.closeDate),
    applicationFee: input.applicationFee,
    officialNoticeUrl: input.officialNoticeUrl.trim(),
    applicationUrl: input.applicationUrl?.trim() || null,
    lifecycle: input.lifecycle,
  };
}

function postValues(input: {
  id?: string;
  title: string;
  postCode: string | null;
  vacancies: number | null;
  employmentType: string;
  payRange: string | null;
  locations: string[];
  categories: string[];
  requiredQualificationLevels: string[];
  requiredSubjects: string[];
  qualificationSummary: string;
  minimumPercentage: number | null;
  allowsPursuing: boolean;
  minimumAge: number | null;
  maximumAge: number | null;
  ageCutoffDate: string | Date | null;
  selectionStages: string[];
  description: string;
  examId: string | null;
}, noticeId: string) {
  return {
    id: input.id ?? randomUUID(),
    noticeId,
    title: input.title.trim(),
    postCode: input.postCode?.trim() || null,
    vacancies: input.vacancies,
    employmentType: input.employmentType.trim(),
    payRange: input.payRange?.trim() || null,
    locations: input.locations.map((value) => value.trim()).filter(Boolean),
    categories: input.categories,
    requiredQualificationLevels: input.requiredQualificationLevels,
    requiredSubjects: input.requiredSubjects.map((value) => value.trim()).filter(Boolean),
    qualificationSummary: input.qualificationSummary.trim(),
    minimumPercentage: input.minimumPercentage,
    allowsPursuing: input.allowsPursuing,
    minimumAge: input.minimumAge,
    maximumAge: input.maximumAge,
    ageCutoffDate: dateOnly(input.ageCutoffDate),
    selectionStages: input.selectionStages.map((value) => value.trim()).filter(Boolean),
    description: input.description.trim(),
    examId: input.examId,
  };
}

async function getNotice(id: string) {
  const [row] = await db.select({ notice: jobhuntNotices, reading: jobhuntNoticeReadings }).from(jobhuntNotices)
    .leftJoin(jobhuntNoticeReadings, eq(jobhuntNoticeReadings.noticeId, jobhuntNotices.id))
    .where(eq(jobhuntNotices.id, id)).limit(1);
  if (!row) return null;
  const { notice, reading } = row;
  const posts = await db.select({ post: jobhuntPosts, examTitle: jobhuntExams.name })
    .from(jobhuntPosts)
    .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
    .where(eq(jobhuntPosts.noticeId, id))
    .orderBy(jobhuntPosts.createdAt);
  return {
    ...notice,
    posts: posts.map(({ post, examTitle }) => ({ ...post, examTitle: examTitle ?? null })),
    reading: reading ? {
      state: reading.state,
      attempts: reading.attempts,
      documentUrl: reading.documentUrl,
      model: reading.model,
      kind: reading.kind,
      confidence: reading.confidence,
      evidence: reading.evidence,
      note: reading.note,
      error: reading.error,
      readAt: reading.readAt?.toISOString() ?? null,
    } : null,
  };
}

router.get("/superadmin/jobhunt/notices", async (req, res): Promise<void> => {
  const parsed = ListSuperadminJobhuntNoticesQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the search, status or page number." }); return; }
  const page = parsed.data.page ?? 1;
  const term = (parsed.data.search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const clauses = [];
  if (parsed.data.verificationState && parsed.data.verificationState !== "all") {
    clauses.push(eq(jobhuntNotices.verificationState, parsed.data.verificationState));
  }
  if (term) {
    clauses.push(or(
      ilike(jobhuntNotices.title, `%${term}%`),
      ilike(jobhuntNotices.authority, `%${term}%`),
      ilike(jobhuntNotices.officialNumber, `%${term}%`),
      ilike(jobhuntPosts.title, `%${term}%`),
    )!);
  }
  const where = clauses.length ? and(...clauses) : undefined;
  const [ids, [total]] = await Promise.all([
    db.select({ id: jobhuntNotices.id, updatedAt: jobhuntNotices.updatedAt })
      .from(jobhuntNotices)
      .leftJoin(jobhuntPosts, eq(jobhuntPosts.noticeId, jobhuntNotices.id))
      .where(where)
      .groupBy(jobhuntNotices.id)
      .orderBy(desc(jobhuntNotices.updatedAt), desc(jobhuntNotices.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ value: count(sql`distinct ${jobhuntNotices.id}`) })
      .from(jobhuntNotices)
      .leftJoin(jobhuntPosts, eq(jobhuntPosts.noticeId, jobhuntNotices.id))
      .where(where),
  ]);
  const notices = await Promise.all(ids.map((row) => getNotice(row.id)));
  res.json(ListSuperadminJobhuntNoticesResponse.parse({
    notices: notices.filter((notice) => notice !== null),
    page,
    pageSize,
    matchCount: total?.value ?? 0,
  }));
});

router.post("/superadmin/jobhunt/notices", async (req, res): Promise<void> => {
  const parsed = CreateSuperadminJobhuntNoticeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: validationMessage(parsed.error) }); return; }
  const data = parsed.data;
  const relationshipError = crossFieldError(data);
  if (relationshipError) { res.status(400).json({ error: relationshipError }); return; }
  if (!await hasValidExamLinks(data.posts)) {
    res.status(400).json({ error: "Link only to an exam guide that has been verified." });
    return;
  }
  const values = noticeValues(data);
  if (values.officialNumber) {
    const [duplicate] = await db.select({ id: jobhuntNotices.id }).from(jobhuntNotices)
      .where(and(eq(jobhuntNotices.authority, values.authority), eq(jobhuntNotices.officialNumber, values.officialNumber)))
      .limit(1);
    if (duplicate) { res.status(409).json({ error: "That official notice number is already listed for this authority." }); return; }
  }
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(jobhuntNotices).values({
        id,
        ...values,
        createdBy: req.learner!.id,
        reviewedBy: null,
        verificationState: "pending",
        verificationNote: "",
      });
      await tx.insert(jobhuntPosts).values(data.posts.map((post) => postValues(post, id)));
    });
  } catch (error) {
    if (isUniqueViolation(error)) { res.status(409).json({ error: "That official notice number is already listed for this authority." }); return; }
    throw error;
  }
  const notice = await getNotice(id);
  res.status(201).json(CreateSuperadminJobhuntNoticeResponse.parse(notice));
});

router.patch("/superadmin/jobhunt/notices/:id", async (req, res): Promise<void> => {
  const params = UpdateSuperadminJobhuntNoticeParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Notice not found." }); return; }
  const parsed = UpdateSuperadminJobhuntNoticeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: validationMessage(parsed.error) }); return; }
  const data = parsed.data;
  const relationshipError = crossFieldError(data);
  if (relationshipError) { res.status(400).json({ error: relationshipError }); return; }
  if (!await hasValidExamLinks(data.posts)) {
    res.status(400).json({ error: "Link only to an exam guide that has been verified." });
    return;
  }
  const [existingNotice] = await db.select({ id: jobhuntNotices.id })
    .from(jobhuntNotices).where(eq(jobhuntNotices.id, params.data.id)).limit(1);
  if (!existingNotice) { res.status(404).json({ error: "Notice not found." }); return; }
  const values = noticeValues(data);
  if (values.officialNumber) {
    const [duplicate] = await db.select({ id: jobhuntNotices.id }).from(jobhuntNotices)
      .where(and(
        eq(jobhuntNotices.authority, values.authority),
        eq(jobhuntNotices.officialNumber, values.officialNumber),
        ne(jobhuntNotices.id, params.data.id),
      ))
      .limit(1);
    if (duplicate) { res.status(409).json({ error: "That official notice number is already listed for this authority." }); return; }
  }
  const currentPosts = await db.select({ id: jobhuntPosts.id })
    .from(jobhuntPosts).where(eq(jobhuntPosts.noticeId, params.data.id));
  const providedIds = data.posts.flatMap((post) => post.id ? [post.id] : []);
  const currentIds = new Set(currentPosts.map((post) => post.id));
  if (new Set(providedIds).size !== providedIds.length || providedIds.some((id) => !currentIds.has(id)) || [...currentIds].some((id) => !providedIds.includes(id))) {
    res.status(400).json({ error: "Keep every existing posting when editing a notice. Existing postings cannot be removed here." });
    return;
  }
  try {
    await db.transaction(async (tx) => {
      await tx.update(jobhuntNotices).set({
        ...values,
        sourceId: null,
        sourceFingerprint: null,
        lastSeenAt: null,
        verificationState: "pending",
        verificationNote: "Notice content changed. Review the official source again before publishing.",
        lastVerifiedAt: null,
        reviewedBy: null,
        updatedAt: new Date(),
      }).where(eq(jobhuntNotices.id, params.data.id));
      for (const post of data.posts) {
        const postData = postValues(post, params.data.id);
        if (post.id) {
          await tx.update(jobhuntPosts).set({ ...postData, updatedAt: new Date() })
            .where(and(eq(jobhuntPosts.id, post.id), eq(jobhuntPosts.noticeId, params.data.id)));
        } else {
          await tx.insert(jobhuntPosts).values(postData);
        }
      }
    });
  } catch (error) {
    if (isUniqueViolation(error)) { res.status(409).json({ error: "That official notice number is already listed for this authority." }); return; }
    throw error;
  }
  const notice = await getNotice(params.data.id);
  res.json(UpdateSuperadminJobhuntNoticeResponse.parse(notice));
});

router.post("/superadmin/jobhunt/notices/bulk-publish", async (req, res): Promise<void> => {
  const parsed = BulkPublishSuperadminJobhuntNoticesBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: validationMessage(parsed.error) }); return; }
  const input = parsed.data;
  if (input.allMatching && (input.noticeIds?.length ?? 0) > 0) {
    res.status(400).json({ error: "Choose either all matching notices or a list of notice IDs." });
    return;
  }
  if (!input.allMatching && !input.noticeIds?.length) {
    res.status(400).json({ error: "Select at least one notice to publish." });
    return;
  }

  const clauses = [];
  if (input.allMatching && input.verificationState !== "all") {
    clauses.push(eq(jobhuntNotices.verificationState, input.verificationState));
  }
  const term = (input.search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  if (input.allMatching && term) {
    clauses.push(or(
      ilike(jobhuntNotices.title, `%${term}%`),
      ilike(jobhuntNotices.authority, `%${term}%`),
      ilike(jobhuntNotices.officialNumber, `%${term}%`),
      ilike(jobhuntPosts.title, `%${term}%`),
    )!);
  }
  const excludedIds = input.excludedNoticeIds ?? [];
  if (input.allMatching && excludedIds.length) clauses.push(notInArray(jobhuntNotices.id, excludedIds));
  const matchingWhere = clauses.length ? and(...clauses) : undefined;
  const matchingNotices = input.allMatching
    ? await db.selectDistinct({ id: jobhuntNotices.id, verificationState: jobhuntNotices.verificationState })
      .from(jobhuntNotices)
      .leftJoin(jobhuntPosts, eq(jobhuntPosts.noticeId, jobhuntNotices.id))
      .where(matchingWhere)
    : await db.select({ id: jobhuntNotices.id, verificationState: jobhuntNotices.verificationState })
      .from(jobhuntNotices)
      .where(inArray(jobhuntNotices.id, input.noticeIds ?? []));

  const eligibleNotices = matchingNotices.filter((notice) => notice.verificationState === "pending" || notice.verificationState === "indexed");
  const hasAutoIndexed = eligibleNotices.some((notice) => notice.verificationState === "indexed");
  if (hasAutoIndexed && !input.confirmAutoIndexed) {
    res.status(400).json({ error: "Confirm that the official sources and extracted details were reviewed before bulk-publishing auto-indexed notices." });
    return;
  }

  const eligibleIds = eligibleNotices.map((notice) => notice.id);
  if (eligibleIds.length === 0) {
    res.json(BulkPublishSuperadminJobhuntNoticesResponse.parse({
      publishedCount: 0,
      skippedCount: input.allMatching ? matchingNotices.length : (input.noticeIds?.length ?? 0),
    }));
    return;
  }
  const postings = await db.selectDistinct({ noticeId: jobhuntPosts.noticeId })
    .from(jobhuntPosts)
    .where(inArray(jobhuntPosts.noticeId, eligibleIds));
  const noticeIdsWithPosts = new Set(postings.map((post) => post.noticeId));
  const publishableIds = eligibleIds.filter((id) => noticeIdsWithPosts.has(id));
  if (publishableIds.length === 0) {
    res.json(BulkPublishSuperadminJobhuntNoticesResponse.parse({
      publishedCount: 0,
      skippedCount: input.allMatching ? matchingNotices.length : (input.noticeIds?.length ?? 0),
    }));
    return;
  }

  const allowedStates = input.confirmAutoIndexed ? ["pending", "indexed"] as const : ["pending"] as const;
  const updatedNotices = await db.update(jobhuntNotices).set({
    verificationState: "verified",
    verificationNote: hasAutoIndexed
      ? "Superadmin confirmed official sources and extracted notice details reviewed before bulk publication."
      : "Bulk-reviewed and published by superadmin.",
    lastVerifiedAt: new Date(),
    reviewedBy: req.learner!.id,
    updatedAt: new Date(),
  }).where(and(
    inArray(jobhuntNotices.id, publishableIds),
    inArray(jobhuntNotices.verificationState, [...allowedStates]),
  )).returning({ id: jobhuntNotices.id });

  res.json(BulkPublishSuperadminJobhuntNoticesResponse.parse({
    publishedCount: updatedNotices.length,
    skippedCount: Math.max(0, (input.allMatching ? matchingNotices.length : (input.noticeIds?.length ?? 0)) - updatedNotices.length),
  }));
});

router.post("/superadmin/jobhunt/notices/:id/read", async (req, res): Promise<void> => {
  const params = ReadSuperadminJobhuntNoticeParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Notice not found." }); return; }
  if (!readerConfigured()) { res.status(503).json({ error: "The AI notice reader is not configured on this server." }); return; }
  const [notice] = await db.select({ verificationState: jobhuntNotices.verificationState })
    .from(jobhuntNotices).where(eq(jobhuntNotices.id, params.data.id)).limit(1);
  if (!notice) { res.status(404).json({ error: "Notice not found." }); return; }
  if (notice.verificationState !== "indexed" && notice.verificationState !== "pending") {
    res.status(400).json({ error: "Only auto-indexed or draft notices can be read with AI. Edit the notice to change a reviewed one." });
    return;
  }
  const result = await readNotice(params.data.id, { force: true });
  if (result.state === "busy") { res.status(409).json({ error: result.error }); return; }
  res.json(ReadSuperadminJobhuntNoticeResponse.parse(await getNotice(params.data.id)));
});

router.patch("/superadmin/jobhunt/notices/:id/verification", async (req, res): Promise<void> => {
  const params = VerifySuperadminJobhuntNoticeParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Notice not found." }); return; }
  const parsed = VerifySuperadminJobhuntNoticeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: validationMessage(parsed.error) }); return; }
  const { verificationState, note, confirmAutoIndexed } = parsed.data;
  if (confirmAutoIndexed && verificationState !== "verified") {
    res.status(400).json({ error: "Auto-indexed review confirmation only applies when publishing a notice." });
    return;
  }
  if (verificationState === "rejected" && note.trim().length < 10) {
    res.status(400).json({ error: "Add a short reason before rejecting this notice." });
    return;
  }
  const notice = await getNotice(params.data.id);
  if (!notice) { res.status(404).json({ error: "Notice not found." }); return; }
  if (verificationState === "verified" && notice.verificationState === "indexed" && !confirmAutoIndexed) {
    res.status(400).json({ error: "Confirm that the official source and extracted notice details were reviewed before publishing this auto-indexed notice." });
    return;
  }
  if (verificationState === "verified" && notice.posts.length === 0) {
    res.status(400).json({ error: "Add at least one posting before verifying this notice." });
    return;
  }
  const [updated] = await db.update(jobhuntNotices).set({
    verificationState,
    verificationNote: note.trim(),
    lastVerifiedAt: verificationState === "verified" ? new Date() : null,
    reviewedBy: req.learner!.id,
    updatedAt: new Date(),
  }).where(eq(jobhuntNotices.id, params.data.id)).returning({ id: jobhuntNotices.id });
  if (!updated) { res.status(404).json({ error: "Notice not found." }); return; }
  const result = await getNotice(updated.id);
  res.json(VerifySuperadminJobhuntNoticeResponse.parse(result));
});

export default router;
