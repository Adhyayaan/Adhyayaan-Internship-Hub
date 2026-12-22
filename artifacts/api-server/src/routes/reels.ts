import { raw, Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { sharedStore } from "../lib/shared-limits";
import { and, count, countDistinct, desc, eq, gte, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db, reelComments, reelEvents, reelInteractions, reelLikes, reelSaves, reels, type Reel } from "@workspace/db";
import { coursesV1, identityV1 } from "@workspace/contracts";
import { emitEvent } from "../lib/events";
import { rpc } from "../lib/rpc/client";
import {
  CreateSuperadminReelBody, CreateSuperadminReelResponse, ListReelsQueryParams, ListReelsResponse,
  ListSuperadminReelsQueryParams, ListSuperadminReelsResponse, UploadSuperadminReelVideoResponse,
  GetReelResponse, UpdateSuperadminReelBody, UpdateSuperadminReelResponse,
  LikeReelResponse, UnlikeReelResponse, SaveReelResponse, UnsaveReelResponse, ListReelCommentsQueryParams, ListReelCommentsResponse,
  CreateReelCommentBody, CreateReelCommentResponse, TrackReelBody, TrackReelResponse, GetReelsLearnedTodayResponse,
  GetSuperadminReelAnalyticsQueryParams, GetSuperadminReelAnalyticsResponse, SearchSuperadminReelLinkTargetsQueryParams,
  SearchSuperadminReelLinkTargetsResponse,
} from "@workspace/api-zod";
import { requireLearner, requireSuperadmin } from "../lib/auth";
import { sendContentObject } from "../lib/content-assets";
import { REEL_MAX_BYTES, cleanReelComment, normaliseHashtags } from "../lib/reel-rules";
import { attachReelVideo } from "../lib/reels";
import { courses, findCourse } from "../lib/catalog";
import { analyticsSince, cleanWatchSeconds, completionRate, ctaLabelFor, languageSummary, type ReelLinkType } from "../lib/reel-learning";

const router: IRouter = Router();
const STUDENT_PAGE = 10;
const ADMIN_PAGE = 20;
const COMMENT_PAGE = 20;
const likeLimit = rateLimit({ store: sharedStore("reels-like"), windowMs: 60_000, limit: 60, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "You are liking very quickly. Please wait a moment." } });
const trackLimit = rateLimit({ store: sharedStore("reels-track"), windowMs: 60_000, limit: 120, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many updates. Please wait a moment." } });
const REEL_LANGUAGES = ["en", "bn", "hi"] as const;
/** Midnight today, India time: the start of "today" for every learning rule. */
const indiaMidnight = sql`(date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`;
const commentLimit = rateLimit({ store: sharedStore("reels-comment"), windowMs: 60_000, limit: 6, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Please wait a minute before posting another comment." } });

function requireReelViewer(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "student" && req.learner?.role !== "superadmin") { res.status(403).json({ error: "Reels are for students." }); return; }
    next();
  });
}

type ReelStats = { likeCount: number; commentCount: number; likedByMe: boolean; savedByMe: boolean; isWatched: boolean };
const noStats: ReelStats = { likeCount: 0, commentCount: 0, likedByMe: false, savedByMe: false, isWatched: false };

/** Like and comment counts for these reels, and whether this viewer liked and saved each one. */
async function reelStats(ids: string[], viewerId: string): Promise<Map<string, ReelStats>> {
  const stats = new Map(ids.map((id) => [id, { ...noStats }]));
  if (!ids.length) return stats;
  const [likes, comments, mine, saved, watched] = await Promise.all([
    db.select({ reelId: reelLikes.reelId, n: count() }).from(reelLikes).where(inArray(reelLikes.reelId, ids)).groupBy(reelLikes.reelId),
    db.select({ reelId: reelComments.reelId, n: count() }).from(reelComments).where(and(inArray(reelComments.reelId, ids), isNull(reelComments.removedAt))).groupBy(reelComments.reelId),
    db.select({ reelId: reelLikes.reelId }).from(reelLikes).where(and(inArray(reelLikes.reelId, ids), eq(reelLikes.userId, viewerId))),
    db.select({ reelId: reelSaves.reelId }).from(reelSaves).where(and(inArray(reelSaves.reelId, ids), eq(reelSaves.userId, viewerId))),
    db.select({ reelId: reelInteractions.reelId }).from(reelInteractions)
      .where(and(inArray(reelInteractions.reelId, ids), eq(reelInteractions.userId, viewerId), isNotNull(reelInteractions.completedAt))),
  ]);
  for (const row of likes) stats.get(row.reelId)!.likeCount = row.n;
  for (const row of comments) stats.get(row.reelId)!.commentCount = row.n;
  for (const row of mine) stats.get(row.reelId)!.likedByMe = true;
  for (const row of saved) stats.get(row.reelId)!.savedByMe = true;
  for (const row of watched) stats.get(row.reelId)!.isWatched = true;
  return stats;
}

async function reelWithStats(reel: Reel, viewerId: string) {
  return reelView(reel, (await reelStats([reel.id], viewerId)).get(reel.id));
}

/** A ready reel that students can see, or null. */
async function visibleReel(id: string) {
  const [reel] = await db.select({ id: reels.id }).from(reels).where(and(eq(reels.id, id), isNotNull(reels.storageKey), isNull(reels.hiddenAt))).limit(1);
  return reel ?? null;
}

async function likeCountOf(reelId: string) {
  const [row] = await db.select({ n: count() }).from(reelLikes).where(eq(reelLikes.reelId, reelId));
  return row?.n ?? 0;
}

/** The lesson or practice set a reel leads to, as students see it. */
function linkedResource(reel: Reel) {
  const type = reel.linkedType;
  if (type !== "lesson" && type !== "practice") return null;
  const id = type === "lesson" ? reel.linkedLessonId : reel.linkedPracticeSetId;
  if (!id || !reel.linkedCourseId) return null;
  return { type, id, courseId: reel.linkedCourseId, title: reel.linkedTitle ?? "", ctaLabel: ctaLabelFor(type, reel.linkedCtaLabel) };
}

/** Lessons in published shared study books (Courses'), as rows with snake_case names. Courses down: the call fails. */
async function findLessons(filter: { q?: string; courseId?: string; lessonId?: string }, limit: number) {
  const { lessons } = await rpc("reels", "courses", coursesV1.StudyBookService).findLessons({
    query: filter.q ?? "", courseId: filter.courseId ?? "", lessonId: filter.lessonId ?? "", limit,
  });
  return lessons.map((row) => ({ course_id: row.courseId, lesson_id: row.lessonId, title: row.title, module_title: row.moduleTitle }));
}

type LinkInput = { type: ReelLinkType; courseId: string; lessonId?: string };

/** Checks a link the superadmin chose and returns the columns to store, with the title as it is now. */
async function resolveLink(link: LinkInput | null, ctaLabel: string | null | undefined) {
  if (!link) return { ok: true as const, values: { linkedType: null, linkedCourseId: null, linkedLessonId: null, linkedPracticeSetId: null, linkedTitle: null, linkedCtaLabel: null } };
  const course = findCourse(link.courseId);
  if (!course) return { ok: false as const, error: "That course does not exist." };
  const label = ctaLabel?.trim() ? ctaLabel.trim().slice(0, 40) : null;
  if (link.type === "practice") {
    return { ok: true as const, values: { linkedType: "practice", linkedCourseId: course.id, linkedLessonId: null, linkedPracticeSetId: course.id, linkedTitle: `Practice: ${course.title}`, linkedCtaLabel: label } };
  }
  if (!link.lessonId) return { ok: false as const, error: "Choose a lesson to link." };
  const [lesson] = await findLessons({ courseId: course.id, lessonId: link.lessonId }, 1);
  if (!lesson) return { ok: false as const, error: "That lesson is not in a published study book." };
  return { ok: true as const, values: { linkedType: "lesson", linkedCourseId: course.id, linkedLessonId: lesson.lesson_id, linkedPracticeSetId: null, linkedTitle: lesson.title, linkedCtaLabel: label } };
}

/** Reels students can see now. */
const readyAndVisible = and(isNotNull(reels.storageKey), isNull(reels.hiddenAt));

async function learnedToday(userId: string) {
  return db.select({ id: reels.id, title: reels.title }).from(reelInteractions).innerJoin(reels, eq(reels.id, reelInteractions.reelId))
    .where(and(eq(reelInteractions.userId, userId), gte(reelInteractions.completedAt, indiaMidnight)))
    .orderBy(desc(reelInteractions.completedAt)).limit(50);
}

function reelView(reel: Reel, stats: ReelStats = noStats) {
  const hasVideo = !!reel.storageKey;
  return {
    id: reel.id, title: reel.title, caption: reel.caption, transcript: reel.transcript, language: reel.language,
    category: reel.category, hashtags: reel.hashtags, durationSeconds: reel.durationSeconds, source: reel.source, hasVideo, hidden: !!reel.hiddenAt, createdAt: reel.createdAt,
    videoUrl: hasVideo ? `/api/reels/${reel.id}/video` : null,
    posterUrl: hasVideo && reel.posterKey ? `/api/reels/${reel.id}/poster` : null,
    linkedResource: linkedResource(reel),
    ...stats,
  };
}

async function reelPage(where: SQL | undefined, page: number, size: number, viewerId: string, savedOnly = false) {
  // One extra row says whether there is a next page. Saved reels come most recently saved first.
  const rows = savedOnly
    ? (await db.select({ reel: reels }).from(reelSaves).innerJoin(reels, eq(reels.id, reelSaves.reelId))
      .where(and(eq(reelSaves.userId, viewerId), where)).orderBy(desc(reelSaves.createdAt), desc(reels.id)).limit(size + 1).offset((page - 1) * size)).map((row) => row.reel)
    : await db.select().from(reels).where(where).orderBy(desc(reels.createdAt), desc(reels.id)).limit(size + 1).offset((page - 1) * size);
  const shown = rows.slice(0, size);
  const stats = await reelStats(shown.map((reel) => reel.id), viewerId);
  return { reels: shown.map((reel) => reelView(reel, stats.get(reel.id))), nextPage: rows.length > size ? page + 1 : null };
}

router.get("/reels", requireReelViewer, async (req, res): Promise<void> => {
  const query = ListReelsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose a supported language." }); return; }
  const language = query.data.language ?? "all";
  const where = and(isNotNull(reels.storageKey), isNull(reels.hiddenAt), language === "all" ? undefined : eq(reels.language, language));
  res.set("Cache-Control", "private, no-store");
  // Read the flag as written: a generic boolean parse would take "false" as true.
  const savedOnly = req.query.saved === "true";
  res.json(ListReelsResponse.parse(await reelPage(where, query.data.page ?? 1, STUDENT_PAGE, req.learner!.id, savedOnly)));
});

// What this student finished today (India time), and how many of the reels on offer they have finished.
router.get("/reels/learned-today", requireReelViewer, async (req, res): Promise<void> => {
  const userId = req.learner!.id;
  const [today, [watched], [total]] = await Promise.all([
    learnedToday(userId),
    db.select({ n: count() }).from(reelInteractions).innerJoin(reels, eq(reels.id, reelInteractions.reelId))
      .where(and(eq(reelInteractions.userId, userId), isNotNull(reelInteractions.completedAt), readyAndVisible)),
    db.select({ n: count() }).from(reels).where(readyAndVisible),
  ]);
  res.set("Cache-Control", "private, no-store");
  res.json(GetReelsLearnedTodayResponse.parse({ reelsCompletedToday: today.length, reels: today, watchedCount: watched?.n ?? 0, totalCount: total?.n ?? 0 }));
});

// One row per student and reel. A view (2 seconds of play) and a finish are kept once; watch time keeps the longest; shares add up.
// Shares and next-step taps are also logged one by one, so the analytics can count them by date.
router.post("/reels/:id/track", requireReelViewer, trackLimit, async (req, res): Promise<void> => {
  const body = TrackReelBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Unknown reel event." }); return; }
  const [reel] = await db.select({ id: reels.id, language: reels.language }).from(reels)
    .where(and(eq(reels.id, String(req.params.id)), readyAndVisible)).limit(1);
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  const userId = req.learner!.id;
  const { event } = body.data;
  const seconds = cleanWatchSeconds(body.data.watchDurationSec);
  const now = new Date();
  const watching = event === "view" || event === "complete";
  const REEL_EVENT = { view: "reel.watched", complete: "reel.finished", share: "reel.shared", cta: "reel.cta_opened" } as const;
  await db.transaction(async (tx) => {
    await tx.insert(reelInteractions).values({
      userId, reelId: reel.id, language: reel.language,
      viewedAt: watching ? now : null, completedAt: event === "complete" ? now : null,
      watchDurationSec: seconds, sharedCount: event === "share" ? 1 : 0,
    }).onConflictDoUpdate({
      target: [reelInteractions.userId, reelInteractions.reelId],
      set: {
        viewedAt: watching ? sql`coalesce(${reelInteractions.viewedAt}, ${now})` : sql`${reelInteractions.viewedAt}`,
        completedAt: event === "complete" ? sql`coalesce(${reelInteractions.completedAt}, ${now})` : sql`${reelInteractions.completedAt}`,
        watchDurationSec: sql`greatest(${reelInteractions.watchDurationSec}, ${seconds})`,
        sharedCount: event === "share" ? sql`${reelInteractions.sharedCount} + 1` : sql`${reelInteractions.sharedCount}`,
        updatedAt: now,
      },
    });
    if (event === "share" || event === "cta") await tx.insert(reelEvents).values({ reelId: reel.id, userId, type: event });
    await emitEvent(tx, {
      type: REEL_EVENT[event], learnerId: userId, payload: { reelId: reel.id, watchSeconds: seconds },
      // A reel counts as finished once per learner, however often it is replayed.
      key: event === "complete" ? `${userId}:${reel.id}` : undefined,
    });
  });
  const [[row], today] = await Promise.all([
    db.select({ completedAt: reelInteractions.completedAt }).from(reelInteractions)
      .where(and(eq(reelInteractions.userId, userId), eq(reelInteractions.reelId, reel.id))).limit(1),
    learnedToday(userId),
  ]);
  res.json(TrackReelResponse.parse({ watched: !!row?.completedAt, completedAt: row?.completedAt?.toISOString() ?? null, learnedTodayCount: today.length }));
});

// One reel, for a shared link: only a ready reel that is not hidden.
router.get("/reels/:id", requireReelViewer, async (req, res): Promise<void> => {
  const [reel] = await db.select().from(reels).where(and(eq(reels.id, String(req.params.id)), isNotNull(reels.storageKey), isNull(reels.hiddenAt))).limit(1);
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(GetReelResponse.parse(await reelWithStats(reel, req.learner!.id)));
});

// Likes: one per student per reel. Liking twice, or unliking a reel you have not liked, changes nothing.
router.put("/reels/:id/like", requireReelViewer, likeLimit, async (req, res): Promise<void> => {
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  await db.transaction(async (tx) => {
    await tx.insert(reelLikes).values({ reelId: reel.id, userId: req.learner!.id }).onConflictDoNothing();
    await emitEvent(tx, { type: "reel.liked", learnerId: req.learner!.id, key: `${req.learner!.id}:${reel.id}`, payload: { reelId: reel.id } });
  });
  res.json(LikeReelResponse.parse({ liked: true, likeCount: await likeCountOf(reel.id) }));
});

router.delete("/reels/:id/like", requireReelViewer, likeLimit, async (req, res): Promise<void> => {
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  await db.delete(reelLikes).where(and(eq(reelLikes.reelId, reel.id), eq(reelLikes.userId, req.learner!.id)));
  res.json(UnlikeReelResponse.parse({ liked: false, likeCount: await likeCountOf(reel.id) }));
});

// Saves: a student's own list of reels to watch again. Saving twice, or unsaving a reel you have not saved, changes nothing.
router.put("/reels/:id/save", requireReelViewer, likeLimit, async (req, res): Promise<void> => {
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  await db.transaction(async (tx) => {
    await tx.insert(reelSaves).values({ reelId: reel.id, userId: req.learner!.id }).onConflictDoNothing();
    await emitEvent(tx, { type: "reel.saved", learnerId: req.learner!.id, key: `${req.learner!.id}:${reel.id}`, payload: { reelId: reel.id } });
  });
  res.json(SaveReelResponse.parse({ saved: true }));
});

router.delete("/reels/:id/save", requireReelViewer, likeLimit, async (req, res): Promise<void> => {
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  await db.delete(reelSaves).where(and(eq(reelSaves.reelId, reel.id), eq(reelSaves.userId, req.learner!.id)));
  res.json(UnsaveReelResponse.parse({ saved: false }));
});

type CommentRow = { id: string; body: string; createdAt: Date; userId: string; authorName: string; authorRole: string };
const commentColumns = { id: reelComments.id, body: reelComments.body, createdAt: reelComments.createdAt, userId: reelComments.userId };

/** Adds each author's name and role (Identity's); comments whose author account is gone are left out. */
async function withAuthors(rows: Omit<CommentRow, "authorName" | "authorRole">[]): Promise<CommentRow[]> {
  const ids = [...new Set(rows.map((row) => row.userId))];
  const { learners: people } = ids.length ? await rpc("reels", "identity", identityV1.IdentityService).batchGetLearners({ learnerIds: ids }) : { learners: [] };
  const byId = new Map(people.map((person) => [person.id, person]));
  return rows.flatMap((row) => {
    const author = byId.get(row.userId);
    return author ? [{ ...row, authorName: author.name, authorRole: author.role }] : [];
  });
}

function commentView(row: CommentRow, viewer: { id: string; role: string }) {
  const mine = row.userId === viewer.id;
  return {
    id: row.id, body: row.body, createdAt: row.createdAt,
    authorName: row.authorName.trim() || "Student", authorIsTeam: row.authorRole === "superadmin",
    mine, canDelete: mine || viewer.role === "superadmin",
  };
}

router.get("/reels/:id/comments", requireReelViewer, async (req, res): Promise<void> => {
  const query = ListReelCommentsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Invalid page." }); return; }
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  const page = query.data.page ?? 1;
  const shown = and(eq(reelComments.reelId, reel.id), isNull(reelComments.removedAt));
  const [rows, [total]] = await Promise.all([
    db.select(commentColumns).from(reelComments).where(shown)
      .orderBy(desc(reelComments.createdAt), desc(reelComments.id)).limit(COMMENT_PAGE + 1).offset((page - 1) * COMMENT_PAGE)
      .then(withAuthors),
    db.select({ n: count() }).from(reelComments).where(shown),
  ]);
  res.set("Cache-Control", "private, no-store");
  res.json(ListReelCommentsResponse.parse({
    comments: rows.slice(0, COMMENT_PAGE).map((row) => commentView(row, req.learner!)),
    nextPage: rows.length > COMMENT_PAGE ? page + 1 : null,
    total: total?.n ?? 0,
  }));
});

router.post("/reels/:id/comments", requireReelViewer, commentLimit, async (req, res): Promise<void> => {
  const body = CreateReelCommentBody.safeParse(req.body);
  const cleaned = body.success ? cleanReelComment(body.data.body) : { ok: false as const, error: "Write a comment first." };
  if (!cleaned.ok) { res.status(400).json({ error: cleaned.error }); return; }
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  const [created] = await db.transaction(async (tx) => {
    const inserted = await tx.insert(reelComments).values({ reelId: reel.id, userId: req.learner!.id, body: cleaned.body }).returning({ id: reelComments.id });
    // The comment text stays in Reels; Profile learns only that a comment was written.
    await emitEvent(tx, { type: "reel.commented", learnerId: req.learner!.id, key: inserted[0]!.id, payload: { reelId: reel.id, commentId: inserted[0]!.id } });
    return inserted;
  });
  const [row] = await withAuthors(await db.select(commentColumns).from(reelComments).where(eq(reelComments.id, created!.id)).limit(1));
  res.status(201).json(CreateReelCommentResponse.parse(commentView(row!, req.learner!)));
});

// Students remove their own comments; the superadmin can remove any. The row is kept with removedAt set.
router.delete("/reels/:id/comments/:commentId", requireReelViewer, async (req, res): Promise<void> => {
  const [comment] = await db.select({ userId: reelComments.userId }).from(reelComments)
    .where(and(eq(reelComments.id, String(req.params.commentId)), eq(reelComments.reelId, String(req.params.id)), isNull(reelComments.removedAt))).limit(1);
  if (!comment) { res.status(404).json({ error: "This comment is no longer here." }); return; }
  if (comment.userId !== req.learner!.id && req.learner!.role !== "superadmin") { res.status(403).json({ error: "You can only remove your own comments." }); return; }
  await db.update(reelComments).set({ removedAt: new Date(), removedBy: req.learner!.id }).where(eq(reelComments.id, String(req.params.commentId)));
  res.status(204).end();
});

router.get("/reels/:id/:file", requireReelViewer, async (req, res): Promise<void> => {
  const file = String(req.params.file);
  if (file !== "video" && file !== "poster") { res.status(404).json({ error: "Reel not found." }); return; }
  // As with lesson videos, only a player may fetch the video; browsers that send no Sec-Fetch-Dest are let through.
  const dest = req.get("sec-fetch-dest");
  if (file === "video" && dest && dest !== "video" && dest !== "audio") { res.status(403).json({ error: "Reels play only inside Adhyayaan." }); return; }
  const [reel] = await db.select().from(reels).where(eq(reels.id, String(req.params.id))).limit(1);
  const storageKey = file === "video" ? reel?.storageKey : reel?.storageKey && reel.posterKey;
  // Students cannot load a hidden reel; the superadmin still can, to preview it.
  if (!reel || !storageKey || (reel.hiddenAt && req.learner?.role !== "superadmin")) { res.status(404).json({ error: "Reel not found." }); return; }
  try {
    res.set("Cache-Control", "private, max-age=3600").set("X-Content-Type-Options", "nosniff");
    await sendContentObject(req, res, file === "video"
      ? { storageKey, contentType: reel.contentType ?? "video/mp4", size: reel.size ?? 0 }
      : { storageKey, contentType: "image/jpeg", size: 0 }, { limitOpenEndedRange: file !== "video" });
  } catch (error) {
    req.log.error({ err: error, reelId: reel.id, file }, "Reel could not be loaded");
    if (res.headersSent) { res.destroy(); return; }
    res.set("Cache-Control", "no-store").status(503).json({ error: "The reel could not be loaded. Please try again." });
  }
});

router.get("/superadmin/reels", requireSuperadmin, async (req, res): Promise<void> => {
  const query = ListSuperadminReelsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Invalid page." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(ListSuperadminReelsResponse.parse(await reelPage(undefined, query.data.page ?? 1, ADMIN_PAGE, req.learner!.id)));
});

// Per reel and per language: students who watched (2 seconds) and finished in the window, shares, and students who opened the next step.
router.get("/superadmin/reels/analytics", requireSuperadmin, async (req, res): Promise<void> => {
  const query = GetSuperadminReelAnalyticsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose a date range and language." }); return; }
  const dateRange = query.data.dateRange ?? "30d";
  const language = query.data.language ?? "all";
  const since = analyticsSince(dateRange);
  const reelWhere = language === "all" ? undefined : eq(reels.language, language);
  const viewedInRange = since ? gte(reelInteractions.viewedAt, since) : isNotNull(reelInteractions.viewedAt);
  const eventsInRange = (type: string) => and(eq(reelEvents.type, type), since ? gte(reelEvents.createdAt, since) : undefined);
  const [all, watching, shares, taps] = await Promise.all([
    db.select().from(reels).where(reelWhere).orderBy(desc(reels.createdAt)),
    db.select({
      reelId: reelInteractions.reelId, views: count(),
      completions: sql<number>`count(${reelInteractions.completedAt})::int`,
    }).from(reelInteractions).where(viewedInRange).groupBy(reelInteractions.reelId),
    db.select({ reelId: reelEvents.reelId, n: count() }).from(reelEvents).where(eventsInRange("share")).groupBy(reelEvents.reelId),
    db.select({ reelId: reelEvents.reelId, n: countDistinct(reelEvents.userId) }).from(reelEvents).where(eventsInRange("cta")).groupBy(reelEvents.reelId),
  ]);
  const watchedBy = new Map(watching.map((row) => [row.reelId, row]));
  const sharesBy = new Map(shares.map((row) => [row.reelId, row.n]));
  const tapsBy = new Map(taps.map((row) => [row.reelId, row.n]));
  const rows = all.map((reel) => {
    const views = watchedBy.get(reel.id)?.views ?? 0;
    const completions = Number(watchedBy.get(reel.id)?.completions ?? 0);
    return {
      reelId: reel.id, title: reel.title, language: reel.language, topicTag: reel.category,
      linkedResourceTitle: linkedResource(reel)?.title ?? null, hidden: !!reel.hiddenAt,
      views, completions, completionRate: completionRate(views, completions),
      shares: sharesBy.get(reel.id) ?? 0, practiceClickThroughs: tapsBy.get(reel.id) ?? 0,
    };
  });
  const ready = new Set(all.filter((reel) => reel.storageKey && !reel.hiddenAt).map((reel) => reel.id));
  const languages = languageSummary(rows.map((row) => ({ ...row, ready: ready.has(row.reelId) })), language === "all" ? REEL_LANGUAGES : [language]);
  res.set("Cache-Control", "private, no-store");
  res.json(GetSuperadminReelAnalyticsResponse.parse({ dateRange, language, reels: rows, languages }));
});

// Lessons from published study books, or courses' practice sets, for the "next step" link on a reel.
router.get("/superadmin/reels/link-targets", requireSuperadmin, async (req, res): Promise<void> => {
  const query = SearchSuperadminReelLinkTargetsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose lesson or practice." }); return; }
  const q = (query.data.q ?? "").trim();
  res.set("Cache-Control", "private, no-store");
  if (query.data.type === "practice") {
    const needle = q.toLowerCase();
    const targets = courses.filter((course) => !needle || course.title.toLowerCase().includes(needle) || course.id === q).slice(0, 20)
      .map((course) => ({ type: "practice" as const, courseId: course.id, lessonId: null, title: `Practice: ${course.title}`, context: `Course ${course.id}` }));
    res.json(SearchSuperadminReelLinkTargetsResponse.parse({ targets }));
    return;
  }
  const lessons = await findLessons({ q: q || undefined }, 20);
  const targets = lessons.map((lesson) => ({
    type: "lesson" as const, courseId: lesson.course_id, lessonId: lesson.lesson_id, title: lesson.title,
    context: [findCourse(lesson.course_id)?.title ?? `Course ${lesson.course_id}`, lesson.module_title].filter(Boolean).join(" · "),
  }));
  res.json(SearchSuperadminReelLinkTargetsResponse.parse({ targets }));
});

router.post("/superadmin/reels", requireSuperadmin, async (req, res): Promise<void> => {
  const body = CreateSuperadminReelBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Check the reel details: title, transcript, language and category are required." }); return; }
  const { link, ctaLabel, ...details } = body.data;
  const linked = await resolveLink(link ?? null, ctaLabel);
  if (!linked.ok) { res.status(400).json({ error: linked.error }); return; }
  const [reel] = await db.insert(reels).values({
    ...details, title: details.title.trim(), caption: details.caption.trim(), transcript: details.transcript.trim(),
    hashtags: normaliseHashtags(details.hashtags), source: "superadmin", createdBy: req.learner!.id, ...linked.values,
  }).returning();
  res.status(201).json(CreateSuperadminReelResponse.parse(reelView(reel!)));
});

router.put("/superadmin/reels/:id/video", requireSuperadmin, (req, res, next) => {
  if (Number(req.get("content-length")) > REEL_MAX_BYTES) { res.status(413).json({ error: "Reels can be at most 60 MB." }); return; }
  next();
}, raw({ type: () => true, limit: REEL_MAX_BYTES, inflate: false }), async (req, res): Promise<void> => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) { res.status(400).json({ error: "Choose an MP4 video to upload." }); return; }
  const id = String(req.params.id);
  try {
    const result = await attachReelVideo(id, req.body, (error) => req.log.warn({ err: error, reelId: id }, "Reel poster could not be made"));
    if (result === "not-found") { res.status(404).json({ error: "Reel not found." }); return; }
    if (result === "exists") { res.status(409).json({ error: "This reel already has a video. Delete it and upload again to replace it." }); return; }
    if (typeof result === "object") { res.status(400).json({ error: result.error }); return; }
    const [reel] = await db.select().from(reels).where(eq(reels.id, id)).limit(1);
    res.json(UploadSuperadminReelVideoResponse.parse(await reelWithStats(reel!, req.learner!.id)));
  } catch (error) {
    req.log.error({ err: error, reelId: id }, "Reel video could not be stored");
    res.status(503).json({ error: "The video could not be stored. Please try again." });
  }
});

router.patch("/superadmin/reels/:id", requireSuperadmin, async (req, res): Promise<void> => {
  const body = UpdateSuperadminReelBody.safeParse(req.body);
  if (!body.success || !Object.keys(body.data).length) { res.status(400).json({ error: "Nothing to change." }); return; }
  const id = String(req.params.id);
  // Reels are never deleted: hiding keeps the reel and its video, and showing it again brings it back as it was.
  const [current] = await db.select().from(reels).where(eq(reels.id, id)).limit(1);
  if (!current) { res.status(404).json({ error: "Reel not found." }); return; }
  const changes: Partial<typeof reels.$inferInsert> = {};
  if (body.data.hidden !== undefined) changes.hiddenAt = body.data.hidden ? (current.hiddenAt ?? new Date()) : null;
  if (body.data.language) changes.language = body.data.language;
  if (body.data.link !== undefined) {
    const linked = await resolveLink(body.data.link, body.data.ctaLabel ?? current.linkedCtaLabel);
    if (!linked.ok) { res.status(400).json({ error: linked.error }); return; }
    Object.assign(changes, linked.values);
  } else if (body.data.ctaLabel !== undefined) {
    changes.linkedCtaLabel = body.data.ctaLabel?.trim() ? body.data.ctaLabel.trim().slice(0, 40) : null;
  }
  const [reel] = await db.update(reels).set(changes).where(eq(reels.id, id)).returning();
  res.json(UpdateSuperadminReelResponse.parse(await reelWithStats(reel!, req.learner!.id)));
});

export default router;
