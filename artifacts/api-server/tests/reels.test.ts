import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = "production";
process.env.PUBLIC_APP_ORIGIN = "https://example.test";
process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "http://127.0.0.1:1";
process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "test-config";
delete process.env.S3_BUCKET; // Stored files use the temporary local folder below, never a real bucket.

await (await import("../src/single-process")).startSingleProcess();
const { createSession } = await import("../src/lib/identity/sessions");
const [{ default: app }, schema, { hashPassword }, { eq, inArray }] = await Promise.all([
  import("../src/app"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"),
]);
const { db, pool, learners, reels, reelComments } = schema;
// Rate limits are shared in the database now; start each test file with fresh counters.
await db.delete(schema.serviceRateLimits);

const hasFfmpeg = (() => { try { execFileSync("ffprobe", ["-version"]); execFileSync("ffmpeg", ["-version"]); return true; } catch { return false; } })();

test("reels: students watch ready reels, the superadmin uploads and deletes", { timeout: 60_000 }, async (t) => {
  const storageRoot = await mkdtemp(join(tmpdir(), "adhyayaan-reels-test-"));
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STORAGE_ROOT = storageRoot;
  const server = createServer(app);
  const accounts: string[] = [];
  t.after(async () => {
    try {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (accounts.length) {
        await db.delete(reels).where(inArray(reels.createdBy, accounts));
        await db.delete(learners).where(inArray(learners.id, accounts));
      }
    } finally {
      await pool.end();
      await rm(storageRoot, { recursive: true, force: true });
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;

  const passwordHash = await hashPassword("test account password");
  async function account(role: "student" | "guide" | "superadmin") {
    const id = randomUUID();
    await db.insert(learners).values({ id, email: `${id}@example.test`, role, passwordHash, name: role, college: "Test College", discipline: "General" });
    accounts.push(id);
    let cookie = "";
    await createSession({ cookies: {} } as never, { cookie: (name: string, value: string) => { cookie = `${name}=${value}`; } } as never, id);
    return cookie;
  }
  const [student, guide, superadmin] = [await account("student"), await account("guide"), await account("superadmin")];
  const call = (path: string, cookie?: string, init: RequestInit & { json?: unknown } = {}) => fetch(`${origin}/api${path}`, {
    ...init,
    headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers as Record<string, string> },
    body: init.json === undefined ? init.body : JSON.stringify(init.json),
  });
  async function expected(response: Response, status: number) {
    assert.equal(response.status, status, response.status === status ? undefined : await response.text());
    return response;
  }
  const details = { title: "Ask before you record", caption: "Consent comes first.", transcript: "Always ask first.", language: "en", category: "educational", hashtags: ["#Ethics", "ethics", "fieldwork"] };
  const create = async () => (await (await expected(await call("/superadmin/reels", superadmin, { method: "POST", json: details }), 201)).json()) as { id: string; hasVideo: boolean; hashtags: string[] };
  const upload = (id: string, body: Buffer, cookie = superadmin) => call(`/superadmin/reels/${id}/video`, cookie, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body });
  const feedIds = async () => ((await (await expected(await call("/reels", student), 200)).json()) as { reels: { id: string }[] }).reels.map((r) => r.id);
  const video = (id: string, headers: Record<string, string> = {}) => call(`/reels/${id}/video`, student, { headers: { "Sec-Fetch-Dest": "video", ...headers } });

  await t.test("only students and the superadmin can see reels; only the superadmin can manage them", async () => {
    await expected(await call("/reels"), 401);
    await expected(await call("/reels", guide), 403);
    await expected(await call("/reels", superadmin), 200);
    await expected(await call("/superadmin/reels", student, { method: "POST", json: details }), 403);
    await expected(await call("/superadmin/reels", superadmin, { method: "POST", json: { ...details, language: "fr" } }), 400);
  });

  await t.test("a reel without its video stays out of the feed", async () => {
    const pending = await create();
    assert.equal(pending.hasVideo, false);
    assert.deepEqual(pending.hashtags, ["ethics", "fieldwork"]);
    assert.ok(!(await feedIds()).includes(pending.id));
    await expected(await video(pending.id), 404);
    await expected(await upload(pending.id, Buffer.from("not a video")), 400);
    await expected(await upload(pending.id, Buffer.alloc(61 * 1024 * 1024)), 413);
    const listed = (await (await expected(await call("/superadmin/reels", superadmin), 200)).json()) as { reels: { id: string; hasVideo: boolean }[] };
    assert.equal(listed.reels.find((r) => r.id === pending.id)?.hasVideo, false);
    await expected(await call(`/reels/${pending.id}`, student), 404);
    await expected(await call(`/superadmin/reels/${pending.id}`, superadmin, { method: "DELETE" }), 404); // Reels are never deleted.
    await expected(await call(`/superadmin/reels/${pending.id}`, student, { method: "PATCH", json: { hidden: true } }), 403);
    await expected(await call(`/superadmin/reels/${pending.id}`, superadmin, { method: "PATCH", json: { hidden: "yes" } }), 400);
    await expected(await call("/superadmin/reels/no-such-reel", superadmin, { method: "PATCH", json: { hidden: true } }), 404);
  });

  await t.test("upload, stream, refuse a second upload, then hide and show again", { skip: !hasFfmpeg && "ffmpeg is not installed" }, async () => {
    const file = join(storageRoot, "fixture.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=duration=2:size=108x192:rate=10", "-pix_fmt", "yuv420p", "-y", file]);
    const bytes = await readFile(file);
    const first = await create();
    const attached = (await (await expected(await upload(first.id, bytes), 200)).json()) as { hasVideo: boolean; hidden: boolean; durationSeconds: number; posterUrl: string | null };
    assert.equal(attached.hasVideo, true);
    assert.equal(attached.hidden, false);
    assert.equal(attached.durationSeconds, 2);
    assert.ok(attached.posterUrl);
    await expected(await upload(first.id, bytes), 409);
    assert.ok((await feedIds()).includes(first.id));
    const shared = (await (await expected(await call(`/reels/${first.id}`, student), 200)).json()) as { id: string; videoUrl: string };
    assert.equal(shared.id, first.id);
    const ranged = await expected(await video(first.id, { Range: "bytes=0-9" }), 206);
    assert.equal((await ranged.arrayBuffer()).byteLength, 10);
    await expected(await call(`/reels/${first.id}/video`, student, { headers: { "Sec-Fetch-Dest": "document" } }), 403);
    await expected(await call(`/reels/${first.id}/poster`, student), 200);

    const hidden = (await (await expected(await call(`/superadmin/reels/${first.id}`, superadmin, { method: "PATCH", json: { hidden: true } }), 200)).json()) as { hidden: boolean };
    assert.equal(hidden.hidden, true);
    assert.ok(!(await feedIds()).includes(first.id));
    await expected(await call(`/reels/${first.id}`, student), 404);
    await expected(await video(first.id), 404);
    await expected(await call(`/reels/${first.id}/poster`, student), 404);
    await expected(await call(`/reels/${first.id}/video`, superadmin, { headers: { "Sec-Fetch-Dest": "video" } }), 200); // The superadmin can still preview it.
    const listed = (await (await expected(await call("/superadmin/reels", superadmin), 200)).json()) as { reels: { id: string; hidden: boolean }[] };
    assert.equal(listed.reels.find((r) => r.id === first.id)?.hidden, true);

    await expected(await call(`/superadmin/reels/${first.id}`, superadmin, { method: "PATCH", json: { hidden: false } }), 200);
    assert.ok((await feedIds()).includes(first.id));
    await expected(await video(first.id), 200);
  });

  await t.test("students like, save and comment on reels; only the writer or the superadmin removes a comment", async () => {
    type FeedReel = { id: string; likeCount: number; commentCount: number; likedByMe: boolean };
    type Comment = { id: string; body: string; authorName: string; authorIsTeam: boolean; mine: boolean; canDelete: boolean };
    const reel = await create();
    await db.update(reels).set({ storageKey: `test/${reel.id}.mp4`, contentType: "video/mp4", size: 1, durationSeconds: 1 }).where(eq(reels.id, reel.id)); // Ready, without needing ffmpeg.
    const other = await account("student");
    const feedReel = async (cookie: string) => ((await (await expected(await call("/reels", cookie), 200)).json()) as { reels: FeedReel[] }).reels.find((r) => r.id === reel.id)!;
    const like = (cookie: string, method: "PUT" | "DELETE") => call(`/reels/${reel.id}/like`, cookie, { method });

    const fresh = await feedReel(student);
    assert.deepEqual([fresh.likeCount, fresh.commentCount, fresh.likedByMe], [0, 0, false]);
    assert.deepEqual(await (await expected(await like(student, "PUT"), 200)).json(), { liked: true, likeCount: 1 });
    assert.deepEqual(await (await expected(await like(student, "PUT"), 200)).json(), { liked: true, likeCount: 1 }); // Liking twice counts once.
    assert.deepEqual(await (await expected(await like(other, "PUT"), 200)).json(), { liked: true, likeCount: 2 });
    assert.equal((await feedReel(student)).likedByMe, true);
    assert.deepEqual(await (await expected(await like(student, "DELETE"), 200)).json(), { liked: false, likeCount: 1 });
    const seen = await feedReel(student);
    assert.equal(seen.likedByMe, false);
    assert.equal(seen.likeCount, 1);
    await expected(await like(guide, "PUT"), 403);
    await expected(await call("/reels/no-such-reel/like", student, { method: "PUT" }), 404);

    const comments = (cookie: string) => call(`/reels/${reel.id}/comments`, cookie);
    const post = (cookie: string, body: unknown) => call(`/reels/${reel.id}/comments`, cookie, { method: "POST", json: { body } });
    await expected(await post(student, "   "), 400);
    await expected(await post(student, "a".repeat(501)), 400);
    await expected(await post(guide, "Hello"), 403);
    const mine = (await (await expected(await post(student, "  Very useful, thank you!  "), 201)).json()) as Comment;
    assert.equal(mine.body, "Very useful, thank you!");
    assert.equal(mine.mine, true);
    const theirs = (await (await expected(await post(other, "Can you make one on sampling?"), 201)).json()) as Comment;
    const team = (await (await expected(await post(superadmin, "Coming next week."), 201)).json()) as Comment;
    assert.equal(team.authorIsTeam, true);

    const page = (await (await expected(await comments(student), 200)).json()) as { comments: Comment[]; total: number; nextPage: number | null };
    assert.equal(page.total, 3);
    assert.deepEqual(page.comments.map((c) => c.id), [team.id, theirs.id, mine.id]); // Newest first.
    assert.deepEqual(page.comments.map((c) => c.canDelete), [false, false, true]);
    assert.equal((await feedReel(student)).commentCount, 3);

    await expected(await call(`/reels/${reel.id}/comments/${theirs.id}`, student, { method: "DELETE" }), 403);
    await expected(await call(`/reels/${reel.id}/comments/${mine.id}`, student, { method: "DELETE" }), 204);
    await expected(await call(`/reels/${reel.id}/comments/${mine.id}`, student, { method: "DELETE" }), 404);
    await expected(await call(`/reels/${reel.id}/comments/${theirs.id}`, superadmin, { method: "DELETE" }), 204); // The superadmin moderates.
    const after = (await (await expected(await comments(other), 200)).json()) as { comments: Comment[]; total: number };
    assert.deepEqual(after.comments.map((c) => c.id), [team.id]);
    assert.equal(after.total, 1);
    assert.equal((await feedReel(other)).commentCount, 1);
    const kept = await db.select({ removedBy: reelComments.removedBy }).from(reelComments).where(eq(reelComments.id, theirs.id));
    assert.equal(kept[0]?.removedBy, accounts[2]); // Kept, with who removed it (the superadmin account).

    // Saves: private to each student, listed most recently saved first, and only visible reels.
    const older = await create();
    await db.update(reels).set({ storageKey: `test/${older.id}.mp4`, contentType: "video/mp4", size: 1, durationSeconds: 1 }).where(eq(reels.id, older.id));
    const save = (id: string, cookie: string, method: "PUT" | "DELETE") => call(`/reels/${id}/save`, cookie, { method });
    const savedIds = async (cookie: string, query = "?saved=true") => ((await (await expected(await call(`/reels${query}`, cookie), 200)).json()) as { reels: { id: string; savedByMe: boolean }[] }).reels;
    assert.deepEqual(await savedIds(student), []);
    assert.deepEqual(await (await expected(await save(reel.id, student, "PUT"), 200)).json(), { saved: true });
    assert.deepEqual(await (await expected(await save(reel.id, student, "PUT"), 200)).json(), { saved: true }); // Saving twice keeps one save.
    await expected(await save(older.id, student, "PUT"), 200);
    assert.deepEqual((await savedIds(student)).map((r) => r.id), [older.id, reel.id]); // Most recently saved first.
    assert.ok((await savedIds(student)).every((r) => r.savedByMe));
    assert.deepEqual(await savedIds(other), []); // Another student's saves are private.
    assert.equal((await savedIds(student, "")).find((r) => r.id === reel.id)?.savedByMe, true);
    assert.deepEqual((await savedIds(student, "?saved=false")).map((r) => r.id), (await savedIds(student, "")).map((r) => r.id)); // "false" is the normal feed.
    assert.deepEqual(await (await expected(await save(older.id, student, "DELETE"), 200)).json(), { saved: false });
    assert.deepEqual((await savedIds(student)).map((r) => r.id), [reel.id]);
    await expected(await save(reel.id, guide, "PUT"), 403);

    await db.update(reels).set({ hiddenAt: new Date() }).where(eq(reels.id, reel.id));
    await expected(await comments(student), 404);
    await expected(await post(student, "Hidden?"), 404);
    await expected(await like(student, "PUT"), 404);
    await expected(await save(reel.id, student, "PUT"), 404);
    assert.deepEqual(await savedIds(student), []); // A hidden reel leaves the saved list too.
  });
});
