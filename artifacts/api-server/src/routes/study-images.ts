import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { contentAssets, db } from "@workspace/db";
import { CONTENT_IMAGE_NAME, sendContentObject } from "../lib/content-assets";

const router: IRouter = Router();

/** Study-book images. The row in content_assets names the image; the bytes come from storage. */
router.get("/study-images/:name", async (req, res): Promise<void> => {
  const name = req.params.name;
  if (!CONTENT_IMAGE_NAME.test(name)) { res.status(404).json({ error: "Image not found." }); return; }
  const [asset] = await db.select().from(contentAssets).where(eq(contentAssets.name, name)).limit(1);
  if (!asset) { res.status(404).json({ error: "Image not found." }); return; }
  const etag = `"${asset.sha256}"`;
  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "private, max-age=3600");
  // An SVG opened on its own must not run scripts.
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  if (req.get("if-none-match") === etag) { res.status(304).end(); return; }
  try {
    await sendContentObject(req, res, asset);
  } catch (error) {
    req.log.error({ err: error, name }, "Study image could not be loaded");
    if (res.headersSent) { res.destroy(); return; }
    res.set("Cache-Control", "no-store").status(503).json({ error: "The image could not be loaded." });
  }
});

export default router;
