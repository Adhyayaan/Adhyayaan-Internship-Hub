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

await (await import("../src/single-process")).startSingleProcess();
const { eventually, startTestMessaging, syncDirectories } = await import("./support/messaging");
// Notifications travel outbox -> Kafka -> Communication, as in production.
const stopMessaging = await startTestMessaging();
const { createSession } = await import("../src/lib/identity/sessions");
const [{ default: app }, schema, { hashPassword }, { and, eq, inArray, isNull }, { courses }] = await Promise.all([
  import("../src/app"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"), import("../src/lib/catalog"),
]);
const { db, pool, learners, enrollments, internshipGuides, workLogs, workLogNotes, userNotifications, userNotificationPreferences } = schema;
// Rate limits are shared in the database now; start each test file with fresh counters.
await db.delete(schema.serviceRateLimits);
await db.delete(schema.mailQuotaDays); // Earlier runs today must not use up the digest share of the daily email limit.
const { sendLogNoteDigests } = await import("../src/lib/logbook-note-digest");

type Note = { id: string; body: string; authorId: string | null; authorName: string };

test("guides leave notes on an assigned learner's logbook and the learner is notified", { timeout: 60_000 }, async (t) => {
  const server = createServer(app);
  const accounts: string[] = [];
  t.after(async () => {
    try {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (accounts.length) await db.delete(learners).where(inArray(learners.id, accounts));
    } finally {
      await stopMessaging();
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
  await syncDirectories();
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

    const notice = await eventually(async () => (await db.select().from(userNotifications)
      .where(and(eq(userNotifications.recipientId, student.id), eq(userNotifications.type, "logbook_note"))))[0], "the learner's notification");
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
    await eventually(async () => (await db.select().from(userNotifications).where(eq(userNotifications.dedupeKey, `logbook-note:${noteId}`))).length === 0,
      "the notification to be withdrawn");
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

  await t.test("the guide-notes email is off by default and can be changed without touching browser notifications", async () => {
    const prefs = async () => (await (await expected(await call("/notifications/preferences", student.cookie), 200)).json()) as Record<string, boolean>;
    assert.deepEqual(await prefs(), { browserNotificationsEnabled: false, logNoteEmailEnabled: false });
    await expected(await call("/notifications/preferences", student.cookie, { method: "PUT", json: { logNoteEmailEnabled: true } }), 200);
    assert.deepEqual(await prefs(), { browserNotificationsEnabled: false, logNoteEmailEnabled: true });
    await expected(await call("/notifications/preferences", student.cookie, { method: "PUT", json: { browserNotificationsEnabled: true } }), 200);
    assert.deepEqual(await prefs(), { browserNotificationsEnabled: true, logNoteEmailEnabled: true }, "older pages that send only the browser setting keep the email choice");
    await expected(await call("/notifications/preferences", student.cookie, { method: "PUT", json: {} }), 400);
    await expected(await call("/notifications/preferences", student.cookie, { method: "PUT", json: { logNoteEmailEnabled: "yes" } }), 400);
  });

  await t.test("the daily digest emails unread guide notes once, and skips read ones", async () => {
    const [unread] = await db.select().from(userNotifications).where(and(eq(userNotifications.recipientId, student.id), eq(userNotifications.type, "logbook_note")));
    assert.ok(unread && !unread.readAt, "one unread guide-note notification is left from the earlier steps");
    // 18:00 IST is 12:30 UTC: run the first digest due after the note was written.
    const cutoff = new Date(unread.createdAt); cutoff.setUTCHours(12, 30, 0, 0);
    if (cutoff < unread.createdAt) cutoff.setUTCDate(cutoff.getUTCDate() + 1);
    const at = new Date(cutoff.getTime() + 10 * 60_000);

    const realFetch = globalThis.fetch;
    const sent: { to: string[]; subject: string; key: string | undefined }[] = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).startsWith("https://api.resend.com/")) return realFetch(url, init);
      sent.push({ ...JSON.parse(String(init!.body)), key: (init!.headers as Record<string, string>)["Idempotency-Key"] });
      return new Response(JSON.stringify({ id: `email-${sent.length}` }), { status: 200 });
    }) as typeof fetch;
    process.env.RESEND_API_KEY = "test-key";
    process.env.MAIL_FROM = "Adhyayaan <test@example.test>";
    try {
      await db.insert(userNotificationPreferences).values({ userId: guide.id, logNoteEmailEnabled: true }); // not a student: never emailed
      assert.equal(await sendLogNoteDigests(at), 1);
      assert.equal(sent.length, 1);
      assert.deepEqual(sent[0]!.to, [`${student.id}@example.test`]);
      assert.equal(sent[0]!.subject, "You have 1 unread note from your guide");
      assert.equal(sent[0]!.key, `logbook-notes-digest/${student.id}/${at.toISOString().slice(0, 10)}`);

      assert.equal(await sendLogNoteDigests(new Date(at.getTime() + 30 * 60_000)), 0, "a later sweep the same day sends nothing");
      assert.equal(sent.length, 1);

      // A new day with the note now read: nothing to send.
      await db.update(userNotifications).set({ readAt: new Date() }).where(eq(userNotifications.id, unread.id));
      await db.update(userNotificationPreferences).set({ logNoteDigestDay: null }).where(eq(userNotificationPreferences.userId, student.id));
      assert.equal(await sendLogNoteDigests(at), 0);
      assert.equal(sent.length, 1);
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.RESEND_API_KEY;
      delete process.env.MAIL_FROM;
    }
  });

  await t.test("opening the logbook marks read only the guide notes it shows, including ones beyond the 50 the bell loads", async () => {
    const shownLog = randomUUID();
    await db.insert(workLogs).values({ id: shownLog, userId: student.id, enrollmentId, date: "2026-12-04", hours: 1, activity: "Coded the survey answers.", learning: "Codes need clear definitions." });
    const post = async (body: string) => ((await (await expected(await call(`/guide/logs/${shownLog}/notes`, otherGuide.cookie, { method: "POST", json: { body } }), 201)).json()) as Note).id;
    const notice = async (noteId: string) => { // the notification is written just after the note's response
      for (let i = 0; i < 100; i++) {
        const [row] = await db.select().from(userNotifications).where(and(eq(userNotifications.recipientId, student.id), eq(userNotifications.dedupeKey, `logbook-note:${noteId}`)));
        if (row) return row;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.fail(`no notification for note ${noteId}`);
    };

    const shown = await post("Define each code before you apply it.");
    const shownNotice = await notice(shown);
    await db.insert(userNotifications).values(Array.from({ length: 60 }, (_, i) => ({ id: randomUUID(), recipientId: student.id, type: "announcement", title: `Update ${i}`, createdAt: new Date(Date.now() + (i + 1) * 1000) })));
    const inbox = (await (await expected(await call("/notifications", student.cookie), 200)).json()) as { items: { id: string }[] };
    assert.equal(inbox.items.length, 50);
    assert.ok(!inbox.items.some((n) => n.id === shownNotice.id), "the shown note's notification is outside the 50 the bell loads");

    // The logbook loads its entries (with their notes); then the guide adds a note the student has not seen.
    const displayed = ((await (await expected(await call("/logs", student.cookie), 200)).json()) as { notes: Note[] }[]).flatMap((log) => log.notes.map((n) => n.id));
    assert.ok(displayed.includes(shown));
    const unseen = await post("Add two examples for each code.");
    await notice(unseen);

    const marked = (await (await expected(await call("/notifications/logbook-notes/read", student.cookie, { method: "POST", json: { noteIds: displayed } }), 200)).json()) as { updatedCount: number };
    assert.equal(marked.updatedCount, 1);
    assert.ok((await notice(shown)).readAt, "the note shown on the logbook is read");
    assert.equal((await notice(unseen)).readAt, null, "a note not yet shown stays unread");
    const unreadOther = await db.select().from(userNotifications).where(and(eq(userNotifications.recipientId, student.id), eq(userNotifications.type, "announcement"), isNull(userNotifications.readAt)));
    assert.equal(unreadOther.length, 60, "other notifications stay unread");

    // Another learner cannot clear this learner's notifications with the note ids.
    const other = await account("student", "Other Student");
    assert.equal(((await (await expected(await call("/notifications/logbook-notes/read", other.cookie, { method: "POST", json: { noteIds: [unseen] } }), 200)).json()) as { updatedCount: number }).updatedCount, 0);
    assert.equal((await notice(unseen)).readAt, null);

    for (const json of [{}, { noteIds: [] }, { noteIds: ["not-a-note"] }]) {
      await expected(await call("/notifications/logbook-notes/read", student.cookie, { method: "POST", json }), 400);
    }
  });

  await t.test("deleting the entry deletes its notes", async () => {
    await expected(await call(`/logs/${logId}`, student.cookie, { method: "DELETE" }), 200);
    assert.equal((await db.select().from(workLogNotes).where(eq(workLogNotes.logId, logId))).length, 0);
  });
});
