import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter, on, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import type { MentorshipMessagesResponse, MentorshipThread, MentorshipThreadKeys } from "@workspace/api-zod";
import {
  createAccountIdentity, createChatDevice, createRecoveryIdentity, decryptDeviceMessage, decryptFile, decryptPayload, deriveVerifiedThreadKey,
  encryptDeviceMessage, encryptFile, encryptPayload, newRecoveryCode, openChatDevice, sealThreadKeyBackup, unlockAccountIdentity,
} from "../../adhyayaan/src/lib/chat-crypto";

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
process.env.LIVE_DAILY_MINUTES = "5";
process.env.CHAT_KEY_SECRET = "test-chat-key-secret-of-at-least-32-characters";
delete process.env.RESEND_API_KEY;
delete process.env.S3_BUCKET; // Stored files use the temporary local folder below, never a real bucket.

// The app reads the catalogue at import time, so load content from the (seeded) test database first.
await (await import("../src/single-process")).startSingleProcess();
const { syncDirectories } = await import("./support/messaging");
const { createSession } = await import("../src/lib/identity/sessions");
const [{ default: app }, { startChatRealtime }, schema, { hashPassword }, { newResetToken }, { inArray, eq }, { putContentAsset }] = await Promise.all([
  import("../src/app"), import("../src/lib/chat-realtime"), import("@workspace/db"), import("../src/lib/auth"),
  import("../src/lib/password-reset"), import("drizzle-orm"), import("../src/lib/content-assets"),
]);

const { db, pool, learners, enrollments, internshipGuides, mentorshipMessages, passwordResetTokens, contentAssets } = schema;
// Rate limits are shared in the database now; start each test file with fresh counters.
await db.delete(schema.serviceRateLimits);

test("account recovery and verified mentorship with PostgreSQL", { timeout: 30_000 }, async (t) => {
  const storageRoot = await mkdtemp(join(tmpdir(), "adhyayaan-chat-test-"));
  t.after(() => rm(storageRoot, { recursive: true, force: true }));
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STORAGE_ROOT = storageRoot;
  process.env.SESSION_SECRET = "test-chat-upload-signing-key";
  const server = createServer(app);
  const stopRealtime = startChatRealtime(server);
  const sockets: WebSocket[] = [];
  const accounts: string[] = [];
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    stopRealtime();
    try {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (accounts.length) await db.delete(learners).where(inArray(learners.id, accounts));
    } finally { await pool.end(); }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;

  const request = (path: string, cookie?: string, method = "GET", body?: unknown) => fetch(`${origin}/api${path}`, {
    method, headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  async function expected(response: Response, status: number) {
    assert.equal(response.status, status, response.status === status ? undefined : await response.text());
    return response;
  }

  const password = "test account password";
  const passwordHash = await hashPassword(password);
  async function account(role: typeof learners.$inferSelect.role) {
    const id = randomUUID();
    const email = `${id}@example.test`;
    await db.insert(learners).values({ id, email, role, passwordHash, name: role, college: "Test College", discipline: "General" });
    accounts.push(id);
    const login = await expected(await request("/auth/login", undefined, "POST", { email, password }), 200);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    return { id, email, cookie };
  }

  await t.test("study book lessons open only to enrolled students with a guide", async (t) => {
    await expected(await request("/study-books/01"), 401);
    await expected(await request("/study/01"), 401);
    // Sessions are opened directly: the suite already uses every sign-in the login rate limit allows.
    const [studentId, guideId] = [randomUUID(), randomUUID()];
    await db.insert(learners).values([studentId, guideId].map((id, i) => ({ id, email: `${id}@example.test`, role: i ? "guide" as const : "student" as const, passwordHash, name: "study", college: "Test College", discipline: "General" })));
    accounts.push(studentId, guideId);
    let cookie = "";
    await createSession({ cookies: {} } as never, { cookie: (name: string, value: string) => { cookie = `${name}=${value}`; } } as never, studentId);
    const student = { id: studentId, cookie };
    await expected(await request("/study-books/01", student.cookie), 403);
    // A stored lesson video follows the same rule as the book it belongs to.
    t.after(() => db.delete(contentAssets).where(inArray(contentAssets.name, ["01-v98.mp4", "01-v98-bn.mp4"])));
    await db.insert(contentAssets).values(await putContentAsset("01-v98.mp4", Buffer.from("not really a video, but bytes to range over")));
    await db.insert(contentAssets).values(await putContentAsset("01-v98-bn.mp4", Buffer.from("bengali recording bytes")));
    await expected(await request("/study-media/books/01/01-v98/video"), 401);
    await expected(await request("/study-media/books/01/01-v98/video", student.cookie), 403);
    const enrollmentId = randomUUID();
    await db.insert(enrollments).values({ id: enrollmentId, userId: student.id, courseId: "01", hours: 60 });
    await expected(await request("/study-books/01/locales/bn", student.cookie), 403);
    await expected(await request("/study/01/progress", student.cookie, "PATCH", { lessonId: "01-1-l1", read: true }), 403);
    await expected(await request("/study-books/01/reader"), 401);
    await expected(await request("/study-books/01/reader", student.cookie), 403);
    await expected(await request("/study-books/01/reader/unknown/bn/lessons/first", student.cookie), 403);
    await db.update(enrollments).set({ guideId }).where(inArray(enrollments.id, [enrollmentId]));
    const opened = await request("/study-books/01", student.cookie);
    assert.ok(opened.status !== 401 && opened.status !== 403, `expected access, got ${opened.status}`);
    // Use a private guide edition so this works with or without seeded shared books.
    const editionId = randomUUID();
    const readerUrl = "/study-books/01/reader";
    const outlineUrl = `${readerUrl}/${editionId}/bn`;
    const lessonUrl = `${outlineUrl}/lessons/first`;
    const presentation = {
      layoutId: "lab-manual", coverStyle: "lab-manual", navigationStyle: "lab-manual",
      theme: { background: "#ffffff", surface: "#ffffff", ink: "#000000", accent: "#cc0000", secondary: "#eeeeee", display: "editorial" as const },
    };
    await db.insert(schema.studyBookEditions).values({ id: editionId, guideId, courseId: "01", status: "draft", version: 1, presentation });
    t.after(() => db.delete(schema.studyBookEditions).where(eq(schema.studyBookEditions.id, editionId)));
    const lessons = ["first", "second"].map((id) => ({
      id, title: id, minutes: 5, questions: { understand: "What?", apply: "How?", analyze: "Why?" },
      blocks: [
        { type: "html" as const, html: `<p>${id} ${"lesson ".repeat(300)}</p>` },
        { type: "video" as const, heading: "Film", transcript: "Private notes", durationMinutes: 2, videoUrl: "/api/demo" },
      ],
    }));
    await db.insert(schema.studyBookLocales).values(["en", "bn"].map((languageCode) => ({
      editionId, languageCode, title: languageCode, introduction: "Intro", editorialNote: "Notes",
      modules: [{ id: "one", title: "One", objectives: [], extended: false, hours60: 1, hours120: 2, lessons }],
    })));
    assert.ok([404, 409].includes((await request(lessonUrl, student.cookie)).status));
    await db.update(schema.studyBookEditions).set({ status: "published" }).where(eq(schema.studyBookEditions.id, editionId));
    const reader = await (await expected(await request(readerUrl, student.cookie), 200)).json();
    assert.equal(reader.editionId, editionId);
    assert.equal(reader.scope, "guide");
    assert.deepEqual(reader.availableLanguages, ["bn", "en"]);
    assert.equal(reader.modules, undefined);
    const outline = await (await expected(await request(outlineUrl, student.cookie), 200)).json();
    assert.equal(outline.title, "bn");
    assert.deepEqual(outline.modules[0].lessons, lessons.map(({ id, title, minutes }) => ({ id, title, minutes, videoCount: 1 })));
    const response = await expected(await request(lessonUrl, student.cookie), 200);
    assert.equal(response.headers.get("content-encoding"), "gzip");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const lesson = await response.json();
    assert.equal(lesson.id, "first");
    assert.equal(lesson.blocks[1].transcript, undefined);
    assert.equal(JSON.stringify(lesson).includes("second"), false);
    await expected(await request(`${outlineUrl}/lessons/missing`, student.cookie), 404);
    await expected(await request(`${readerUrl}/old/bn`, student.cookie), 409);
    await expected(await request("/study/01/progress", student.cookie, "PATCH", { lessonId: "missing" }), 400);
    await expected(await request("/study/01/progress", student.cookie, "PATCH", { lessonId: "first", bookmarked: true }), 200);
    const updated = await (await expected(await request(readerUrl, student.cookie), 200)).json();
    assert.equal(updated.progress[0].bookmarked, true);
    let guideCookie = "";
    await createSession({ cookies: {} } as never, { cookie: (name: string, value: string) => { guideCookie = `${name}=${value}`; } } as never, guideId);
    const preview = await (await expected(await request(readerUrl, guideCookie), 200)).json();
    assert.equal(preview.editionId, editionId);
    assert.deepEqual(preview.progress, []);
    await db.update(enrollments).set({ guideId: null }).where(eq(enrollments.id, enrollmentId));
    await expected(await request(lessonUrl, student.cookie), 403);
    await expected(await request(lessonUrl, guideCookie), 403);
    await db.update(enrollments).set({ guideId }).where(eq(enrollments.id, enrollmentId));
    const ranged = await fetch(`${origin}/api/study-media/books/01/01-v98/video`, { headers: { "Sec-Fetch-Site": "same-origin", Cookie: student.cookie, Range: "bytes=0-9" } });
    assert.equal(ranged.status, 206);
    assert.equal(ranged.headers.get("content-type"), "video/mp4");
    assert.equal(await ranged.text(), "not really");
    // Opening the video URL in a tab is refused; a video element's request plays.
    const asTab = await fetch(`${origin}/api/study-media/books/01/01-v98/video`, { headers: { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Dest": "document", Cookie: student.cookie } });
    assert.equal(asTab.status, 403);
    const asPlayer = await fetch(`${origin}/api/study-media/books/01/01-v98/video`, { headers: { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Dest": "video", Cookie: student.cookie, Range: "bytes=0-2" } });
    assert.equal(asPlayer.status, 206);
    // A translated edition's recording is the slot id plus its language.
    const bengali = await fetch(`${origin}/api/study-media/books/01/01-v98-bn/video`, { headers: { "Sec-Fetch-Site": "same-origin", Cookie: student.cookie, Range: "bytes=0-7" } });
    assert.equal(bengali.status, 206);
    assert.equal(await bengali.text(), "bengali ");
    await expected(await request("/study-media/books/01/01-v98-hi/video", student.cookie), 404);
    await expected(await request("/study-media/books/01/01-v98-fr/video", student.cookie), 404);
    await expected(await request("/study-media/books/01/01-v97/video", student.cookie), 404);
    await expected(await request("/study-media/books/01/01-v98/captions", student.cookie), 404);
    // A slot from another course is not reachable through this course's access.
    await expected(await request("/study-media/books/01/07-v01/video", student.cookie), 404);
  });

  await t.test("send a reset link through Resend, consume one of two links and disconnect the old signed-in socket", async (t) => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.MAIL_FROM = "Adhyayaan <no-reply@example.test>";
    t.after(() => {
      delete process.env.RESEND_API_KEY;
      delete process.env.MAIL_FROM;
    });
    const resend = new EventEmitter();
    const originalFetch = globalThis.fetch;
    const resendRequests = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input !== "https://api.resend.com/emails") return originalFetch(input, init);
      resend.emit("email", init);
      return Response.json({ id: randomUUID() });
    });
    const student = await account("student");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { headers: { Cookie: student.cookie }, origin });
    sockets.push(socket);
    await once(socket, "open");
    const closed = once(socket, "close");
    const emailRequest = once(resend, "email", { signal: AbortSignal.timeout(5000) });
    const forgot = await expected(await request("/auth/password/forgot", undefined, "POST", { email: student.email }), 202);
    const [init] = await emailRequest as [RequestInit];
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer re_test");
    assert.equal(typeof init.body, "string");
    const email = JSON.parse(init.body as string);
    assert.equal(email.from, process.env.MAIL_FROM);
    assert.deepEqual(email.to, [student.email]);
    assert.equal(email.subject, "Reset your Adhyayaan password");
    const link = email.text.match(/https:\/\/example\.test\/reset-password#token=([A-Za-z0-9_-]{43})/);
    assert.ok(link);
    assert.ok(email.html.includes(`href="${link[0]}"`));
    const unknown = await expected(await request("/auth/password/forgot", undefined, "POST", { email: "unknown@example.test" }), 202);
    assert.deepEqual(await unknown.json(), await forgot.json());

    const otherLink = newResetToken();
    await db.insert(passwordResetTokens).values({
      id: randomUUID(), userId: student.id, tokenHash: otherLink.tokenHash, expiresAt: new Date(Date.now() + 60_000),
    });
    const resets = await Promise.all([link[1], otherLink.token].map((token) => request("/auth/password/reset", undefined, "POST",
      { token, newPassword: "new account password" })));
    assert.deepEqual(resets.map((response) => response.status).sort(), [200, 400]);
    const [closeCode] = await closed;
    assert.equal(closeCode, 1008);
    assert.deepEqual(await (await request("/auth/me", student.cookie)).json(), { user: null });
    const sent = resendRequests.mock.calls.filter(({ arguments: [input] }) => input === "https://api.resend.com/emails");
    assert.equal(sent.length, 2);
    assert.equal(JSON.parse(sent[1]!.arguments[1]!.body as string).subject, "Your Adhyayaan password was changed");
  });

  await t.test("sign up only with the emailed code, within the try and resend limits", async (t) => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.MAIL_FROM = "Adhyayaan <no-reply@example.test>";
    t.after(() => { delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; });
    const codes: string[] = [];
    const originalFetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input !== "https://api.resend.com/emails") return originalFetch(input, init);
      codes.push(/Your code: (\d{6})/.exec(JSON.parse(init!.body as string).text)![1]!);
      return Response.json({ id: randomUUID() });
    });
    const email = `${randomUUID()}@example.test`;
    const details = { name: "New Student", email, password: "a long enough password", lifeStage: "undergraduate", college: "Test College", discipline: "B.Sc Physics" };

    await expected(await request("/auth/register", undefined, "POST", { ...details, code: "123456" }), 400);
    await expected(await request("/auth/register/code", undefined, "POST", { email }), 202);
    assert.equal(codes.length, 1);
    await expected(await request("/auth/register/code", undefined, "POST", { email }), 429);
    assert.equal(codes.length, 1, "the cooldown stops a second email");

    const wrong = codes[0] === "000000" ? "000001" : "000000";
    const miss = await expected(await request("/auth/register", undefined, "POST", { ...details, code: wrong }), 400);
    assert.match((await miss.json()).error, /4 tries left/);
    await expected(await request("/auth/register", undefined, "POST", { ...details, college: "", code: codes[0] }), 400);
    const created = await expected(await request("/auth/register", undefined, "POST", { ...details, code: codes[0] }), 201);
    const { user } = await created.json();
    accounts.push(user.id);
    assert.equal(user.lifeStage, "undergraduate");
    await expected(await request("/auth/register", undefined, "POST", { ...details, code: codes[0] }), 400);
    await expected(await request("/auth/register/code", undefined, "POST", { email }), 409);

    const [{ signupCodes }, { eq }] = await Promise.all([import("@workspace/db"), import("drizzle-orm")]);
    const other = `${randomUUID()}@example.test`;
    await expected(await request("/auth/register/code", undefined, "POST", { email: other }), 202);
    t.after(() => db.delete(signupCodes).where(eq(signupCodes.email, other)));
    await db.update(signupCodes).set({ attempts: 4 }).where(eq(signupCodes.email, other));
    await expected(await request("/auth/register", undefined, "POST", { ...details, email: other, code: wrong === codes[1] ? "999999" : wrong }), 400);
    const locked = await expected(await request("/auth/register", undefined, "POST", { ...details, email: other, code: codes[1] }), 400);
    assert.match((await locked.json()).error, /Ask for a new code/, "the right code no longer works after the fifth wrong try");
  });

  await t.test("skipping the learning assessment lasts for one sign-in only", async () => {
    const [{ eq }, { createHash, randomBytes }] = await Promise.all([import("drizzle-orm"), import("node:crypto")]);
    const student = { id: randomUUID() };
    await db.insert(learners).values({ id: student.id, email: `${student.id}@example.test`, role: "student", passwordHash, name: "student", college: "Test College", discipline: "General", assessmentRequired: true });
    accounts.push(student.id);
    // Two sign-ins, made directly so this test does not spend the login rate limit the later tests need.
    const signIn = async () => {
      const token = randomBytes(32).toString("base64url");
      await db.insert(schema.learnerSessions).values({ tokenHash: createHash("sha256").update(token).digest("hex"), userId: student.id, expiresAt: new Date(Date.now() + 60 * 60_000) });
      return `adhyayaan_session=${token}`;
    };
    const cookie = await signIn();
    const blocked = await expected(await request("/dashboard", cookie), 403);
    assert.equal((await blocked.json()).code, "ASSESSMENT_REQUIRED");

    const skipped = await expected(await request("/learning-profile/skip", cookie, "POST"), 200);
    assert.equal((await skipped.json()).user.assessmentRequired, false);
    await expected(await request("/dashboard", cookie), 200);
    assert.equal((await (await request("/auth/me", cookie)).json()).user.assessmentRequired, false);

    const fresh = await signIn();
    await expected(await request("/dashboard", fresh), 403);
    assert.equal((await (await request("/auth/me", fresh)).json()).user.assessmentRequired, true, "a new sign-in asks again");

    // Identity sweeps and requests the reminder; Communication's consumer stores it (once per recipient and day).
    const [{ runAssessmentReminderSweep }, { and }, { startTestMessaging, eventually }] = await Promise.all([
      import("../src/lib/identity/assessment-reminders"), import("drizzle-orm"), import("./support/messaging"),
    ]);
    const stopMessaging = await startTestMessaging();
    try {
      const reminders = () => db.select().from(schema.userNotifications)
        .where(and(eq(schema.userNotifications.recipientId, student.id), eq(schema.userNotifications.type, "learning_assessment_pending")));
      // Other students in the test database may owe the assessment too: look only at this one's reminders.
      await runAssessmentReminderSweep();
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      assert.equal((await reminders()).length, 0, "no reminder on the day of sign-up");
      await db.update(learners).set({ createdAt: new Date(Date.now() - 2 * 24 * 60 * 60_000) }).where(eq(learners.id, student.id));
      assert.ok(await runAssessmentReminderSweep() >= 1);
      await runAssessmentReminderSweep();
      const sent = await eventually(async () => { const rows = await reminders(); return rows.length ? rows : null; }, "the assessment reminder");
      await new Promise((resolve) => setTimeout(resolve, 500));
      assert.equal((await reminders()).length, 1, "one reminder a day");
      assert.equal(sent[0]!.href, "/onboarding");
    } finally { await stopMessaging(); }
  });

  await t.test("read receipts, archived content and reassignment are scoped to the current guide", async () => {
    const [student, guide, replacement, admin] = await Promise.all([
      account("student"), account("guide"), account("guide"), account("superadmin"),
    ]);
    const enrollmentId = randomUUID();
    const path = `/mentorship/threads/${enrollmentId}`;
    await db.insert(enrollments).values({ id: enrollmentId, userId: student.id, guideId: guide.id, courseId: "01", hours: 60 });
    await db.insert(internshipGuides).values({ userId: replacement.id, supportedCourseIds: ["01"] });
    await syncDirectories(); // Fixtures skip events; copy them into the services' directories.
    const archiveId = randomUUID();
    await db.insert(mentorshipMessages).values({
      id: archiveId, enrollmentId, senderId: student.id, senderRole: "student", kind: "text", body: "Historical message",
    });
    const archive = await expected(await request(`${path}/messages`, guide.cookie), 200);
    assert.equal(((await archive.json()) as MentorshipMessagesResponse).thread.unreadCount, 1);
    const receipt = await expected(await request(`${path}/read`, guide.cookie, "POST", { messageId: archiveId }), 200);
    assert.equal(((await receipt.json()) as MentorshipMessagesResponse["thread"]).unreadCount, 0);
    await expected(await request(`${path}/messages/${archiveId}/encrypt`, student.cookie, "POST", {}), 400);

    async function setup(user: { id: string; cookie: string }) {
      const created = await createRecoveryIdentity(user.id, newRecoveryCode());
      await expected(await request("/mentorship/chat-key", user.cookie, "PUT", { ...created.record, previousKeyId: null }), 200);
      return created.identity;
    }
    const [studentKey, guideKey, replacementKey] = await Promise.all([setup(student), setup(guide), setup(replacement)]);
    const getKeys = async (cookie: string) => await (await expected(await request(`${path}/keys`, cookie), 200)).json() as MentorshipThreadKeys;
    const oldThread = await getKeys(student.cookie);
    assert.ok(oldThread.threadKeyId);
    const key = await deriveVerifiedThreadKey(studentKey.privateKey, { userId: student.id, publicKey: studentKey.publicKey },
      { userId: guide.id, publicKey: guideKey.publicKey }, enrollmentId, oldThread.threadKeyId);
    const backup = await sealThreadKeyBackup(studentKey, student.id, enrollmentId, oldThread.threadKeyId, key);
    await expected(await request(`${path}/keys`, student.cookie, "PUT", backup), 204);
    const messageId = randomUUID();
    const ciphertext = await encryptPayload(key, oldThread.threadKeyId,
      { enrollmentId, messageId, senderId: student.id, kind: "text" }, { v: 1, body: "Verified message" });
    await expected(await request(`${path}/messages`, student.cookie, "POST", { id: messageId, kind: "text", ciphertext }), 201);

    await expected(await request(`/superadmin/accounts/${guide.id}/role`, admin.cookie, "PATCH", { role: "student" }), 200);
    await expected(await request(`/admin/enrollments/${enrollmentId}/assign-guide`, admin.cookie, "POST"), 200);
    const newThread = await getKeys(student.cookie);
    assert.ok(newThread.threadKeyId);
    assert.notEqual(newThread.threadKeyId, oldThread.threadKeyId);
    assert.deepEqual(newThread.backups.map((entry) => entry.threadKeyId), [oldThread.threadKeyId]);
    assert.deepEqual((await getKeys(replacement.cookie)).backups, []);
    await expected(await request(`${path}/messages`, guide.cookie), 403);
    const replacementHistory = await expected(await request(`${path}/messages`, replacement.cookie), 200);
    assert.deepEqual(((await replacementHistory.json()) as MentorshipMessagesResponse).messages, []);

    const newKey = await deriveVerifiedThreadKey(studentKey.privateKey, { userId: student.id, publicKey: studentKey.publicKey },
      { userId: replacement.id, publicKey: replacementKey.publicKey }, enrollmentId, newThread.threadKeyId);
    const newMessageId = randomUUID();
    const newCiphertext = await encryptPayload(newKey, newThread.threadKeyId,
      { enrollmentId, messageId: newMessageId, senderId: student.id, kind: "text" }, { v: 1, body: "New guide message" });
    await expected(await request(`${path}/messages`, student.cookie, "POST", { id: newMessageId, kind: "text", ciphertext: newCiphertext }), 201);
    const history = await expected(await request(`${path}/messages`, replacement.cookie), 200);
    assert.deepEqual(((await history.json()) as MentorshipMessagesResponse).messages.map(({ id }) => id), [newMessageId]);
  });

  await t.test("registered browsers exchange encrypted messages without a PIN or recovery code", async () => {
    const [student, guide] = await Promise.all([account("student"), account("guide")]);
    const enrollmentId = randomUUID();
    const path = `/mentorship/threads/${enrollmentId}`;
    await db.insert(enrollments).values({ id: enrollmentId, userId: student.id, guideId: guide.id, courseId: "01", hours: 60 });
    async function register(user: { id: string; cookie: string }) {
      const stored = await createChatDevice(user.id);
      const body = { userId: user.id, publicKey: stored.publicKey, signingPublicKey: stored.signingPublicKey };
      await expected(await request(`/mentorship/devices/${stored.id}`, user.cookie, "PUT", body), 204);
      await expected(await request(`/mentorship/devices/${stored.id}`, user.cookie, "PUT", body), 204);
      return openChatDevice(user.id, stored);
    }
    const getKeys = async () => await (await expected(await request(`${path}/keys`, student.cookie), 200)).json() as MentorshipThreadKeys;
    const sender = await register(student);
    assert.equal((await getKeys()).deviceRosterId, null);
    const receiver = await register(guide);
    const receiverTablet = await register(guide);
    const { devices, deviceRosterId } = await getKeys();
    assert.ok(deviceRosterId);
    assert.equal(devices.length, 3);
    for (const user of [student, guide]) {
      const archive = await (await expected(await request("/mentorship/chat-key", user.cookie), 200)).json();
      assert.deepEqual(archive, { key: null });
    }
    const id = randomUUID();
    const context = { enrollmentId, messageId: id, senderId: student.id, kind: "text" as const };
    const originalFile = new TextEncoder().encode("Test mentorship attachment");
    const sealed = await encryptFile(originalFile.buffer);
    const signed = await (await expected(await request(`${path}/uploads`, student.cookie, "POST", { size: sealed.bytes.length }), 201)).json();
    assert.equal(new URL(signed.uploadUrl).origin, origin);
    const put = (cookie: string, bytes: Uint8Array<ArrayBuffer>) => fetch(signed.uploadUrl, {
      method: "PUT", headers: { "Sec-Fetch-Site": "same-origin", Cookie: cookie, "Content-Type": "application/octet-stream" }, body: bytes,
    });
    await expected(await put(guide.cookie, sealed.bytes), 403);
    await expected(await put(student.cookie, sealed.bytes.slice(1)), 400);
    await expected(await put(student.cookie, sealed.bytes), 204);
    await expected(await put(student.cookie, sealed.bytes), 409);
    const ciphertext = await encryptDeviceMessage(sender, devices, deviceRosterId, context, {
      v: 1, body: "Automatically encrypted",
      attachments: [{ id: signed.attachmentId, name: "test.txt", type: "text/plain", size: originalFile.length, key: sealed.key, iv: sealed.iv }],
    });
    await expected(await request(`${path}/messages`, student.cookie, "POST", {
      id, kind: "text", ciphertext, uploadTokens: [signed.uploadToken],
    }), 201);
    const saved = await (await expected(await request(`${path}/messages`, guide.cookie), 200)).json() as MentorshipMessagesResponse;
    const [message] = saved.messages;
    assert.equal(message?.encryptionVersion, 3);
    assert.ok(message?.ciphertext);
    assert.equal(message.body, "");
    const opened = await decryptDeviceMessage(receiver, context, message.ciphertext, devices);
    assert.equal(opened.body, "Automatically encrypted");
    const [attachment] = message.attachments;
    const [file] = opened.attachments ?? [];
    assert.ok(attachment?.encrypted && file);
    assert.equal(attachment.fileName, "attachment");
    const downloaded = await expected(await fetch(origin + attachment.downloadUrl, { headers: { "Sec-Fetch-Site": "same-origin", Cookie: guide.cookie } }), 200);
    const encryptedBytes = await downloaded.arrayBuffer();
    assert.deepEqual(new Uint8Array(encryptedBytes), sealed.bytes);
    assert.deepEqual(new Uint8Array(await decryptFile(encryptedBytes, file.key, file.iv)), originalFile);
    assert.equal((await decryptDeviceMessage(receiverTablet, context, message.ciphertext, devices)).body, "Automatically encrypted");

    const edited = await encryptDeviceMessage(sender, devices, deviceRosterId, context, { v: 1, body: "Edited on the same device" });
    await expected(await request(`${path}/messages/${id}`, student.cookie, "PATCH", { ciphertext: edited }), 200);
    const refreshed = await (await expected(await request(`${path}/messages`, guide.cookie), 200)).json() as MentorshipMessagesResponse;
    assert.equal((await decryptDeviceMessage(receiver, context, refreshed.messages[0]!.ciphertext!, devices)).body, "Edited on the same device");

    const video = new Uint8Array(10 * 1024 * 1024 + 1024).fill(23);
    const sealedVideo = await encryptFile(video.buffer);
    const videoUpload = await (await expected(await request(`${path}/uploads`, student.cookie, "POST", {
      size: sealedVideo.bytes.length,
    }), 201)).json();
    assert.equal(videoUpload.chunkSize, 1024 * 1024);
    const videoUrl = new URL(videoUpload.uploadUrl);
    const putPart = (part: Uint8Array<ArrayBuffer>) => fetch(videoUrl, {
      method: "PUT", headers: { "Sec-Fetch-Site": "same-origin", Cookie: student.cookie, "Content-Type": "application/octet-stream" }, body: part,
    });
    await expected(await putPart(sealedVideo.bytes.subarray(0, 1024)), 400);
    for (let offset = 0; offset < sealedVideo.bytes.length; offset += videoUpload.chunkSize) {
      videoUrl.searchParams.set("part", String(offset / videoUpload.chunkSize));
      await expected(await putPart(sealedVideo.bytes.subarray(offset, offset + videoUpload.chunkSize)), 204);
    }
    const videoMessageId = randomUUID();
    const videoContext = { ...context, messageId: videoMessageId };
    const videoCiphertext = await encryptDeviceMessage(sender, devices, deviceRosterId, videoContext, {
      v: 1, body: "",
      attachments: [{
        id: videoUpload.attachmentId, name: "test.mp4", type: "video/mp4",
        size: video.length, key: sealedVideo.key, iv: sealedVideo.iv,
      }],
    });
    const sent = await (await expected(await request(`${path}/messages`, student.cookie, "POST", {
      id: videoMessageId, kind: "text", ciphertext: videoCiphertext, uploadTokens: [videoUpload.uploadToken],
    }), 201)).json() as MentorshipMessagesResponse["messages"][number];
    const [videoAttachment] = sent.attachments;
    assert.ok(videoAttachment?.encrypted);
    const received = await expected(await fetch(origin + videoAttachment.downloadUrl, { headers: { "Sec-Fetch-Site": "same-origin", Cookie: guide.cookie } }), 200);
    assert.deepEqual(new Uint8Array(await received.arrayBuffer()), sealedVideo.bytes);
  });

  await t.test("chat opens in any browser and earlier browser-only messages move to the account key", async () => {
    const [student, guide] = await Promise.all([account("student"), account("guide")]);
    const enrollmentId = randomUUID();
    const path = `/mentorship/threads/${enrollmentId}`;
    await db.insert(enrollments).values({ id: enrollmentId, userId: student.id, guideId: guide.id, courseId: "01", hours: 60 });

    const secretOf = async (cookie: string) => ((await (await expected(await request("/mentorship/chat-secret", cookie), 200)).json()) as { secret: string }).secret;
    const studentSecret = await secretOf(student.cookie);
    assert.match(studentSecret, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(await secretOf(student.cookie), studentSecret);
    assert.notEqual(await secretOf(guide.cookie), studentSecret);
    const configured = process.env.CHAT_KEY_SECRET;
    delete process.env.CHAT_KEY_SECRET;
    try { await expected(await request("/mentorship/chat-secret", student.cookie), 503); }
    finally { process.env.CHAT_KEY_SECRET = configured; }

    // An earlier version: the student's browser holds a device key and writes a browser-only message.
    const registerDevice = async (user: { id: string; cookie: string }) => {
      const stored = await createChatDevice(user.id);
      await expected(await request(`/mentorship/devices/${stored.id}`, user.cookie, "PUT", {
        userId: user.id, publicKey: stored.publicKey, signingPublicKey: stored.signingPublicKey,
      }), 204);
      return openChatDevice(user.id, stored);
    };
    const studentDevice = await registerDevice(student);
    await registerDevice(guide);
    const roster = await (await expected(await request(`${path}/keys`, student.cookie), 200)).json() as MentorshipThreadKeys;
    const earlierId = randomUUID();
    const context = { enrollmentId, messageId: earlierId, senderId: student.id, kind: "text" as const };
    const earlier = await encryptDeviceMessage(studentDevice, roster.devices, roster.deviceRosterId!, context, { v: 1, body: "Written in browser A" });
    await expected(await request(`${path}/messages`, student.cookie, "POST", { id: earlierId, kind: "text", ciphertext: earlier }), 201);

    // Account keys, opened with the server's per-account secret.
    async function setUpAccount(user: { id: string; cookie: string }) {
      const { record } = await createAccountIdentity(user.id, await secretOf(user.cookie));
      await expected(await request("/mentorship/chat-key", user.cookie, "PUT", { ...record, previousKeyId: null }), 200);
    }
    await Promise.all([setUpAccount(student), setUpAccount(guide)]);
    async function openInNewBrowser(user: { id: string; cookie: string }) {
      const { key } = await (await expected(await request("/mentorship/chat-key", user.cookie), 200)).json();
      return unlockAccountIdentity(user.id, key, await secretOf(user.cookie));
    }
    const studentAccount = await openInNewBrowser(student);
    const keys = await (await expected(await request(`${path}/keys`, student.cookie), 200)).json() as MentorshipThreadKeys;
    assert.ok(keys.threadKeyId);
    const guidePublicKey = keys.participants.find((person) => person.userId === guide.id)!.publicKey!;
    const threadKey = await deriveVerifiedThreadKey(studentAccount.privateKey, { userId: student.id, publicKey: studentAccount.publicKey },
      { userId: guide.id, publicKey: guidePublicKey }, enrollmentId, keys.threadKeyId);
    const moved = await encryptPayload(threadKey, keys.threadKeyId, context, { v: 1, body: "Written in browser A" });

    await expected(await request(`${path}/messages/${earlierId}/encrypt`, guide.cookie, "POST", { ciphertext: moved }), 403);
    await expected(await request(`${path}/messages/${earlierId}/encrypt`, student.cookie, "POST", { ciphertext: earlier }), 400);
    await expected(await request(`${path}/messages/${earlierId}/encrypt`, student.cookie, "POST", { ciphertext: moved }), 204);
    await expected(await request(`${path}/messages/${earlierId}/encrypt`, student.cookie, "POST", { ciphertext: moved }), 409);

    // The guide reads it in a browser that never held a device key.
    const guideAccount = await openInNewBrowser(guide);
    const guideKey = await deriveVerifiedThreadKey(guideAccount.privateKey, { userId: guide.id, publicKey: guideAccount.publicKey },
      { userId: student.id, publicKey: studentAccount.publicKey }, enrollmentId, keys.threadKeyId);
    const listed = await (await expected(await request(`${path}/messages`, guide.cookie), 200)).json() as MentorshipMessagesResponse;
    const [message] = listed.messages;
    assert.equal(message?.encryptionVersion, 2);
    assert.equal((await decryptPayload(guideKey, context, message!.ciphertext!)).body, "Written in browser A");
  });

  await t.test("the inbox follows the latest message and updates with the conversation closed", async () => {
    const [guide, first, second] = await Promise.all([account("guide"), account("student"), account("student")]);
    const [firstId, secondId, emptyId] = [randomUUID(), randomUUID(), randomUUID()];
    const day = 86_400_000;
    const oldTime = new Date(Date.now() - day);
    await db.insert(enrollments).values([
      { id: firstId, userId: first.id, guideId: guide.id, courseId: "01", hours: 60, createdAt: new Date(Date.now() - 3 * day) },
      { id: secondId, userId: second.id, guideId: guide.id, courseId: "01", hours: 60, createdAt: new Date(Date.now() - 2 * day) },
      { id: emptyId, userId: second.id, guideId: guide.id, courseId: "02", hours: 60 },
    ]);
    await db.insert(mentorshipMessages).values({
      id: randomUUID(), enrollmentId: secondId, senderId: second.id, senderRole: "student",
      kind: "text", body: "A previous project update", createdAt: oldTime,
    });
    const inbox = async () => await (await expected(await request("/mentorship/threads", guide.cookie), 200)).json() as MentorshipThread[];
    const initial = await inbox();
    assert.equal(initial[0]?.enrollmentId, secondId);
    assert.equal(initial[0]?.lastMessage?.archivedText, "A previous project update");
    assert.equal(initial[0]?.lastMessageAt, oldTime.toISOString());
    assert.equal(initial.find((thread) => thread.enrollmentId === emptyId)?.lastMessage, null);

    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { headers: { Cookie: guide.cookie }, origin });
    sockets.push(socket);
    await once(socket, "open");
    const register = async (user: { id: string; cookie: string }) => {
      const stored = await createChatDevice(user.id);
      await expected(await request(`/mentorship/devices/${stored.id}`, user.cookie, "PUT", {
        userId: user.id, publicKey: stored.publicKey, signingPublicKey: stored.signingPublicKey,
      }), 204);
      return openChatDevice(user.id, stored);
    };
    const [sender, recipient] = await Promise.all([register(first), register(guide)]);
    const path = `/mentorship/threads/${firstId}`;
    const { devices, deviceRosterId } = await (await expected(await request(`${path}/keys`, first.cookie), 200)).json() as MentorshipThreadKeys;
    assert.ok(deviceRosterId);
    const id = randomUUID();
    const context = { enrollmentId: firstId, messageId: id, senderId: first.id, kind: "text" as const };
    const ciphertext = await encryptDeviceMessage(sender, devices, deviceRosterId, context, { v: 1, body: "Newest inbox preview" });
    const inboxUpdate = async () => {
      for await (const [frame] of on(socket, "message", { signal: AbortSignal.timeout(5000) })) {
        const event = JSON.parse(frame.toString());
        if (event.type === "mentorship.thread-updated" && event.enrollmentId === firstId) return;
      }
    };
    const [response] = await Promise.all([
      request(`${path}/messages`, first.cookie, "POST", { id, kind: "text", ciphertext }).then((result) => expected(result, 201)),
      inboxUpdate(),
    ]);
    const sent = await response.json() as { createdAt: string };
    const updated = await inbox();
    assert.deepEqual(updated.map((thread) => thread.enrollmentId), [firstId, secondId, emptyId]);
    assert.equal(updated[0]?.lastMessageAt, sent.createdAt);
    assert.equal(updated[0]?.lastMessage?.id, id);
    assert.equal(updated[0]?.lastMessage?.archivedText, null);
    assert.ok(updated[0]?.lastMessage?.ciphertext);
    assert.equal((await decryptDeviceMessage(recipient, context, updated[0].lastMessage.ciphertext, devices)).body, "Newest inbox preview");

    await Promise.all([
      request(`${path}/messages/${id}`, first.cookie, "DELETE").then((result) => expected(result, 200)),
      inboxUpdate(),
    ]);
    const [deleted] = await inbox();
    assert.equal(deleted?.lastMessagePreview, "Message deleted");
    assert.equal(deleted?.lastMessage?.ciphertext, null);
    assert.equal(deleted?.lastMessageAt, sent.createdAt);
    socket.close();
  });

  await t.test("live practice reserves time while the provider is pending and releases a failed reservation", async (live) => {
    const learner = await account("student");
    let notifyStarted!: () => void;
    let finishRequest!: () => void;
    const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
    const finish = new Promise<void>((resolve) => { finishRequest = resolve; });
    let calls = 0;
    const provider = createServer(async (_req, res) => {
      if (++calls === 1) {
        notifyStarted();
        await finish;
        res.writeHead(503).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ value: "test-session" }));
    });
    live.after(async () => {
      finishRequest();
      await new Promise<void>((resolve) => provider.close(() => resolve()));
    });
    provider.listen(0, "127.0.0.1");
    await once(provider, "listening");
    const providerAddress = provider.address();
    assert.ok(providerAddress && typeof providerAddress === "object");
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = `http://127.0.0.1:${providerAddress.port}`;
    const start = () => request("/ai/live/sessions", learner.cookie, "POST", {
      mode: "interview", language: "en", minutes: 5, interview: { role: "Intern", kind: "hr" },
    });
    const first = start();
    await started;
    await expected(await start(), 429);
    assert.equal(calls, 1);
    finishRequest();
    await expected(await first, 502);
    await expected(await start(), 201);
  });
});
