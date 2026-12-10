/**
 * Copies the seed content (src/content-seed) into the database:
 * documents into content_documents, and images into storage with a row in content_assets.
 *   DATABASE_URL=... pnpm --filter @workspace/scripts run content:seed            (adds what is missing)
 *   DATABASE_URL=... pnpm --filter @workspace/scripts run content:seed -- --force (overwrites with the seed copy)
 * The database is the live copy: without --force, content already there is never replaced.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { contentAssets, contentDocuments, db, pool } from "@workspace/db";
import { seedDocuments } from "../content-seed/index.ts";
import { CONTENT_IMAGE_NAME, contentImageStored, putContentImage } from "../lib/content-assets";

const force = process.argv.includes("--force");
// In development the API server runs from artifacts/api-server, so local images belong under its .local folder.
if (process.env.NODE_ENV !== "production" && !process.env.LOCAL_STORAGE_ROOT) {
  process.env.LOCAL_STORAGE_ROOT = fileURLToPath(new URL("../../.local/storage", import.meta.url));
}

const documents = seedDocuments();
const insert = db.insert(contentDocuments).values(documents);
const written = await (force
  ? insert.onConflictDoUpdate({
    target: [contentDocuments.kind, contentDocuments.key],
    set: { body: sql`excluded.body`, position: sql`excluded.position`, updatedAt: sql`now()` },
  })
  : insert.onConflictDoNothing()
).returning({ key: contentDocuments.key });
console.log(`Documents: ${force ? "wrote" : "added"} ${written.length} of ${documents.length}.`);

const imageDir = new URL("../content-seed/images/", import.meta.url);
const existing = new Map((await db.select({ name: contentAssets.name, storageKey: contentAssets.storageKey }).from(contentAssets))
  .map((row) => [row.name, row.storageKey]));
let uploaded = 0;
for (const name of readdirSync(imageDir).sort()) {
  if (!CONTENT_IMAGE_NAME.test(name)) { console.warn(`Skipped ${name}: use lower-case letters, digits and hyphens.`); continue; }
  const storageKey = existing.get(name);
  // A row seeded from another machine still needs the bytes in this server's storage.
  if (storageKey && !force && await contentImageStored(storageKey)) continue;
  const bytes = readFileSync(new URL(name, imageDir));
  if (storageKey && !force) {
    // Keep the database's choice of image: only restore its bytes when the seed copy is that same image.
    const restored = await putContentImage(name, bytes);
    if (restored.storageKey !== storageKey) console.warn(`${name}: the database points to a different image that this storage lacks; left as is.`);
    else uploaded++;
    continue;
  }
  const asset = await putContentImage(name, bytes);
  await db.insert(contentAssets).values(asset).onConflictDoUpdate({
    target: contentAssets.name,
    set: { contentType: asset.contentType, size: asset.size, sha256: asset.sha256, storageKey: asset.storageKey, updatedAt: sql`now()` },
  });
  uploaded++;
}
console.log(`Images: uploaded ${uploaded}.`);
await pool.end();
