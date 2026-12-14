import { raw, Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { and, count, desc, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import { db, learners, reelComments, reelLikes, reelSaves, reels, type Reel } from "@workspace/db";
import {
  CreateSuperadminReelBody, CreateSuperadminReelResponse, ListReelsQueryParams, ListReelsResponse,
  ListSuperadminReelsQueryParams, ListSuperadminReelsResponse, UploadSuperadminReelVideoResponse,
  GetReelResponse, UpdateSuperadminReelBody, UpdateSuperadminReelResponse,
  LikeReelResponse, UnlikeReelResponse, SaveReelResponse, UnsaveReelResponse, ListReelCommentsQueryParams, ListReelCommentsResponse,
  CreateReelCommentBody, CreateReelCommentResponse,
} from "@workspace/api-zod";
import { requireLearner, requireSuperadmin } from "../lib/auth";
import { sendContentObject } from "../lib/content-assets";
import { REEL_MAX_BYTES, cleanReelComment, normaliseHashtags } from "../lib/reel-rules";
import { attachReelVideo } from "../lib/reels";

const router: IRouter = Router();
const STUDENT_PAGE = 10;
const ADMIN_PAGE = 20;
const COMMENT_PAGE = 20;
const likeLimit = rateLimit({ windowMs: 60_000, limit: 60, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "You are liking very quickly. Please wait a moment." } });
const commentLimit = rateLimit({ windowMs: 60_000, limit: 6, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Please wait a minute before posting another comment." } });

function requireReelViewer(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "student" && req.learner?.role !== "superadmin") { res.status(403).json({ error: "Reels are for students." }); return; }
    next();
  });
}

type ReelStats = { likeCount: number; commentCount: number; likedByMe: boolean; savedByMe: boolean };
const noStats: ReelStats = { likeCount: 0, commentCount: 0, likedByMe: false, savedByMe: false };

/** Like and comment counts for these reels, and whether this viewer liked and saved each one. */
async function reelStats(ids: string[], viewerId: string): Promise<Map<string, ReelStats>> {
  const stats = new Map(ids.map((id) => [id, { ...noStats }]));
  if (!ids.length) return stats;
  const [likes, comments, mine, saved] = await Promise.all([
    db.select({ reelId: reelLikes.reelId, n: count() }).from(reelLikes).where(inArray(reelLikes.reelId, ids)).groupBy(reelLikes.reelId),
    db.select({ reelId: reelComments.reelId, n: count() }).from(reelComments).where(and(inArray(reelComments.reelId, ids), isNull(reelComments.removedAt))).groupBy(reelComments.reelId),
    db.select({ reelId: reelLikes.reelId }).from(reelLikes).where(and(inArray(reelLikes.reelId, ids), eq(reelLikes.userId, viewerId))),
    db.select({ reelId: reelSaves.reelId }).from(reelSaves).where(and(inArray(reelSaves.reelId, ids), eq(reelSaves.userId, viewerId))),
  ]);
  for (const row of likes) stats.get(row.reelId)!.likeCount = row.n;
  for (const row of comments) stats.get(row.reelId)!.commentCount = row.n;
  for (const row of mine) stats.get(row.reelId)!.likedByMe = true;
  for (const row of saved) stats.get(row.reelId)!.savedByMe = true;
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

function reelView(reel: Reel, stats: ReelStats = noStats) {
  const hasVideo = !!reel.storageKey;
  return {
    id: reel.id, title: reel.title, caption: reel.caption, transcript: reel.transcript, language: reel.language,
    category: reel.category, hashtags: reel.hashtags, durationSeconds: reel.durationSeconds, source: reel.source, hasVideo, hidden: !!reel.hiddenAt, createdAt: reel.createdAt,
    videoUrl: hasVideo ? `/api/reels/${reel.id}/video` : null,
    posterUrl: hasVideo && reel.posterKey ? `/api/reels/${reel.id}/poster` : null,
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
  await db.insert(reelLikes).values({ reelId: reel.id, userId: req.learner!.id }).onConflictDoNothing();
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
  await db.insert(reelSaves).values({ reelId: reel.id, userId: req.learner!.id }).onConflictDoNothing();
  res.json(SaveReelResponse.parse({ saved: true }));
});

router.delete("/reels/:id/save", requireReelViewer, likeLimit, async (req, res): Promise<void> => {
  const reel = await visibleReel(String(req.params.id));
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  await db.delete(reelSaves).where(and(eq(reelSaves.reelId, reel.id), eq(reelSaves.userId, req.learner!.id)));
  res.json(UnsaveReelResponse.parse({ saved: false }));
});

type CommentRow = { id: string; body: string; createdAt: Date; userId: string; authorName: string; authorRole: string };
const commentColumns = {
  id: reelComments.id, body: reelComments.body, createdAt: reelComments.createdAt, userId: reelComments.userId,
  authorName: learners.name, authorRole: learners.role,
};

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
    db.select(commentColumns).from(reelComments).innerJoin(learners, eq(learners.id, reelComments.userId)).where(shown)
      .orderBy(desc(reelComments.createdAt), desc(reelComments.id)).limit(COMMENT_PAGE + 1).offset((page - 1) * COMMENT_PAGE),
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
  const [created] = await db.insert(reelComments).values({ reelId: reel.id, userId: req.learner!.id, body: cleaned.body }).returning({ id: reelComments.id });
  const [row] = await db.select(commentColumns).from(reelComments).innerJoin(learners, eq(learners.id, reelComments.userId)).where(eq(reelComments.id, created!.id)).limit(1);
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

router.post("/superadmin/reels", requireSuperadmin, async (req, res): Promise<void> => {
  const body = CreateSuperadminReelBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Check the reel details: title, transcript, language and category are required." }); return; }
  const [reel] = await db.insert(reels).values({
    ...body.data, title: body.data.title.trim(), caption: body.data.caption.trim(), transcript: body.data.transcript.trim(),
    hashtags: normaliseHashtags(body.data.hashtags), source: "superadmin", createdBy: req.learner!.id,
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
  if (!body.success) { res.status(400).json({ error: "Say whether the reel is hidden." }); return; }
  const id = String(req.params.id);
  // Reels are never deleted: hiding keeps the reel and its video, and showing it again brings it back as it was.
  const [current] = await db.select({ hiddenAt: reels.hiddenAt }).from(reels).where(eq(reels.id, id)).limit(1);
  if (!current) { res.status(404).json({ error: "Reel not found." }); return; }
  const hiddenAt = body.data.hidden ? (current.hiddenAt ?? new Date()) : null;
  const [reel] = await db.update(reels).set({ hiddenAt }).where(eq(reels.id, id)).returning();
  res.json(UpdateSuperadminReelResponse.parse(await reelWithStats(reel!, req.learner!.id)));
});

export default router;
