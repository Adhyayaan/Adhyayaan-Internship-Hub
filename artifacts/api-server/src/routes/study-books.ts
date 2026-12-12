import { randomUUID } from "node:crypto";
import { json, Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { and, desc, eq, inArray, isNull, max } from "drizzle-orm";
import {
  db,
  enrollments,
  internshipGuides,
  studyBookEditions,
  studyBookLocales,
  studyProgress,
  studyTeaching,
  studyBookModulesContentSchema,
  type StudyBookModuleContent,
} from "@workspace/db";
import {
  CreateGuideStudyBookDraftParams,
  CreateGuideStudyBookDraftResponse,
  GetCourseStudyBookParams,
  GetCourseStudyBookResponse,
  GetCourseStudyBookLocaleParams,
  GetCourseStudyBookLocaleResponse,
  GetCourseStudyBookPreviewParams,
  GetCourseStudyBookPreviewResponse,
  GetGuideStudyBookParams,
  GetGuideStudyBookResponse,
  GetGuideStudyBookLocaleParams,
  GetGuideStudyBookLocaleResponse,
  ListGuideStudyBooksResponse,
  PublishGuideStudyBookDraftParams,
  PublishGuideStudyBookDraftResponse,
  UpdateGuideStudyBookDraftParams,
  UpdateGuideStudyBookDraftBody,
  UpdateGuideStudyBookDraftResponse,
  type CourseStudyBook,
} from "@workspace/api-zod";
import { requireGuide } from "../lib/auth";
import { courses, findCourse } from "../lib/catalog";
import { canonicalStudyHtml, validateStudyModuleHtml } from "../lib/study-book-html";

const router: IRouter = Router();
const supportedLayouts = new Set([
  "field-notebook", "editorial-studio", "data-workbench", "research-ledger",
  "lab-manual", "campaign-board", "map-atlas", "business-ledger",
  "design-workshop", "learning-studio", "survey-fieldbook",
]);
const languageCodePattern = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]+)*$/;

function reviewNotice(languageCode: string) {
  if (languageCode === "hi") return "यह AI-सहायित अध्ययन सामग्री है। इसे आधिकारिक पाठ्यक्रम या मूल्यांकन निर्देश न मानें। सुरक्षा, स्थानीय नियम और अपने प्रोजेक्ट की अपेक्षाओं की पुष्टि अपने गाइड से करें।";
  if (languageCode === "bn") return "এটি AI-সহায়তায় তৈরি পড়ার উপকরণ। একে প্রতিষ্ঠানের চূড়ান্ত পাঠ্যক্রম বা মূল্যায়নের নিয়ম বলে ধরে নেবেন না। নিরাপত্তা, স্থানীয় নিয়ম এবং প্রজেক্টের শর্ত গাইডের সঙ্গে মিলিয়ে নিন।";
  return "AI-assisted learning draft. Do not treat this as an institution-approved syllabus or assessment rule. Confirm safety, local requirements, and project expectations with your guide.";
}

function cleanBookTitle(title: string) {
  return title.replace(/\s*\(ID\s+\d+\)\s*$/i, "").trim();
}

async function latestSharedEdition(courseId: string) {
  const [edition] = await db.select().from(studyBookEditions)
    .where(and(eq(studyBookEditions.courseId, courseId), isNull(studyBookEditions.guideId), eq(studyBookEditions.status, "published")))
    .orderBy(desc(studyBookEditions.version)).limit(1);
  return edition ?? null;
}

async function latestGuideEdition(guideId: string, courseId: string, status?: "draft" | "published") {
  const filters = [
    eq(studyBookEditions.courseId, courseId),
    eq(studyBookEditions.guideId, guideId),
    ...(status ? [eq(studyBookEditions.status, status)] : []),
  ];
  const [edition] = await db.select().from(studyBookEditions)
    .where(and(...filters)).orderBy(desc(studyBookEditions.version)).limit(1);
  return edition ?? null;
}

async function localeRows(editionId: string) {
  return db.select().from(studyBookLocales)
    .where(eq(studyBookLocales.editionId, editionId)).orderBy(studyBookLocales.languageCode);
}

async function buildBookResponse(edition: NonNullable<Awaited<ReturnType<typeof latestSharedEdition>>>, languageCode: string, userId?: string) {
  const [locale] = await db.select().from(studyBookLocales)
    .where(and(eq(studyBookLocales.editionId, edition.id), eq(studyBookLocales.languageCode, languageCode))).limit(1);
  if (!locale) return null;

  const languages = await db.select({ languageCode: studyBookLocales.languageCode }).from(studyBookLocales)
    .where(eq(studyBookLocales.editionId, edition.id)).orderBy(studyBookLocales.languageCode);
  const [progress, teaching] = userId ? await Promise.all([
    db.select().from(studyProgress).where(and(eq(studyProgress.userId, userId), eq(studyProgress.courseId, edition.courseId))),
    db.select().from(studyTeaching).where(and(eq(studyTeaching.userId, userId), eq(studyTeaching.courseId, edition.courseId)))
      .orderBy(desc(studyTeaching.createdAt)).limit(100),
  ]) : [[], []];
  const modules = locale.modules.map((module) => ({
    ...module,
    lessons: module.lessons.map((lesson) => ({
      ...lesson,
      blocks: lesson.blocks.map((block) => {
        if (block.type === "html") {
          try {
            return { ...block, html: canonicalStudyHtml(block.html) };
          } catch {
            return { type: "paragraph" as const, body: "This lesson section is unavailable." };
          }
        }
        // Same-site API media (including rendered videos under /api/study-media/books/) and HTTPS links play; anything else stays script-only.
        if (block.type !== "video" || !block.videoUrl || block.videoUrl.startsWith("/api/") || block.videoUrl.startsWith("https://")) return block;
        const { videoUrl: _unused, ...scriptOnly } = block;
        return scriptOnly;
      }),
    })),
  }));
  const review = reviewNotice(languageCode);
  const editorialNote = locale.editorialNote.includes(review) ? locale.editorialNote : `${locale.editorialNote}\n\n${review}`;

  return {
    courseId: edition.courseId,
    version: edition.version,
    scope: edition.guideId ? "guide" as const : "shared" as const,
    guideCurated: !!edition.guideId,
    languageCode: locale.languageCode,
    availableLanguages: languages.map((row) => row.languageCode),
    title: cleanBookTitle(locale.title),
    introduction: locale.introduction,
    editorialNote,
    presentation: edition.presentation,
    frontMatter: locale.frontMatter ?? null,
    modules,
    progress: progress.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
    teaching: teaching.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
  };
}

async function selectedStudentEdition(courseId: string, userId: string | undefined) {
  if (userId) {
    const [enrollment] = await db.select({ guideId: enrollments.guideId }).from(enrollments)
      .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, userId))).limit(1);
    if (enrollment?.guideId) {
      const curated = await latestGuideEdition(enrollment.guideId, courseId, "published");
      if (curated) return curated;
    }
  }
  return latestSharedEdition(courseId);
}

async function guideHasCourse(guideId: string, courseId: string) {
  const [guide] = await db.select({ supportedCourseIds: internshipGuides.supportedCourseIds })
    .from(internshipGuides).where(eq(internshipGuides.userId, guideId)).limit(1);
  if (Array.isArray(guide?.supportedCourseIds) && guide.supportedCourseIds.includes(courseId)) return true;
  const [assignment] = await db.select({ id: enrollments.id }).from(enrollments)
    .where(and(eq(enrollments.guideId, guideId), eq(enrollments.courseId, courseId))).limit(1);
  return !!assignment;
}

async function editorResponse(guideId: string, courseId: string, languageCode: string) {
  const shared = await latestSharedEdition(courseId);
  if (!shared) return null;
  const [sharedBook, draft, ownPublished] = await Promise.all([
    buildBookResponse(shared, languageCode),
    latestGuideEdition(guideId, courseId, "draft"),
    latestGuideEdition(guideId, courseId, "published"),
  ]);
  if (!sharedBook) return null;
  const [workingCopy, learnerEditionCandidate] = await Promise.all([
    draft ? buildBookResponse(draft, languageCode) : Promise.resolve(null),
    buildBookResponse(ownPublished ?? shared, languageCode),
  ]);
  const learnerEdition = learnerEditionCandidate ?? sharedBook;
  const languages = await localeRows(shared.id);
  return {
    shared: sharedBook,
    learnerEdition,
    workingCopy,
    availableLanguages: languages.map((row) => row.languageCode),
  };
}

function moduleStructureMatches(baseModules: StudyBookModuleContent[], updatedModules: StudyBookModuleContent[]) {
  if (baseModules.length !== updatedModules.length) return false;
  return baseModules.every((base, moduleIndex) => {
    const updated = updatedModules[moduleIndex];
    if (!updated || base.id !== updated.id || base.hours60 !== updated.hours60 || base.hours120 !== updated.hours120 ||
      base.extended !== updated.extended || base.lessons.length !== updated.lessons.length) return false;
    return base.lessons.every((lesson, lessonIndex) => {
      const next = updated.lessons[lessonIndex];
      return !!next && lesson.id === next.id && lesson.minutes === next.minutes;
    });
  });
}

async function handleStudentBook(courseId: string, languageCode: string, userId: string | undefined) {
  if (!findCourse(courseId)) return null;
  if (!languageCodePattern.test(languageCode)) return null;
  const edition = await selectedStudentEdition(courseId, userId);
  if (!edition) return null;
  return buildBookResponse(edition, languageCode, userId);
}

export async function getStudyBookModuleForLearner(courseId: string, userId: string | undefined, languageCode: string, moduleId?: string) {
  if (!findCourse(courseId) || !languageCodePattern.test(languageCode)) return null;
  const edition = await selectedStudentEdition(courseId, userId);
  if (!edition) return null;
  const [locale] = await db.select().from(studyBookLocales)
    .where(and(eq(studyBookLocales.editionId, edition.id), eq(studyBookLocales.languageCode, languageCode))).limit(1);
  if (!locale) return null;
  const module = moduleId ? locale.modules.find((item) => item.id === moduleId) : undefined;
  return { edition, locale, module, course: findCourse(courseId)! };
}

/** Lessons open to Superadmins and to students enrolled in the course once a guide is assigned; everyone else gets the preview. */
async function studyAccessDenied(courseId: string, learner: Request["learner"]): Promise<{ status: number; error: string } | null> {
  if (!learner) return { status: 401, error: "Sign in to read the study book." };
  if (learner.role === "superadmin") return null;
  if (learner.role !== "student") return { status: 403, error: "Student or Superadmin access is required." };
  const [enrollment] = await db.select({ guideId: enrollments.guideId }).from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, learner.id))).limit(1);
  if (!enrollment) return { status: 403, error: "Enroll in this internship to read its study book." };
  if (!enrollment.guideId) return { status: 403, error: "The study book opens once a guide is assigned to your internship." };
  return null;
}

export async function requireStudyAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  const denied = await studyAccessDenied(String(req.params.courseId ?? ""), req.learner);
  if (denied) { res.status(denied.status).json({ error: denied.error }); return; }
  next();
}

router.get("/study-books/:courseId/preview", async (req, res): Promise<void> => {
  const params = GetCourseStudyBookPreviewParams.safeParse(req.params);
  const book = params.success ? await handleStudentBook(params.data.courseId, "en", undefined) : null;
  if (!book) { res.status(404).json({ error: "Course book not found." }); return; }
  const lessons = book.modules.flatMap((module) => module.lessons);
  res.json(GetCourseStudyBookPreviewResponse.parse({
    courseId: book.courseId, title: book.title, frontMatter: book.frontMatter ?? null, lessonCount: lessons.length,
    videoCount: lessons.reduce((sum, lesson) => sum + lesson.blocks.filter((block) => block.type === "video").length, 0),
  }));
});

router.get("/study-books/:courseId", requireStudyAccess, async (req, res): Promise<void> => {
  const params = GetCourseStudyBookParams.safeParse(req.params);
  if (!params.success || !findCourse(params.data.courseId)) { res.status(404).json({ error: "Course book not found." }); return; }
  const studentId = req.learner?.role === "student" ? req.learner.id : undefined;
  const data = await handleStudentBook(params.data.courseId, "en", studentId);
  if (!data) { res.status(404).json({ error: "The English edition is not available yet." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(GetCourseStudyBookResponse.parse(data));
});

router.get("/study-books/:courseId/locales/:language", requireStudyAccess, async (req, res): Promise<void> => {
  const params = GetCourseStudyBookLocaleParams.safeParse(req.params);
  if (!params.success || !findCourse(params.data.courseId)) { res.status(404).json({ error: "Course book not found." }); return; }
  const studentId = req.learner?.role === "student" ? req.learner.id : undefined;
  const data = await handleStudentBook(params.data.courseId, params.data.language, studentId);
  if (!data) { res.status(404).json({ error: "The requested language is not available for this course." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(GetCourseStudyBookLocaleResponse.parse(data));
});

router.get("/guide/study-books", requireGuide, async (req, res): Promise<void> => {
  const guideId = req.learner!.id;
  const [guide, assignments] = await Promise.all([
    db.select({ supportedCourseIds: internshipGuides.supportedCourseIds }).from(internshipGuides)
      .where(eq(internshipGuides.userId, guideId)).limit(1),
    db.select({ courseId: enrollments.courseId, userId: enrollments.userId }).from(enrollments)
      .where(eq(enrollments.guideId, guideId)),
  ]);
  const ids = new Set<string>([
    ...(Array.isArray(guide[0]?.supportedCourseIds) ? guide[0]!.supportedCourseIds : []),
    ...assignments.map((row) => row.courseId),
  ]);
  const summaries = await Promise.all([...ids].map(async (courseId) => {
    const course = findCourse(courseId);
    if (!course) return null;
    const [shared, draft, published] = await Promise.all([
      latestSharedEdition(courseId),
      latestGuideEdition(guideId, courseId, "draft"),
      latestGuideEdition(guideId, courseId, "published"),
    ]);
    if (!shared) return null;
    const locales = await localeRows(shared.id);
    return {
      courseId,
      courseTitle: course.title,
      learnerCount: new Set(assignments.filter((row) => row.courseId === courseId).map((row) => row.userId)).size,
      sharedVersion: shared.version,
      hasDraft: !!draft,
      guideVersion: (draft ?? published)?.version ?? null,
      languageCodes: locales.map((row) => row.languageCode),
    };
  }));
  res.set("Cache-Control", "private, no-store");
  res.json(ListGuideStudyBooksResponse.parse(summaries.filter((row) => row !== null)));
});

router.get("/guide/study-books/:courseId", requireGuide, async (req, res): Promise<void> => {
  const params = GetGuideStudyBookParams.safeParse(req.params);
  if (!params.success || !findCourse(params.data.courseId)) { res.status(404).json({ error: "Course book not found." }); return; }
  if (!await guideHasCourse(req.learner!.id, params.data.courseId)) { res.status(403).json({ error: "This course is not assigned to you." }); return; }
  const data = await editorResponse(req.learner!.id, params.data.courseId, "en");
  if (!data) { res.status(404).json({ error: "Course book not found." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(GetGuideStudyBookResponse.parse(data));
});

router.get("/guide/study-books/:courseId/locales/:language", requireGuide, async (req, res): Promise<void> => {
  const params = GetGuideStudyBookLocaleParams.safeParse(req.params);
  if (!params.success || !findCourse(params.data.courseId)) { res.status(404).json({ error: "Course book not found." }); return; }
  if (!await guideHasCourse(req.learner!.id, params.data.courseId)) { res.status(403).json({ error: "This course is not assigned to you." }); return; }
  const data = await editorResponse(req.learner!.id, params.data.courseId, params.data.language);
  if (!data) { res.status(404).json({ error: "Course book language not found." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(GetGuideStudyBookLocaleResponse.parse(data));
});

router.post("/guide/study-books/:courseId/draft", requireGuide, async (req, res): Promise<void> => {
  const params = CreateGuideStudyBookDraftParams.safeParse(req.params);
  const guideId = req.learner!.id;
  if (!params.success || !findCourse(params.data.courseId)) { res.status(404).json({ error: "Course book not found." }); return; }
  if (!await guideHasCourse(guideId, params.data.courseId)) { res.status(403).json({ error: "This course is not assigned to you." }); return; }
  const shared = await latestSharedEdition(params.data.courseId);
  if (!shared) { res.status(404).json({ error: "The shared course book is not ready for curation." }); return; }
  const existingDraft = await latestGuideEdition(guideId, params.data.courseId, "draft");
  if (existingDraft) {
    const current = await buildBookResponse(existingDraft, "en", guideId);
    if (!current) { res.status(409).json({ error: "The draft is missing its English edition." }); return; }
    res.status(201).json(CreateGuideStudyBookDraftResponse.parse(current));
    return;
  }
  const published = await latestGuideEdition(guideId, params.data.courseId, "published");
  const source = published ?? shared;
  const sourceLocales = await localeRows(source.id);
  if (!sourceLocales.length) { res.status(409).json({ error: "The current learner edition has no language editions." }); return; }
  const [versionRow] = await db.select({ version: max(studyBookEditions.version) }).from(studyBookEditions)
    .where(and(eq(studyBookEditions.courseId, params.data.courseId), eq(studyBookEditions.guideId, guideId)));
  const version = Number(versionRow?.version ?? 0) + 1;
  const editionId = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(studyBookEditions).values({
        id: editionId, courseId: params.data.courseId, guideId, createdBy: guideId,
        version, status: "draft", presentation: source.presentation,
      });
      await tx.insert(studyBookLocales).values(sourceLocales.map((locale) => ({
        editionId, languageCode: locale.languageCode, title: locale.title,
        introduction: locale.introduction, editorialNote: locale.editorialNote,
        modules: locale.modules, frontMatter: locale.frontMatter,
      })));
    });
  } catch (error) {
    req.log.warn({ err: error, courseId: params.data.courseId }, "Could not create guide course-book draft");
    res.status(409).json({ error: "A draft was created in another session. Refresh and try again." });
    return;
  }
  const created = await buildBookResponse({ ...source, id: editionId, guideId, version, status: "draft" }, "en");
  if (!created) { res.status(500).json({ error: "The new draft could not be loaded." }); return; }
  res.status(201).json(CreateGuideStudyBookDraftResponse.parse(created));
});

router.patch("/guide/study-books/:courseId/draft", requireGuide, json({ limit: "8mb" }), async (req, res): Promise<void> => {
  const params = UpdateGuideStudyBookDraftParams.safeParse(req.params);
  const input = UpdateGuideStudyBookDraftBody.safeParse(req.body);
  const guideId = req.learner!.id;
  if (!params.success || !findCourse(params.data.courseId) || !input.success || !languageCodePattern.test(input.data.languageCode)) {
    res.status(400).json({ error: "Check the course book changes and language code." }); return;
  }
  if (!await guideHasCourse(guideId, params.data.courseId)) { res.status(403).json({ error: "This course is not assigned to you." }); return; }
  const [draft, shared] = await Promise.all([
    latestGuideEdition(guideId, params.data.courseId, "draft"),
    latestSharedEdition(params.data.courseId),
  ]);
  if (!draft || !shared) { res.status(404).json({ error: "Create a private draft before editing." }); return; }
  if (!supportedLayouts.has(input.data.presentation.layoutId) || !supportedLayouts.has(input.data.presentation.coverStyle) ||
    !supportedLayouts.has(input.data.presentation.navigationStyle)) {
    res.status(400).json({ error: "Choose a supported book layout." }); return;
  }
  const [baseLocale] = await db.select().from(studyBookLocales)
    .where(and(eq(studyBookLocales.editionId, shared.id), eq(studyBookLocales.languageCode, input.data.languageCode))).limit(1);
  if (!baseLocale) { res.status(400).json({ error: "Guides can edit existing language editions only." }); return; }
  const updatedModules = studyBookModulesContentSchema.safeParse(input.data.modules);
  if (!updatedModules.success) { res.status(400).json({ error: "The lesson blocks do not match the supported course-book format." }); return; }
  if (!moduleStructureMatches(baseLocale.modules, updatedModules.data)) {
    res.status(400).json({ error: "Keep module IDs, lesson IDs, timing, and order unchanged so learner progress remains valid." }); return;
  }
  let modules: StudyBookModuleContent[];
  try {
    modules = validateStudyModuleHtml(updatedModules.data);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Check the lesson HTML." }); return;
  }
  const [updatedLocale] = await db.insert(studyBookLocales).values({
    editionId: draft.id, languageCode: input.data.languageCode, title: input.data.title,
    introduction: input.data.introduction, editorialNote: input.data.editorialNote,
    modules, updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: [studyBookLocales.editionId, studyBookLocales.languageCode],
    set: {
      title: input.data.title, introduction: input.data.introduction,
      editorialNote: input.data.editorialNote, modules, updatedAt: new Date(),
    },
  }).returning();
  await db.update(studyBookEditions).set({ presentation: input.data.presentation, updatedAt: new Date() })
    .where(eq(studyBookEditions.id, draft.id));
  const response = await buildBookResponse(draft, input.data.languageCode, guideId);
  if (!updatedLocale || !response) { res.status(500).json({ error: "The updated draft could not be loaded." }); return; }
  res.json(UpdateGuideStudyBookDraftResponse.parse({
    ...response, presentation: input.data.presentation,
    availableLanguages: (await localeRows(draft.id)).map((row) => row.languageCode),
  }));
});

router.post("/guide/study-books/:courseId/publish", requireGuide, async (req, res): Promise<void> => {
  const params = PublishGuideStudyBookDraftParams.safeParse(req.params);
  const guideId = req.learner!.id;
  if (!params.success || !findCourse(params.data.courseId)) { res.status(404).json({ error: "Course book not found." }); return; }
  if (!await guideHasCourse(guideId, params.data.courseId)) { res.status(403).json({ error: "This course is not assigned to you." }); return; }
  const draft = await latestGuideEdition(guideId, params.data.courseId, "draft");
  const shared = await latestSharedEdition(params.data.courseId);
  if (!draft || !shared) { res.status(404).json({ error: "Create a draft before publishing." }); return; }
  const [baseLocales, draftLocales] = await Promise.all([localeRows(shared.id), localeRows(draft.id)]);
  const draftLanguages = new Set(draftLocales.map((row) => row.languageCode));
  if (baseLocales.some((row) => !draftLanguages.has(row.languageCode))) {
    res.status(409).json({ error: "The draft must include every language available in the shared book." }); return;
  }
  await db.transaction(async (tx) => {
    await tx.update(studyBookEditions)
      .set({ status: "archived", updatedAt: new Date() })
      .where(and(eq(studyBookEditions.courseId, params.data.courseId), eq(studyBookEditions.guideId, guideId), eq(studyBookEditions.status, "published")));
    await tx.update(studyBookEditions)
      .set({ status: "published", publishedAt: new Date(), updatedAt: new Date() })
      .where(eq(studyBookEditions.id, draft.id));
  });
  const published = await buildBookResponse({ ...draft, status: "published", publishedAt: new Date() }, "en", guideId);
  if (!published) { res.status(500).json({ error: "The published edition could not be loaded." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(PublishGuideStudyBookDraftResponse.parse(published));
});

export default router;
