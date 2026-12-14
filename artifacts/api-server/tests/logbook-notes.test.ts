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

await (await import("../src/lib/content-loader")).loadContentFromDatabase();
const [{ default: app }, schema, { hashPassword, createSession }, { and, eq, inArray }, { courses }] = await Promise.all([
  import("../src/app"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"), import("../src/lib/catalog"),
]);
const { db, pool, learners, enrollments, internshipGuides, workLogs, workLogNotes, userNotifications } = schema;

type Note = { id: string; body: string; authorId: string | null; authorName: string };

test("guides leave notes on an assigned learner's logbook and the learner is notified", { timeout: 60_000 }, async (t) => {
  const server = createServer(app);
  const accounts: string[] = [];
  t.after(async () => {
    try {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (accounts.length) await db.delete(learners).where(inArray(learners.id, accounts));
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
  async function account(role: "student" | "guide", name: string) {
    const id = randomUUID();
    await db.insert(learners).values({ id, email: `${id}@example.test`, role, passwordHash, name, college: "Test College", discipline: "General" });
    accounts.push(id);
    if (role === "guide") await db.insert(internshipGuides).values({ userId: id, supportedCourseIds: [courses[0]!.id] });
    let cookie = "";
    await createSession({ cookies: {} } as never, { cookie: (cookieName: string, value: string) => { cookie = `${cookieName}=${value}`; } } as never, id);
    return { id, cookie };
  }
  const call = (path: string, cookie?: string, init: RequestInit & { json?: unknown } = {}) => fetch(`${origin}/api${path}`, {
    ...init,
    headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers as Record<string, string> },
    body: init.json === undefined ? init.body : JSON.stringify(init.json),
  });
  async function expected(response: Response, status: number) {
    assert.equal(response.status, status, response.status === status ? undefined : await response.text());
    return response;
  }

  const student = await account("student", "Riya Das");
  const guide = await account("guide", "Anita Roy");
  const otherGuide = await account("guide", "Other Guide");
  const enrollmentId = randomUUID();
  await db.insert(enrollments).values({ id: enrollmentId, userId: student.id, courseId: courses[0]!.id, hours: 120, guideId: guide.id });
  const logId = randomUUID();
  await db.insert(workLogs).values({ id: logId, userId: student.id, enrollmentId, date: "2026-12-03", hours: 2, activity: "Interviewed five households.", learning: "Open questions get longer answers." });
  const addNote = (body: string, who = guide) => call(`/guide/logs/${logId}/notes`, who.cookie, { method: "POST", json: { body } });
  const studentLog = async () => ((await (await expected(await call("/logs", student.cookie), 200)).json()) as { id: string; notes: Note[] }[]).find((log) => log.id === logId)!;

  await t.test("a new entry has no notes", async () => {
    assert.deepEqual((await studentLog()).notes, []);
  });

  let noteId = "";
  await t.test("the assigned guide adds a note; the learner sees it and gets a notification", async () => {
    const note = (await (await expected(await addNote("  Good detail.\n\n\n\nNext time note how long each interview took.  "), 201)).json()) as Note;
    noteId = note.id;
    assert.equal(note.body, "Good detail.\n\nNext time note how long each interview took.");
    assert.equal(note.authorId, guide.id);
    assert.equal(note.authorName, "Anita Roy");

    const seen = await studentLog();
    assert.deepEqual(seen.notes.map((n) => [n.id, n.authorName]), [[noteId, "Anita Roy"]]);

    const [notice] = await db.select().from(userNotifications).where(and(eq(userNotifications.recipientId, student.id), eq(userNotifications.type, "logbook_note")));
    assert.ok(notice, "the learner was notified");
    assert.equal(notice.title, "Anita Roy left a note on your logbook");
    assert.equal(notice.href, `/logbook?entry=${logId}`);
    assert.equal(notice.actorId, guide.id);
    assert.match(notice.body, /3 Dec entry: “Good detail\. Next time/);
  });

  await t.test("the guide dashboard shows the notes on the entry", async () => {
    const dashboard = (await (await expected(await call("/guide/dashboard", guide.cookie), 200)).json()) as { learners: { courses: { practicalLogs: { id: string; notes: Note[] }[] }[] }[] };
    const entry = dashboard.learners.flatMap((l) => l.courses).flatMap((c) => c.practicalLogs).find((log) => log.id === logId);
    assert.deepEqual(entry?.notes.map((n) => n.id), [noteId]);
  });

  await t.test("empty and over-long notes are refused", async () => {
    await expected(await addNote("   \n  "), 400);
    await expected(await addNote("a".repeat(501)), 400);
    await expected(await addNote("a".repeat(500)), 201);
  });

  await t.test("only the assigned guide can add notes", async () => {
    await expected(await addNote("Not my learner.", otherGuide), 404);
    await expected(await call(`/guide/logs/${logId}/notes`, student.cookie, { method: "POST", json: { body: "Self note" } }), 403);
    await expected(await call(`/guide/logs/${randomUUID()}/notes`, guide.cookie, { method: "POST", json: { body: "Missing entry" } }), 404);
  });

  await t.test("a guide can delete only their own notes, and the learner's notification goes with it", async () => {
    await expected(await call(`/guide/logs/${logId}/notes/${noteId}`, otherGuide.cookie, { method: "DELETE" }), 404);
    await expected(await call(`/guide/logs/${logId}/notes/${noteId}`, student.cookie, { method: "DELETE" }), 403);
    await expected(await call(`/guide/logs/${logId}/notes/${noteId}`, guide.cookie, { method: "DELETE" }), 200);
    assert.ok(!(await studentLog()).notes.some((n) => n.id === noteId));
    const left = await db.select().from(userNotifications).where(eq(userNotifications.dedupeKey, `logbook-note:${noteId}`));
    assert.equal(left.length, 0);
    await expected(await call(`/guide/logs/${logId}/notes/${noteId}`, guide.cookie, { method: "DELETE" }), 404);
  });

  await t.test("an entry holds at most 20 notes", async () => {
    const existing = (await studentLog()).notes.length;
    await db.insert(workLogNotes).values(Array.from({ length: 20 - existing }, (_, i) => ({ id: randomUUID(), logId, authorId: guide.id, body: `Filler ${i}` })));
    const refused = await expected(await addNote("One too many."), 400);
    assert.match(((await refused.json()) as { error: string }).error, /at most 20 notes/);
  });

  await t.test("after reassignment the old guide can no longer add notes, but the learner keeps them", async () => {
    await db.update(enrollments).set({ guideId: otherGuide.id }).where(eq(enrollments.id, enrollmentId));
    await expected(await addNote("Still here?"), 404);
    assert.equal((await studentLog()).notes.length, 20);
  });

  await t.test("deleting the entry deletes its notes", async () => {
    await expected(await call(`/logs/${logId}`, student.cookie, { method: "DELETE" }), 200);
    assert.equal((await db.select().from(workLogNotes).where(eq(workLogNotes.logId, logId))).length, 0);
  });
});
