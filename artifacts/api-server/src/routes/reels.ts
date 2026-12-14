import { raw, Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { and, desc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import { db, reels, type Reel } from "@workspace/db";
import {
  CreateSuperadminReelBody, CreateSuperadminReelResponse, ListReelsQueryParams, ListReelsResponse,
  ListSuperadminReelsQueryParams, ListSuperadminReelsResponse, UploadSuperadminReelVideoResponse,
  GetReelResponse, UpdateSuperadminReelBody, UpdateSuperadminReelResponse,
} from "@workspace/api-zod";
import { requireLearner, requireSuperadmin } from "../lib/auth";
import { sendContentObject } from "../lib/content-assets";
import { REEL_MAX_BYTES, normaliseHashtags } from "../lib/reel-rules";
import { attachReelVideo } from "../lib/reels";

const router: IRouter = Router();
const STUDENT_PAGE = 10;
const ADMIN_PAGE = 20;

function requireReelViewer(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "student" && req.learner?.role !== "superadmin") { res.status(403).json({ error: "Reels are for students." }); return; }
    next();
  });
}

function reelView(reel: Reel) {
  const hasVideo = !!reel.storageKey;
  return {
    id: reel.id, title: reel.title, caption: reel.caption, transcript: reel.transcript, language: reel.language,
    category: reel.category, hashtags: reel.hashtags, durationSeconds: reel.durationSeconds, source: reel.source, hasVideo, hidden: !!reel.hiddenAt, createdAt: reel.createdAt,
    videoUrl: hasVideo ? `/api/reels/${reel.id}/video` : null,
    posterUrl: hasVideo && reel.posterKey ? `/api/reels/${reel.id}/poster` : null,
  };
}

async function reelPage(where: SQL | undefined, page: number, size: number) {
  // One extra row says whether there is a next page.
  const rows = await db.select().from(reels).where(where).orderBy(desc(reels.createdAt), desc(reels.id)).limit(size + 1).offset((page - 1) * size);
  return { reels: rows.slice(0, size).map(reelView), nextPage: rows.length > size ? page + 1 : null };
}

router.get("/reels", requireReelViewer, async (req, res): Promise<void> => {
  const query = ListReelsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose a supported language." }); return; }
  const language = query.data.language ?? "all";
  const where = and(isNotNull(reels.storageKey), isNull(reels.hiddenAt), language === "all" ? undefined : eq(reels.language, language));
  res.set("Cache-Control", "private, no-store");
  res.json(ListReelsResponse.parse(await reelPage(where, query.data.page ?? 1, STUDENT_PAGE)));
});

// One reel, for a shared link: only a ready reel that is not hidden.
router.get("/reels/:id", requireReelViewer, async (req, res): Promise<void> => {
  const [reel] = await db.select().from(reels).where(and(eq(reels.id, String(req.params.id)), isNotNull(reels.storageKey), isNull(reels.hiddenAt))).limit(1);
  if (!reel) { res.status(404).json({ error: "This reel is not available." }); return; }
  res.set("Cache-Control", "private, no-store");
  res.json(GetReelResponse.parse(reelView(reel)));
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
      : { storageKey, contentType: "image/jpeg", size: 0 });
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
  res.json(ListSuperadminReelsResponse.parse(await reelPage(undefined, query.data.page ?? 1, ADMIN_PAGE)));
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
    res.json(UploadSuperadminReelVideoResponse.parse(reelView(reel!)));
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
  res.json(UpdateSuperadminReelResponse.parse(reelView(reel!)));
});

export default router;
