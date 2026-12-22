// Account erasure end to end, through the outbox and the local Kafka broker (deploy/local/compose.yaml).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test" || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;
const storageRoot = await mkdtemp(join(tmpdir(), "adhyayaan-erasure-test-"));
process.env.STORAGE_PROVIDER = "local";
process.env.LOCAL_STORAGE_ROOT = storageRoot;
delete process.env.PRIVATE_OBJECT_DIR;

await (await import("../src/single-process")).startSingleProcess();
const { startTestMessaging, syncDirectories, eventually } = await import("./support/messaging");
const schema = await import("@workspace/db");
const { and, eq, inArray } = await import("drizzle-orm");
const { requestErasure, erasureStatus, ErasureRefusedError } = await import("../src/lib/identity/erasure");
const { runStorageDeletions } = await import("../src/lib/storage-deletions");
const { emitEvent } = await import("../src/lib/events");
const { SERVICES } = await import("../src/services/registry");
const { db, pool, learners } = schema;

async function account(role: "student" | "guide" | "superadmin") {
  const id = randomUUID();
  await db.insert(learners).values({ id, email: `${id}@example.test`, role, passwordHash: "x", name: `${role} ${id.slice(0, 4)}`, college: "C", discipline: "D" });
  return id;
}

async function finished(requestId: string) {
  return eventually(async () => {
    const [status] = await erasureStatus(requestId);
    return status?.completedAt ? status : null;
  }, `erasure ${requestId} to complete`, 90_000);
}

test("an erasure removes the account everywhere, its files too, and replay cannot bring it back", { timeout: 240_000 }, async (t) => {
  const stopMessaging = await startTestMessaging();
  t.after(async () => { await stopMessaging(); await pool.end(); await rm(storageRoot, { recursive: true, force: true }); });

  const [student, guide, other] = await Promise.all([account("student"), account("guide"), account("student")]);
  const mine = randomUUID();
  const theirs = randomUUID();
  await db.insert(schema.enrollments).values([
    { id: mine, userId: student, courseId: "erasure-test-course", hours: 120, guideId: guide, mentorshipGuideAssignedAt: new Date() },
    { id: theirs, userId: other, courseId: "erasure-test-course", hours: 120, guideId: guide, mentorshipGuideAssignedAt: new Date() },
  ]);
  await db.insert(schema.workLogs).values({ id: randomUUID(), userId: student, enrollmentId: mine, date: "2026-12-01", hours: 2, activity: "a", learning: "b" });
  await db.insert(schema.profileActivity).values({ eventId: randomUUID(), learnerId: student, type: "worklog.created", source: "learning", occurredAt: new Date() });
  await db.insert(schema.aiConversations).values({ id: randomUUID(), userId: student, title: "t" });
  await db.insert(schema.learnerSessions).values({ tokenHash: randomUUID(), userId: student, expiresAt: new Date(Date.now() + 86_400_000) });
  const guideInTheirs = randomUUID();
  const fromStudent = randomUUID();
  const fromGuideToStudent = randomUUID();
  await db.insert(schema.mentorshipMessages).values([
    { id: fromStudent, enrollmentId: mine, senderId: student, senderRole: "student", kind: "text" },
    { id: fromGuideToStudent, enrollmentId: mine, senderId: guide, senderRole: "guide", kind: "text" },
    { id: guideInTheirs, enrollmentId: theirs, senderId: guide, senderRole: "guide", kind: "text" },
  ]);
  const objectId = randomUUID();
  const filePath = join(storageRoot, "mentor-chat", objectId);
  await mkdir(join(storageRoot, "mentor-chat"), { recursive: true });
  await writeFile(filePath, "encrypted bytes");
  await db.insert(schema.mentorshipAttachments).values({
    id: randomUUID(), messageId: fromStudent, objectPath: `/objects/mentor-chat/${objectId}`, fileName: "f.bin", contentType: "application/octet-stream", size: 15, uploadedBy: student,
  } as typeof schema.mentorshipAttachments.$inferInsert);
  const aboutStudent = randomUUID();
  await db.insert(schema.userNotifications).values([
    { id: randomUUID(), recipientId: student, type: "t", title: "for the student" },
    { id: aboutStudent, recipientId: other, actorId: student, type: "t", title: "the student did something" },
  ]);
  await syncDirectories();

  await t.test("the request is refused without a reason, and is idempotent", async () => {
    await assert.rejects(requestErasure({ learnerId: student, requestedBy: "test", reason: " " }), ErasureRefusedError);
  });

  const { requestId, created } = await requestErasure({ learnerId: student, requestedBy: "integration test", reason: "learner asked (test)" });
  assert.equal(created, true);
  assert.deepEqual(await requestErasure({ learnerId: student, requestedBy: "again", reason: "again" }), { requestId, created: false });

  await t.test("the account is blanked and signed out at once", async () => {
    const [row] = await db.select().from(learners).where(eq(learners.id, student));
    assert.ok(row?.erasedAt);
    assert.equal(row!.name, "");
    assert.equal(row!.email, `erased-${student}@erased.invalid`);
    assert.equal(row!.passwordHash, "");
    assert.equal((await db.select().from(schema.learnerSessions).where(eq(schema.learnerSessions.userId, student))).length, 0);
  });

  const status = await finished(requestId);
  await t.test("every service reported and the account row is gone", async () => {
    assert.deepEqual(status.waitingFor, []);
    assert.deepEqual(status.completions.map((row) => row.service).sort(), SERVICES.filter((service) => service !== "identity").sort());
    assert.equal((await db.select().from(learners).where(eq(learners.id, student))).length, 0);
    const tombstones = await db.select().from(schema.erasedSubjects).where(eq(schema.erasedSubjects.learnerId, student));
    assert.deepEqual(tombstones.map((row) => row.service).sort(), [...SERVICES].sort());
  });

  await t.test("each service's rows are deleted or unlinked as the old cascades did", async () => {
    assert.equal((await db.select().from(schema.enrollments).where(eq(schema.enrollments.id, mine))).length, 0);
    assert.equal((await db.select().from(schema.workLogs).where(eq(schema.workLogs.userId, student))).length, 0);
    assert.equal((await db.select().from(schema.profileActivity).where(eq(schema.profileActivity.learnerId, student))).length, 0);
    assert.equal((await db.select().from(schema.aiConversations).where(eq(schema.aiConversations.userId, student))).length, 0);
    // The guide's messages in the student's conversation go with it; the guide's other conversations stay.
    assert.equal((await db.select().from(schema.mentorshipMessages).where(inArray(schema.mentorshipMessages.id, [fromStudent, fromGuideToStudent]))).length, 0);
    assert.equal((await db.select().from(schema.mentorshipMessages).where(eq(schema.mentorshipMessages.id, guideInTheirs))).length, 1);
    const [notice] = await db.select().from(schema.userNotifications).where(eq(schema.userNotifications.id, aboutStudent));
    assert.equal(notice!.actorId, null);
    assert.equal((await db.select().from(schema.userNotifications).where(eq(schema.userNotifications.recipientId, student))).length, 0);
    assert.equal((await db.select().from(schema.communicationMentorshipRooms).where(eq(schema.communicationMentorshipRooms.enrollmentId, mine))).length, 0);
    for (const directory of [schema.profileLearnerDirectory, schema.learningLearnerDirectory, schema.communicationLearnerDirectory, schema.projectsLearnerDirectory]) {
      const [row] = await db.select().from(directory).where(eq(directory.id, student));
      assert.equal(row?.erased, true);
      assert.equal(row?.name, "");
      assert.equal(row?.email, "");
    }
    assert.equal((await db.select().from(schema.communicationEnrollmentDirectory).where(eq(schema.communicationEnrollmentDirectory.learnerId, student))).length, 0);
  });

  await t.test("the attachment is removed from storage", async () => {
    assert.ok(await runStorageDeletions("communication") >= 1);
    await assert.rejects(stat(filePath), { code: "ENOENT" });
    const [queued] = await db.select().from(schema.storageDeletions).where(eq(schema.storageDeletions.objectPath, `/objects/mentor-chat/${objectId}`));
    assert.ok(queued?.deletedAt);
  });

  await t.test("a late or replayed event about the learner is dropped", async () => {
    const eventKey = randomUUID();
    await emitEvent(db, { type: "worklog.created", learnerId: student, key: eventKey, payload: { courseId: "erasure-test-course", hours: 1, date: "2026-12-02" } });
    await eventually(async () => (await db.select().from(schema.eventProcessed)
      .where(and(eq(schema.eventProcessed.consumer, "profile"), eq(schema.eventProcessed.eventId, `worklog.created:${eventKey}`)))).length > 0, "the profile consumer to see the event");
    assert.equal((await db.select().from(schema.profileActivity).where(eq(schema.profileActivity.learnerId, student))).length, 0);
  });

  await t.test("erasing a guide releases their learners, keeps those conversations and renews their keys", async () => {
    const [before] = await db.select().from(schema.communicationMentorshipRooms).where(eq(schema.communicationMentorshipRooms.enrollmentId, theirs));
    assert.equal(before?.guideId, guide);
    const { requestId: guideRequest } = await requestErasure({ learnerId: guide, requestedBy: "integration test", reason: "guide left (test)" });
    await finished(guideRequest);
    const [enrollment] = await db.select().from(schema.enrollments).where(eq(schema.enrollments.id, theirs));
    assert.equal(enrollment!.guideId, null);
    const [room] = await db.select().from(schema.communicationMentorshipRooms).where(eq(schema.communicationMentorshipRooms.enrollmentId, theirs));
    assert.equal(room!.guideId, null);
    assert.notEqual(room!.keyEpoch, before!.keyEpoch);
    assert.equal((await db.select().from(schema.mentorshipMessages).where(eq(schema.mentorshipMessages.id, guideInTheirs))).length, 0);
    assert.equal((await db.select().from(learners).where(eq(learners.id, other))).length, 1);
  });

  await db.delete(learners).where(eq(learners.id, other));
});
