import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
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
delete process.env.S3_BUCKET;

await (await import("../src/single-process")).startSingleProcess();
const { createSession } = await import("../src/lib/identity/sessions");
const [{ default: app }, schema, { hashPassword }, { inArray }, { courses }] = await Promise.all([
  import("../src/app"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"), import("../src/lib/catalog"),
]);
const { db, pool, learners, reels } = schema;
// Rate limits are shared in the database now; start each test file with fresh counters.
await db.delete(schema.serviceRateLimits);

type Reel = { id: string; isWatched: boolean; linkedResource: null | { type: string; id: string; courseId: string; title: string; ctaLabel: string } };
type Analytics = {
  reels: { reelId: string; views: number; completions: number; completionRate: number | null; shares: number; practiceClickThroughs: number; linkedResourceTitle: string | null }[];
  languages: { language: string; totalReels: number; views: number; completions: number; avgCompletionRate: number | null; shares: number }[];
};

test("reels learning loop: tracking, learned today, links and analytics", { timeout: 60_000 }, async (t) => {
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
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;

  const passwordHash = await hashPassword("test account password");
  async function account(role: "student" | "superadmin") {
    const id = randomUUID();
    await db.insert(learners).values({ id, email: `${id}@example.test`, role, passwordHash, name: role, college: "Test College", discipline: "General" });
    accounts.push(id);
    let cookie = "";
    await createSession({ cookies: {} } as never, { cookie: (name: string, value: string) => { cookie = `${name}=${value}`; } } as never, id);
    return { id, cookie };
  }
  const [student, other, admin] = [await account("student"), await account("student"), await account("superadmin")];
  const call = (path: string, cookie?: string, init: RequestInit & { json?: unknown } = {}) => fetch(`${origin}/api${path}`, {
    ...init,
    headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }) },
    body: init.json === undefined ? init.body : JSON.stringify(init.json),
  });
  async function ok<T>(response: Response, status = 200): Promise<T> {
    assert.equal(response.status, status, response.status === status ? undefined : await response.text());
    return (status === 204 ? undefined : await response.json()) as T;
  }
  const course = courses[0]!;

  // A ready reel needs a stored video; these tests never play it, so a placeholder key is enough.
  const createReady = async (title: string, language: "en" | "bn", link?: unknown) => {
    const created = await ok<Reel>(await call("/superadmin/reels", admin.cookie, { method: "POST", json: { title, caption: "", transcript: "t", language, category: "educational", hashtags: [], ...(link ? { link, ctaLabel: "  Try it  " } : {}) } }), 201);
    await db.update(reels).set({ storageKey: `test/${created.id}.mp4`, contentType: "video/mp4", size: 1 }).where(inArray(reels.id, [created.id]));
    return created;
  };

  await t.test("a reel can link to a course's practice; an unknown course is refused", async () => {
    const bad = await call("/superadmin/reels", admin.cookie, { method: "POST", json: { title: "x", caption: "", transcript: "t", language: "en", category: "educational", hashtags: [], link: { type: "practice", courseId: "no-such-course" } } });
    assert.equal(bad.status, 400);
    const noLesson = await call("/superadmin/reels", admin.cookie, { method: "POST", json: { title: "x", caption: "", transcript: "t", language: "en", category: "educational", hashtags: [], link: { type: "lesson", courseId: course.id } } });
    assert.equal(noLesson.status, 400);
    const practice = await ok<{ targets: { courseId: string; title: string }[] }>(await call(`/superadmin/reels/link-targets?type=practice&q=${encodeURIComponent(course.title.slice(0, 6))}`, admin.cookie));
    assert.ok(practice.targets.some((target) => target.courseId === course.id));
    assert.equal((await call("/superadmin/reels/link-targets?type=practice", student.cookie)).status, 403);
  });

  const linked = await createReady("Practice reel", "en", { type: "practice", courseId: course.id });
  const plain = await createReady("Plain reel", "bn");

  await t.test("the feed shows the next step and whether the student finished each reel", async () => {
    const reel = await ok<Reel>(await call(`/reels/${linked.id}`, student.cookie));
    assert.deepEqual(reel.linkedResource, { type: "practice", id: course.id, courseId: course.id, title: `Practice: ${course.title}`, ctaLabel: "Try it" });
    assert.equal(reel.isWatched, false);
    assert.equal((await ok<Reel>(await call(`/reels/${plain.id}`, student.cookie))).linkedResource, null);
  });

  await t.test("views and finishes are kept once; shares add up", async () => {
    const before = await ok<{ reelsCompletedToday: number; watchedCount: number; totalCount: number }>(await call("/reels/learned-today", student.cookie));
    assert.equal(before.reelsCompletedToday, 0);
    const view = await ok<{ watched: boolean; learnedTodayCount: number }>(await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "view", watchDurationSec: 3 } }));
    assert.deepEqual(view, { watched: false, completedAt: null, learnedTodayCount: 0 });
    const done = await ok<{ watched: boolean; completedAt: string; learnedTodayCount: number }>(await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "complete", watchDurationSec: 40 } }));
    assert.equal(done.watched, true);
    assert.equal(done.learnedTodayCount, 1);
    // A second finish (the reel looped) keeps the first time.
    const again = await ok<{ completedAt: string; learnedTodayCount: number }>(await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "complete", watchDurationSec: 80 } }));
    assert.equal(again.completedAt, done.completedAt);
    assert.equal(again.learnedTodayCount, 1);
    for (let i = 0; i < 2; i++) await ok(await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "share" } }));
    await ok(await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "cta" } }));
    await ok(await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "cta" } }));
    await ok(await call(`/reels/${linked.id}/track`, other.cookie, { method: "POST", json: { event: "view" } }));
    await ok(await call(`/reels/${plain.id}/track`, other.cookie, { method: "POST", json: { event: "complete" } }));

    assert.equal((await call(`/reels/${linked.id}/track`, student.cookie, { method: "POST", json: { event: "dance" } })).status, 400);
    assert.equal((await call(`/reels/no-such-reel/track`, student.cookie, { method: "POST", json: { event: "view" } })).status, 404);
    assert.equal((await call(`/reels/${linked.id}/track`, undefined, { method: "POST", json: { event: "view" } })).status, 401);

    const today = await ok<{ reelsCompletedToday: number; reels: { id: string; title: string }[]; watchedCount: number; totalCount: number }>(await call("/reels/learned-today", student.cookie));
    assert.equal(today.reelsCompletedToday, 1);
    assert.deepEqual(today.reels, [{ id: linked.id, title: "Practice reel" }]);
    assert.equal(today.watchedCount, before.watchedCount + 1);
    assert.equal(today.totalCount, before.totalCount);
    assert.equal((await ok<Reel>(await call(`/reels/${linked.id}`, student.cookie))).isWatched, true);
    assert.equal((await ok<Reel>(await call(`/reels/${linked.id}`, other.cookie))).isWatched, false);
  });

  await t.test("analytics count each student once and filter by language", async () => {
    assert.equal((await call("/superadmin/reels/analytics", student.cookie)).status, 403);
    assert.equal((await call("/superadmin/reels/analytics?dateRange=1y", admin.cookie)).status, 400);
    const all = await ok<Analytics>(await call("/superadmin/reels/analytics?dateRange=7d&language=all", admin.cookie));
    const row = all.reels.find((r) => r.reelId === linked.id)!;
    assert.deepEqual({ views: row.views, completions: row.completions, completionRate: row.completionRate, shares: row.shares, taps: row.practiceClickThroughs },
      { views: 2, completions: 1, completionRate: 0.5, shares: 2, taps: 1 });
    assert.equal(row.linkedResourceTitle, `Practice: ${course.title}`);
    const bnRow = all.reels.find((r) => r.reelId === plain.id)!;
    assert.deepEqual({ views: bnRow.views, completions: bnRow.completions }, { views: 1, completions: 1 });
    assert.deepEqual(all.languages.map((l) => l.language), ["en", "bn", "hi"]);

    const bn = await ok<Analytics>(await call("/superadmin/reels/analytics?dateRange=all&language=bn", admin.cookie));
    assert.ok(bn.reels.every((r) => r.reelId !== linked.id));
    assert.deepEqual(bn.languages.map((l) => l.language), ["bn"]);
  });

  await t.test("the superadmin can change a reel's link and language, or remove the link", async () => {
    const changed = await ok<Reel & { language: string }>(await call(`/superadmin/reels/${plain.id}`, admin.cookie, { method: "PATCH", json: { language: "en", link: { type: "practice", courseId: course.id }, ctaLabel: "Go" } }));
    assert.equal(changed.language, "en");
    assert.equal(changed.linkedResource?.ctaLabel, "Go");
    const label = await ok<Reel>(await call(`/superadmin/reels/${plain.id}`, admin.cookie, { method: "PATCH", json: { ctaLabel: null } }));
    assert.equal(label.linkedResource?.ctaLabel, "Practise this");
    const removed = await ok<Reel>(await call(`/superadmin/reels/${plain.id}`, admin.cookie, { method: "PATCH", json: { link: null } }));
    assert.equal(removed.linkedResource, null);
    assert.equal((await call(`/superadmin/reels/${plain.id}`, admin.cookie, { method: "PATCH", json: {} })).status, 400);
  });

  await t.test("lessons from published study books can be found and linked", async (st) => {
    const lessons = await ok<{ targets: { courseId: string; lessonId: string; title: string }[] }>(await call("/superadmin/reels/link-targets?type=lesson", admin.cookie));
    const lesson = lessons.targets[0];
    if (!lesson) { st.skip("No published study book in this database."); return; }
    const reel = await ok<Reel>(await call(`/superadmin/reels/${plain.id}`, admin.cookie, { method: "PATCH", json: { link: { type: "lesson", courseId: lesson.courseId, lessonId: lesson.lessonId } } }));
    assert.deepEqual(reel.linkedResource, { type: "lesson", id: lesson.lessonId, courseId: lesson.courseId, title: lesson.title, ctaLabel: "Read the lesson" });
  });
});
