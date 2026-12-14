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

await (await import("../src/lib/content-loader")).loadContentFromDatabase();
const [{ default: app }, schema, { hashPassword, createSession }, { inArray }] = await Promise.all([
  import("../src/app"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"),
]);
const { db, pool, learners, reels } = schema;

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
});
