import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream";
import { Router, type IRouter } from "express";
import { and, asc, count, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  db,
  enrollments,
  learners,
  mentorshipAttachments,
  mentorshipMessages,
  mentorshipMessageReactions,
  mentorshipNotificationPreferences,
  userNotificationPreferences,
  mentorshipQuestions,
  mentorshipThreadKeys,
  mentorshipThreadReads,
  userChatKeys,
  type Learner,
  type MentorshipMessage,
} from "@workspace/db";
import {
  CreateMentorshipMeetEventBody,
  CreateMentorshipMeetEventParams,
  CreateMentorshipMeetEventResponse,
  DeleteMentorshipMessageParams,
  DeleteMentorshipMessageResponse,
  EditMentorshipMessageBody,
  EditMentorshipMessageParams,
  EditMentorshipMessageResponse,
  AnswerMentorshipQuestionBody,
  AnswerMentorshipQuestionParams,
  AnswerMentorshipQuestionResponse,
  DownloadMentorshipAttachmentParams,
  EncryptLegacyMentorshipMessageBody,
  EncryptLegacyMentorshipMessageParams,
  EncryptLegacyMentorshipMessageResponse,
  GetMentorshipThreadKeysParams,
  GetMentorshipThreadKeysResponse,
  GetMyChatKeyResponse,
  SaveMyChatKeyBody,
  SaveMyChatKeyResponse,
  ShareMentorshipThreadKeysBody,
  ShareMentorshipThreadKeysParams,
  ShareMentorshipThreadKeysResponse,
  ListMentorshipMessagesParams,
  ListMentorshipMessagesResponse,
  ListMentorshipThreadsResponse,
  RequestMentorshipUploadBody,
  RequestMentorshipUploadResponse,
  SendMentorshipMessageBody,
  SendMentorshipMessageResponse,
  ToggleMentorshipMessageReactionBody,
  ToggleMentorshipMessageReactionParams,
  ToggleMentorshipMessageReactionResponse,
  UpdateMentorshipNotificationPreferenceBody,
} from "@workspace/api-zod";
import { checkAssessment, requireLearner } from "../lib/auth";
import { findCourse } from "../lib/catalog";
import { CalendarNotConnectedError, createMeetEvent } from "../lib/google-calendar";
import { logger } from "../lib/logger";
import { getBrowserNotificationPreference, notifyUser } from "../lib/notifications";
import {
  publishMentorshipMessage,
  publishMentorshipNotification,
  publishMentorshipKeys,
  publishMentorshipRead,
} from "../lib/mentorship-events";
import { CHAT_REACTIONS, readPositionIncludesMessage, summarizeChatReactions } from "../lib/chat-features";
import { getMentorshipCounterpartId } from "../lib/mentorship-notifications";
import {
  canAccessMentorshipThread,
  canSendMentorshipMessage,
  MAX_MENTORSHIP_ATTACHMENT_BYTES,
  sanitizeMentorshipFileName,
} from "../lib/mentorship-rules";
import {
  CIPHERTEXT_VERSION,
  ciphertextThreadKeyId,
  decideWraps,
  ENCRYPTED_CONTENT_TYPE,
  ENCRYPTION_OVERHEAD_BYTES,
  encryptedPreview,
  isValidChatIdentity,
  mentorshipNotificationCopy,
  validWraps,
} from "../lib/mentorship-keys";
import {
  createMentorshipUpload,
  mentorshipObjectFile,
  verifyMentorshipUploadToken,
  verifyUploadedMentorshipFile,
  type MentorshipUploadClaims,
} from "../lib/mentorship-storage";

const router: IRouter = Router();
router.use("/mentorship", requireLearner, checkAssessment);

type EnrollmentRow = typeof enrollments.$inferSelect;
type PersonSummary = Pick<Learner, "id" | "name" | "role">;

function roleCanUseMentorship(user: Learner): boolean {
  return user.role === "student" || user.role === "guide";
}

async function loadEnrollmentAccess(
  enrollmentId: string,
  user: Learner,
): Promise<{ enrollment: EnrollmentRow; student: PersonSummary; guide: PersonSummary | null } | null> {
  const [enrollment] = await db.select().from(enrollments)
    .where(eq(enrollments.id, enrollmentId)).limit(1);
  if (!enrollment || !canAccessMentorshipThread(user, enrollment)) return null;
  const [student] = await db.select({ id: learners.id, name: learners.name, role: learners.role })
    .from(learners).where(eq(learners.id, enrollment.userId)).limit(1);
  if (!student) return null;
  const [guide] = enrollment.guideId
    ? await db.select({ id: learners.id, name: learners.name, role: learners.role })
      .from(learners).where(eq(learners.id, enrollment.guideId)).limit(1)
    : [];
  return {
    enrollment,
    student,
    guide: guide?.role === "guide" ? guide : null,
  };
}

function threadView(
  enrollment: EnrollmentRow,
  student: PersonSummary,
  guide: PersonSummary | null,
  user: Learner,
  latest?: { kind: "text" | "meeting" | "question" | "question_response"; deletedAt: Date | null; createdAt: Date },
  messageCount = 0,
  unreadCount = 0,
) {
  const course = findCourse(enrollment.courseId);
  if (!course) return null;
  // The server cannot read messages, so the preview names the kind of message only.
  const lastMessagePreview = latest ? encryptedPreview(latest.kind, !!latest.deletedAt) : null;
  return {
    enrollmentId: enrollment.id,
    courseId: course.id,
    courseTitle: course.title,
    hours: enrollment.hours,
    status: enrollment.status,
    studentId: student.id,
    studentName: student.name,
    guideId: guide?.id ?? null,
    guideName: guide?.name ?? null,
    canSend: canSendMentorshipMessage(user, enrollment) && !!guide,
    lastMessagePreview,
    lastMessageAt: latest?.createdAt ?? null,
    messageCount,
    unreadCount,
  };
}

async function buildThread(
  enrollment: EnrollmentRow,
  user: Learner,
): Promise<ReturnType<typeof threadView> | null> {
  const access = await loadEnrollmentAccess(enrollment.id, user);
  if (!access) return null;
  const [latest] = await db.selectDistinctOn([mentorshipMessages.enrollmentId], {
    kind: mentorshipMessages.kind,
    deletedAt: mentorshipMessages.deletedAt,
    createdAt: mentorshipMessages.createdAt,
  }).from(mentorshipMessages)
    .where(eq(mentorshipMessages.enrollmentId, enrollment.id))
    .orderBy(mentorshipMessages.enrollmentId, desc(mentorshipMessages.createdAt), desc(mentorshipMessages.id));
  const [summary] = await db.select({ total: count() }).from(mentorshipMessages)
    .where(eq(mentorshipMessages.enrollmentId, enrollment.id));
  return threadView(access.enrollment, access.student, access.guide, user, latest, summary?.total ?? 0, 0);
}

router.get("/mentorship/threads", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  const rows = user.role === "student"
    ? await db.select().from(enrollments).where(eq(enrollments.userId, user.id)).orderBy(desc(enrollments.createdAt))
    : await db.select().from(enrollments).where(eq(enrollments.guideId, user.id)).orderBy(desc(enrollments.createdAt));
  if (rows.length === 0) {
    res.set("Cache-Control", "private, no-store");
    res.json(ListMentorshipThreadsResponse.parse([]));
    return;
  }

  const enrollmentIds = rows.map((row) => row.id);
  const personIds = [...new Set(rows.flatMap((row) => [row.userId, ...(row.guideId ? [row.guideId] : [])]))];
  const people = await db.select({ id: learners.id, name: learners.name, role: learners.role })
    .from(learners).where(inArray(learners.id, personIds));
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const latestRows = await db.selectDistinctOn([mentorshipMessages.enrollmentId], {
    enrollmentId: mentorshipMessages.enrollmentId,
    kind: mentorshipMessages.kind,
    deletedAt: mentorshipMessages.deletedAt,
    createdAt: mentorshipMessages.createdAt,
  }).from(mentorshipMessages)
    .where(inArray(mentorshipMessages.enrollmentId, enrollmentIds))
    .orderBy(mentorshipMessages.enrollmentId, desc(mentorshipMessages.createdAt), desc(mentorshipMessages.id));
  const latestByEnrollment = new Map(latestRows.map((row) => [row.enrollmentId, row]));
  const countRows = await db.select({ enrollmentId: mentorshipMessages.enrollmentId, total: count() })
    .from(mentorshipMessages).where(inArray(mentorshipMessages.enrollmentId, enrollmentIds))
    .groupBy(mentorshipMessages.enrollmentId);
  const countByEnrollment = new Map(countRows.map((row) => [row.enrollmentId, row.total]));
  const unreadRows = await db.select({
    enrollmentId: mentorshipMessages.enrollmentId,
    total: count(),
  }).from(mentorshipMessages)
    .leftJoin(mentorshipThreadReads, and(
      eq(mentorshipThreadReads.enrollmentId, mentorshipMessages.enrollmentId),
      eq(mentorshipThreadReads.userId, user.id),
    ))
    .where(and(
      inArray(mentorshipMessages.enrollmentId, enrollmentIds),
      ne(mentorshipMessages.senderId, user.id),
      or(
        isNull(mentorshipThreadReads.userId),
        isNull(mentorshipThreadReads.lastReadAt),
        sql`(${mentorshipMessages.createdAt}, ${mentorshipMessages.id}) > (${mentorshipThreadReads.lastReadAt}, ${mentorshipThreadReads.lastReadMessageId})`,
      ),
    ))
    .groupBy(mentorshipMessages.enrollmentId);
  const unreadByEnrollment = new Map(unreadRows.map((row) => [row.enrollmentId, row.total]));

  const result = rows.flatMap((enrollment) => {
    const student = peopleById.get(enrollment.userId);
    const rawGuide = enrollment.guideId ? peopleById.get(enrollment.guideId) : undefined;
    if (!student) return [];
    const guide = rawGuide?.role === "guide" ? rawGuide : null;
    const value = threadView(
      enrollment,
      student,
      guide,
      user,
      latestByEnrollment.get(enrollment.id),
      countByEnrollment.get(enrollment.id) ?? 0,
      unreadByEnrollment.get(enrollment.id) ?? 0,
    );
    return value ? [value] : [];
  });
  res.set("Cache-Control", "private, no-store");
  res.json(ListMentorshipThreadsResponse.parse(result));
});

router.get("/mentorship/notification-preference", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  res.set("Cache-Control", "private, no-store");
  res.json({ browserNotificationsEnabled: await getBrowserNotificationPreference(user.id) });
});

router.put("/mentorship/notification-preference", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  const parsed = UpdateMentorshipNotificationPreferenceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose whether browser notifications are enabled." });
    return;
  }
  const [preference] = await db.transaction(async (tx) => {
    const [legacy] = await tx.insert(mentorshipNotificationPreferences).values({
      userId: user.id,
      browserNotificationsEnabled: parsed.data.browserNotificationsEnabled,
    }).onConflictDoUpdate({
      target: mentorshipNotificationPreferences.userId,
      set: {
        browserNotificationsEnabled: parsed.data.browserNotificationsEnabled,
        updatedAt: new Date(),
      },
    }).returning({ browserNotificationsEnabled: mentorshipNotificationPreferences.browserNotificationsEnabled });
    await tx.insert(userNotificationPreferences).values({
      userId: user.id,
      browserNotificationsEnabled: parsed.data.browserNotificationsEnabled,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: userNotificationPreferences.userId,
      set: {
        browserNotificationsEnabled: parsed.data.browserNotificationsEnabled,
        updatedAt: new Date(),
      },
    });
    return [legacy];
  });
  res.set("Cache-Control", "private, no-store");
  res.json(preference);
});

async function getMessagesForEnrollment(enrollmentId: string, viewerId: string) {
  const rows = await db.select({
    message: mentorshipMessages,
    senderName: learners.name,
  }).from(mentorshipMessages)
    .innerJoin(learners, eq(learners.id, mentorshipMessages.senderId))
    .where(eq(mentorshipMessages.enrollmentId, enrollmentId))
    .orderBy(asc(mentorshipMessages.createdAt), asc(mentorshipMessages.id));
  if (rows.length === 0) return [];
  const messageIds = rows.map((row) => row.message.id);
  const questionIds = rows.filter((row) => row.message.kind === "question").map((row) => row.message.id);
  const [attachments, reactionRows, readRows] = await Promise.all([
    db.select().from(mentorshipAttachments)
      .where(inArray(mentorshipAttachments.messageId, messageIds))
      .orderBy(asc(mentorshipAttachments.createdAt)),
    db.select().from(mentorshipMessageReactions)
      .where(inArray(mentorshipMessageReactions.messageId, messageIds)),
    db.select().from(mentorshipThreadReads)
      .where(and(eq(mentorshipThreadReads.enrollmentId, enrollmentId), ne(mentorshipThreadReads.userId, viewerId))),
  ]);
  const questions = questionIds.length
    ? await db.select().from(mentorshipQuestions).where(inArray(mentorshipQuestions.messageId, questionIds))
    : [];
  const questionsByMessage = new Map(questions.map((question) => [question.messageId, question]));
  const reactionsByMessage = summarizeChatReactions(reactionRows, viewerId);
  const counterpartRead = readRows[0];
  const attachmentsByMessage = new Map<string, typeof attachments>();
  for (const attachment of attachments) {
    const group = attachmentsByMessage.get(attachment.messageId) ?? [];
    group.push(attachment);
    attachmentsByMessage.set(attachment.messageId, group);
  }
  return rows.map(({ message, senderName }) => ({
    ...message,
    body: message.deletedAt ? "" : message.body,
    senderName,
    readByCount: message.senderId === viewerId && readPositionIncludesMessage(
      counterpartRead?.lastReadAt ?? null,
      counterpartRead?.lastReadMessageId ?? null,
      message.createdAt,
      message.id,
    ) ? 1 : 0,
    reactions: message.deletedAt ? [] : reactionsByMessage.get(message.id) ?? [],
    question: questionsByMessage.get(message.id)
      ? {
          type: questionsByMessage.get(message.id)!.type,
          options: questionsByMessage.get(message.id)!.options,
        }
      : null,
    attachments: message.deletedAt ? [] : (attachmentsByMessage.get(message.id) ?? []).map((attachment) => ({
      id: attachment.id,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      size: attachment.size,
      downloadUrl: `/api/mentorship/attachments/${attachment.id}`,
      isImage: attachment.contentType.startsWith("image/"),
      encrypted: attachment.encrypted,
    })),
  }));
}

router.get("/mentorship/threads/:enrollmentId/messages", async (req, res): Promise<void> => {
  const params = ListMentorshipMessagesParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Choose a valid course conversation." });
    return;
  }
  const access = await loadEnrollmentAccess(params.data.enrollmentId, req.learner!);
  if (!access) {
    const [exists] = await db.select({ id: enrollments.id }).from(enrollments)
      .where(eq(enrollments.id, params.data.enrollmentId)).limit(1);
    res.status(exists ? 403 : 404).json({ error: exists ? "You are not part of this conversation." : "Course conversation not found." });
    return;
  }
  const [latestMessage] = await db.select({
    id: mentorshipMessages.id,
    createdAt: mentorshipMessages.createdAt,
  }).from(mentorshipMessages)
    .where(eq(mentorshipMessages.enrollmentId, access.enrollment.id))
    .orderBy(desc(mentorshipMessages.createdAt), desc(mentorshipMessages.id))
    .limit(1);
  const [previousRead] = await db.select().from(mentorshipThreadReads)
    .where(and(
      eq(mentorshipThreadReads.enrollmentId, access.enrollment.id),
      eq(mentorshipThreadReads.userId, req.learner!.id),
    )).limit(1);
  const readAdvanced = !!latestMessage && !readPositionIncludesMessage(
    previousRead?.lastReadAt ?? null,
    previousRead?.lastReadMessageId ?? null,
    latestMessage.createdAt,
    latestMessage.id,
  );
  if (!previousRead || readAdvanced) {
    await db.insert(mentorshipThreadReads).values({
      enrollmentId: access.enrollment.id,
      userId: req.learner!.id,
      lastReadAt: latestMessage?.createdAt ?? null,
      lastReadMessageId: latestMessage?.id ?? null,
    }).onConflictDoUpdate({
      target: [mentorshipThreadReads.enrollmentId, mentorshipThreadReads.userId],
      set: {
        lastReadAt: latestMessage?.createdAt ?? null,
        lastReadMessageId: latestMessage?.id ?? null,
      },
    });
  }
  const thread = await buildThread(access.enrollment, req.learner!);
  if (readAdvanced) publishMentorshipRead(access.enrollment.id, req.learner!.id);
  const messages = await getMessagesForEnrollment(access.enrollment.id, req.learner!.id);
  res.set("Cache-Control", "private, no-store");
  res.json(ListMentorshipMessagesResponse.parse({ thread, messages }));
});

router.post("/mentorship/threads/:enrollmentId/questions/:questionId/responses", async (req, res): Promise<void> => {
  const params = AnswerMentorshipQuestionParams.safeParse(req.params);
  const parsed = AnswerMentorshipQuestionBody.safeParse(req.body);
  if (!params.success || !parsed.success || !ciphertextThreadKeyId(parsed.data.ciphertext)) {
    res.status(400).json({ error: "Write a response and try again." });
    return;
  }
  const user = req.learner!;
  if (user.role !== "student") {
    res.status(403).json({ error: "Only the enrolled student can answer this question." });
    return;
  }
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  if (!access.guide || !canSendMentorshipMessage(user, access.enrollment)) {
    res.status(403).json({ error: "A guide must be assigned before you can answer." });
    return;
  }
  const [question] = await db.select({ id: mentorshipMessages.id, senderRole: mentorshipMessages.senderRole })
    .from(mentorshipMessages)
    .where(and(
      eq(mentorshipMessages.id, params.data.questionId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id),
      eq(mentorshipMessages.kind, "question"),
      isNull(mentorshipMessages.deletedAt),
    ))
    .limit(1);
  if (!question || question.senderRole !== "guide") {
    res.status(404).json({ error: "This question was not found in the conversation." });
    return;
  }
  // The answer is encrypted, so the learner's app checks it against the options before sending.
  const [saved] = await db.insert(mentorshipMessages).values({
    id: parsed.data.id,
    enrollmentId: access.enrollment.id,
    senderId: user.id,
    senderRole: "student",
    kind: "question_response",
    body: "",
    ciphertext: parsed.data.ciphertext,
    encryptionVersion: CIPHERTEXT_VERSION,
    replyToMessageId: question.id,
  }).onConflictDoNothing().returning();
  if (!saved) {
    res.status(409).json({ error: "Your response could not be saved. Please try again." });
    return;
  }
  const result = AnswerMentorshipQuestionResponse.parse({
    ...saved,
    senderName: user.name,
    question: null,
    reactions: [],
    readByCount: 0,
    attachments: [],
  });
  publishMentorshipMessage(access.enrollment.id, saved.id);
  if (access.guide) {
    publishMentorshipNotification(access.guide.id, access.enrollment.id, saved.id);
    const copy = mentorshipNotificationCopy("question_response", "student", user.name);
    void notifyUser({ recipientId: access.guide.id, actorId: user.id, ...copy, href: `/mentorship/${access.enrollment.id}` });
  }
  res.status(201).set("Cache-Control", "private, no-store").json(result);
});

router.post("/mentorship/threads/:enrollmentId/uploads", async (req, res): Promise<void> => {
  const params = ListMentorshipMessagesParams.safeParse(req.params);
  const parsed = RequestMentorshipUploadBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose a valid conversation and supported file." });
    return;
  }
  const access = await loadEnrollmentAccess(params.data.enrollmentId, req.learner!);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  if (!access.guide || !canSendMentorshipMessage(req.learner!, access.enrollment)) {
    res.status(403).json({ error: "A guide must be assigned before you can send messages." });
    return;
  }
  if (parsed.data.size > MAX_MENTORSHIP_ATTACHMENT_BYTES + ENCRYPTION_OVERHEAD_BYTES) {
    res.status(400).json({ error: `Use a file up to ${MAX_MENTORSHIP_ATTACHMENT_BYTES / (1024 * 1024)} MB.` });
    return;
  }
  try {
    // Files are encrypted in the browser. Their real name and type travel only inside the message.
    const upload = await createMentorshipUpload({
      enrollmentId: params.data.enrollmentId,
      userId: req.learner!.id,
      fileName: "attachment",
      contentType: ENCRYPTED_CONTENT_TYPE,
      size: parsed.data.size,
      encrypted: true,
    });
    res.status(201).json(RequestMentorshipUploadResponse.parse({ ...upload, attachmentId: upload.objectId }));
  } catch (error) {
    req.log.error({ err: error }, "Could not create mentorship attachment upload");
    res.status(503).json({ error: "File uploads are temporarily unavailable. Please try again." });
  }
});

/** Sessions can be booked from a few minutes ago (a meeting starting now) up to a year ahead. */
const MEET_EARLIEST_MS = 5 * 60_000;
const MEET_LATEST_MS = 366 * 24 * 60 * 60_000;

router.post("/mentorship/threads/:enrollmentId/meet-events", async (req, res): Promise<void> => {
  const params = CreateMentorshipMeetEventParams.safeParse(req.params);
  const parsed = CreateMentorshipMeetEventBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose a start time and a length between 15 and 240 minutes." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access || user.role !== "guide" || access.guide?.id !== user.id) {
    res.status(403).json({ error: "Only the assigned guide can schedule a session." });
    return;
  }
  const startsAt = new Date(parsed.data.startsAt);
  const offset = startsAt.getTime() - Date.now();
  if (Number.isNaN(offset) || offset < -MEET_EARLIEST_MS || offset > MEET_LATEST_MS) {
    res.status(400).json({ error: "Choose a start time from now up to a year ahead." });
    return;
  }
  const [student] = await db.select({ email: learners.email, name: learners.name })
    .from(learners).where(eq(learners.id, access.student.id)).limit(1);
  if (!student) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const agenda = (parsed.data.agenda ?? "").trim();
  const courseTitle = findCourse(access.enrollment.courseId)?.title ?? "Internship";
  const origin = (process.env.PUBLIC_APP_ORIGIN ?? "").replace(/\/$/, "");
  try {
    const event = await createMeetEvent(user.id, {
      summary: `${courseTitle} · mentorship with ${student.name}`,
      description: [
        agenda ? `Agenda: ${agenda}` : "",
        `Guide: ${user.name}`,
        origin ? `Conversation: ${origin}/mentorship/${access.enrollment.id}` : "",
        "Scheduled from Adhyayaan.",
      ].filter(Boolean).join("\n\n"),
      startsAt,
      durationMinutes: parsed.data.durationMinutes,
      attendees: [{ email: student.email, displayName: student.name }],
    });
    res.status(201).json(CreateMentorshipMeetEventResponse.parse({
      meetingUrl: event.meetingUrl,
      eventUrl: event.eventUrl,
      startsAt: startsAt.toISOString(),
    }));
  } catch (error) {
    if (error instanceof CalendarNotConnectedError) {
      res.status(409).json({ error: error.message });
      return;
    }
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Google Meet event creation failed");
    res.status(502).json({ error: "Google Calendar could not create the session. Try again, or paste a Meet link instead." });
  }
});

router.post("/mentorship/threads/:enrollmentId/messages", async (req, res): Promise<void> => {
  const params = ListMentorshipMessagesParams.safeParse(req.params);
  const parsed = SendMentorshipMessageBody.safeParse(req.body);
  if (!params.success || !parsed.success || !ciphertextThreadKeyId(parsed.data.ciphertext)) {
    res.status(400).json({ error: "Check the message and try again." });
    return;
  }
  const access = await loadEnrollmentAccess(params.data.enrollmentId, req.learner!);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const user = req.learner!;
  if (!access.guide || !canSendMentorshipMessage(user, access.enrollment)) {
    res.status(403).json({ error: "A guide must be assigned before you can send messages." });
    return;
  }
  const uploadTokens = parsed.data.uploadTokens ?? [];
  let replyToMessageId: string | null = null;
  if (parsed.data.replyToMessageId) {
    if (parsed.data.kind !== "text") {
      res.status(400).json({ error: "Only a regular message can reply to another message." });
      return;
    }
    const [reply] = await db.select({ id: mentorshipMessages.id }).from(mentorshipMessages)
      .where(and(
        eq(mentorshipMessages.id, parsed.data.replyToMessageId),
        eq(mentorshipMessages.enrollmentId, access.enrollment.id),
      )).limit(1);
    if (!reply) {
      res.status(400).json({ error: "Reply to a message in this conversation." });
      return;
    }
    replyToMessageId = reply.id;
  }
  // Content checks (Meet links, question options, lengths) run in the sender's app, because the
  // server only sees ciphertext. The kind stays readable so role rules still apply here.
  if (parsed.data.kind === "meeting" && user.role !== "guide") {
    res.status(403).json({ error: "Only the assigned guide can share a Meet session." });
    return;
  }
  if (parsed.data.kind === "question" && user.role !== "guide") {
    res.status(403).json({ error: "Only the assigned guide can ask a learning question." });
    return;
  }
  if (parsed.data.kind !== "text" && uploadTokens.length) {
    res.status(400).json({ error: "Only a regular message can include files." });
    return;
  }

  const claims: MentorshipUploadClaims[] = [];
  for (const token of uploadTokens) {
    const claim = verifyMentorshipUploadToken(token, {
      enrollmentId: params.data.enrollmentId,
      userId: user.id,
      encrypted: true,
    });
    if (!claim || !await verifyUploadedMentorshipFile(claim)) {
      res.status(400).json({ error: "An attachment is missing, expired or invalid. Upload it again." });
      return;
    }
    claims.push(claim);
  }
  if (claims.length > 0) {
    const reused = await db.select({ id: mentorshipAttachments.id }).from(mentorshipAttachments)
      .where(inArray(mentorshipAttachments.objectPath, claims.map((claim) => claim.objectPath))).limit(1);
    if (reused.length) {
      res.status(409).json({ error: "An uploaded file has already been sent. Upload it again to share it." });
      return;
    }
  }

  let saved: MentorshipMessage;
  let savedAttachments: typeof mentorshipAttachments.$inferSelect[] = [];
  try {
    const result = await db.transaction(async (tx) => {
      const [message] = await tx.insert(mentorshipMessages).values({
        id: parsed.data.id,
        enrollmentId: access.enrollment.id,
        senderId: user.id,
        senderRole: user.role === "guide" ? "guide" : "student",
        kind: parsed.data.kind,
        body: "",
        ciphertext: parsed.data.ciphertext,
        encryptionVersion: CIPHERTEXT_VERSION,
        replyToMessageId,
      }).returning();
      if (!message) throw new Error("Message insert did not return a row.");
      const attachments = claims.length
        ? await tx.insert(mentorshipAttachments).values(claims.map((claim) => ({
          // The id is the stored object's id, which the sender's encrypted message refers to.
          id: claim.objectPath.slice("/objects/mentor-chat/".length),
          messageId: message.id,
          objectPath: claim.objectPath,
          fileName: "attachment",
          contentType: ENCRYPTED_CONTENT_TYPE,
          size: claim.size,
          uploadedBy: user.id,
          encrypted: true,
        }))).returning()
        : [];
      return { message, attachments };
    });
    saved = result.message;
    savedAttachments = result.attachments;
  } catch (error) {
    req.log.error({ err: error }, "Could not save mentorship message");
    res.status(409).json({ error: "The message could not be saved. Check the attachments and try again." });
    return;
  }

  const response = SendMentorshipMessageResponse.parse({
    ...saved,
    senderName: user.name,
    question: null,
    reactions: [],
    readByCount: 0,
    attachments: savedAttachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      size: attachment.size,
      downloadUrl: `/api/mentorship/attachments/${attachment.id}`,
      isImage: false,
      encrypted: true,
    })),
  });
  publishMentorshipMessage(access.enrollment.id, saved.id);
  const recipientId = getMentorshipCounterpartId(user.id, access.student.id, access.guide?.id ?? null);
  if (recipientId) {
    publishMentorshipNotification(recipientId, access.enrollment.id, saved.id);
    const copy = mentorshipNotificationCopy(saved.kind, user.role === "guide" ? "guide" : "student", user.name);
    void notifyUser({ recipientId, actorId: user.id, ...copy, href: `/mentorship/${access.enrollment.id}` });
  }
  res.status(201).set("Cache-Control", "private, no-store").json(response);
});

router.patch("/mentorship/threads/:enrollmentId/messages/:messageId", async (req, res): Promise<void> => {
  const params = EditMentorshipMessageParams.safeParse(req.params);
  const parsed = EditMentorshipMessageBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Write a message of up to 5,000 characters." });
    return;
  }
  if (!ciphertextThreadKeyId(parsed.data.ciphertext)) {
    res.status(400).json({ error: "The edited message is not encrypted correctly. Reload and try again." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const [message] = await db.select().from(mentorshipMessages)
    .where(and(
      eq(mentorshipMessages.id, params.data.messageId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id),
    )).limit(1);
  if (!message || message.kind !== "text" || message.deletedAt) {
    res.status(404).json({ error: "This message cannot be edited." });
    return;
  }
  if (message.senderId !== user.id) {
    res.status(403).json({ error: "You can only edit your own messages." });
    return;
  }
  await db.update(mentorshipMessages).set({
    body: "",
    ciphertext: parsed.data.ciphertext,
    encryptionVersion: CIPHERTEXT_VERSION,
    editedAt: new Date(),
  })
    .where(eq(mentorshipMessages.id, message.id));
  const updated = (await getMessagesForEnrollment(access.enrollment.id, user.id))
    .find((item) => item.id === message.id);
  if (!updated) {
    res.status(404).json({ error: "This message could not be reloaded." });
    return;
  }
  publishMentorshipMessage(access.enrollment.id, message.id);
  res.set("Cache-Control", "private, no-store").json(EditMentorshipMessageResponse.parse(updated));
});

router.delete("/mentorship/threads/:enrollmentId/messages/:messageId", async (req, res): Promise<void> => {
  const params = DeleteMentorshipMessageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Choose a valid message." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const [message] = await db.select().from(mentorshipMessages)
    .where(and(
      eq(mentorshipMessages.id, params.data.messageId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id),
    )).limit(1);
  if (!message || message.kind !== "text" || message.deletedAt) {
    res.status(404).json({ error: "This message cannot be deleted." });
    return;
  }
  if (message.senderId !== user.id) {
    res.status(403).json({ error: "You can only delete your own messages." });
    return;
  }
  await db.update(mentorshipMessages).set({ body: "", ciphertext: null, deletedAt: new Date() })
    .where(eq(mentorshipMessages.id, message.id));
  const updated = (await getMessagesForEnrollment(access.enrollment.id, user.id))
    .find((item) => item.id === message.id);
  if (!updated) {
    res.status(404).json({ error: "This message could not be reloaded." });
    return;
  }
  publishMentorshipMessage(access.enrollment.id, message.id);
  res.set("Cache-Control", "private, no-store").json(DeleteMentorshipMessageResponse.parse(updated));
});

router.put("/mentorship/threads/:enrollmentId/messages/:messageId/reactions", async (req, res): Promise<void> => {
  const params = ToggleMentorshipMessageReactionParams.safeParse(req.params);
  const parsed = ToggleMentorshipMessageReactionBody.safeParse(req.body);
  if (!params.success || !parsed.success || !CHAT_REACTIONS.includes(parsed.data.reaction)) {
    res.status(400).json({ error: "Choose a supported reaction." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const [message] = await db.select({ id: mentorshipMessages.id, deletedAt: mentorshipMessages.deletedAt })
    .from(mentorshipMessages)
    .where(and(
      eq(mentorshipMessages.id, params.data.messageId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id),
    )).limit(1);
  if (!message || message.deletedAt) {
    res.status(404).json({ error: "This message is not available." });
    return;
  }
  const existing = await db.select({ reaction: mentorshipMessageReactions.reaction })
    .from(mentorshipMessageReactions)
    .where(and(
      eq(mentorshipMessageReactions.messageId, message.id),
      eq(mentorshipMessageReactions.userId, user.id),
      eq(mentorshipMessageReactions.reaction, parsed.data.reaction),
    )).limit(1);
  if (existing.length) {
    await db.delete(mentorshipMessageReactions).where(and(
      eq(mentorshipMessageReactions.messageId, message.id),
      eq(mentorshipMessageReactions.userId, user.id),
      eq(mentorshipMessageReactions.reaction, parsed.data.reaction),
    ));
  } else {
    await db.insert(mentorshipMessageReactions).values({
      messageId: message.id,
      userId: user.id,
      reaction: parsed.data.reaction,
    }).onConflictDoNothing();
  }
  const reactionRows = await db.select().from(mentorshipMessageReactions)
    .where(eq(mentorshipMessageReactions.messageId, message.id));
  const reactions = summarizeChatReactions(reactionRows, user.id).get(message.id) ?? [];
  publishMentorshipMessage(access.enrollment.id, message.id);
  res.set("Cache-Control", "private, no-store").json(ToggleMentorshipMessageReactionResponse.parse({
    messageId: message.id,
    reactions,
  }));
});

/* ------------------------------------------------------------------ */
/* End-to-end encryption keys                                          */
/* ------------------------------------------------------------------ */

function chatKeyView(row: typeof userChatKeys.$inferSelect | undefined) {
  return row ? {
    keyId: row.keyId,
    publicKey: row.publicKey,
    encryptedPrivateKey: row.encryptedPrivateKey,
    iv: row.iv,
    salt: row.salt,
    iterations: row.iterations,
    createdAt: row.createdAt,
    replacedEarlierKey: row.replacedEarlierKey,
  } : null;
}

router.get("/mentorship/chat-key", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  const [row] = await db.select().from(userChatKeys).where(eq(userChatKeys.userId, user.id)).limit(1);
  res.set("Cache-Control", "private, no-store").json(GetMyChatKeyResponse.parse({ key: chatKeyView(row) }));
});

router.put("/mentorship/chat-key", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  const parsed = SaveMyChatKeyBody.safeParse(req.body);
  if (!parsed.success || !isValidChatIdentity(parsed.data)) {
    res.status(400).json({ error: "The secure chat key is not in the expected format." });
    return;
  }
  const input = parsed.data;
  const { row, changed } = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(userChatKeys).where(eq(userChatKeys.userId, user.id)).for("update").limit(1);
    if (existing?.keyId === input.keyId) return { row: existing, changed: false };
    const [saved] = await tx.insert(userChatKeys).values({
      userId: user.id,
      keyId: input.keyId,
      publicKey: input.publicKey,
      encryptedPrivateKey: input.encryptedPrivateKey,
      iv: input.iv,
      salt: input.salt,
      iterations: input.iterations,
      replacedEarlierKey: !!existing,
    }).onConflictDoUpdate({
      target: userChatKeys.userId,
      set: {
        keyId: input.keyId,
        publicKey: input.publicKey,
        encryptedPrivateKey: input.encryptedPrivateKey,
        iv: input.iv,
        salt: input.salt,
        iterations: input.iterations,
        replacedEarlierKey: true,
        createdAt: new Date(),
      },
    }).returning();
    // Keys wrapped for the old chat key can no longer be opened; the other participant re-shares.
    if (existing) await tx.delete(mentorshipThreadKeys).where(eq(mentorshipThreadKeys.userId, user.id));
    return { row: saved, changed: true };
  });
  // Tell open conversations, so the other participant's app shares the conversation key now.
  if (changed) {
    const rooms = await db.select({ id: enrollments.id }).from(enrollments)
      .where(user.role === "guide" ? eq(enrollments.guideId, user.id) : eq(enrollments.userId, user.id));
    for (const room of rooms) publishMentorshipKeys(room.id);
  }
  res.set("Cache-Control", "private, no-store").json(SaveMyChatKeyResponse.parse({ key: chatKeyView(row) }));
});

type Executor = Pick<typeof db, "select">;

async function threadKeyState(executor: Executor, access: NonNullable<Awaited<ReturnType<typeof loadEnrollmentAccess>>>, viewerId: string) {
  const people = [
    { ...access.student, role: "student" as const },
    ...(access.guide ? [{ ...access.guide, role: "guide" as const }] : []),
  ];
  const [keys, wraps] = await Promise.all([
    executor.select().from(userChatKeys).where(inArray(userChatKeys.userId, people.map((person) => person.id))),
    executor.select().from(mentorshipThreadKeys).where(eq(mentorshipThreadKeys.enrollmentId, access.enrollment.id)),
  ]);
  const keyByUser = new Map(keys.map((key) => [key.userId, key]));
  const participants = people.map((person) => ({ userId: person.id, keyId: keyByUser.get(person.id)?.keyId ?? null }));
  const usable = validWraps(participants, wraps);
  const usableByUser = new Map(usable.map((wrap) => [wrap.userId, wraps.find((row) => row.userId === wrap.userId)!]));
  const mine = usableByUser.get(viewerId);
  return {
    participants,
    wraps,
    view: {
      threadKeyId: usable[0]?.threadKeyId ?? null,
      participants: people.map((person) => {
        const key = keyByUser.get(person.id);
        return {
          userId: person.id,
          name: person.name,
          role: person.role,
          keyId: key?.keyId ?? null,
          publicKey: key?.publicKey ?? null,
          keyCreatedAt: key?.createdAt ?? null,
          keyReplacedEarlierKey: key?.replacedEarlierKey ?? false,
          hasThreadKey: usableByUser.has(person.id),
        };
      }),
      myWrap: mine ? {
        threadKeyId: mine.threadKeyId,
        recipientKeyId: mine.recipientKeyId,
        ephemeralPublicKey: mine.ephemeralPublicKey,
        iv: mine.iv,
        wrappedKey: mine.wrappedKey,
      } : null,
    },
  };
}

router.get("/mentorship/threads/:enrollmentId/keys", async (req, res): Promise<void> => {
  const params = GetMentorshipThreadKeysParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Choose a valid course conversation." });
    return;
  }
  const access = await loadEnrollmentAccess(params.data.enrollmentId, req.learner!);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const state = await threadKeyState(db, access, req.learner!.id);
  res.set("Cache-Control", "private, no-store").json(GetMentorshipThreadKeysResponse.parse(state.view));
});

router.put("/mentorship/threads/:enrollmentId/keys", async (req, res): Promise<void> => {
  const params = ShareMentorshipThreadKeysParams.safeParse(req.params);
  const parsed = ShareMentorshipThreadKeysBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "The shared key is not in the expected format." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const outcome = await db.transaction(async (tx) => {
    // One sharer at a time per conversation, so two participants cannot start two different keys.
    await tx.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.id, access.enrollment.id)).for("update");
    const state = await threadKeyState(tx, access, user.id);
    const decision = decideWraps(user.id, state.participants, state.wraps, parsed.data.wraps);
    if (!decision.ok) return decision;
    const participantIds = state.participants.map((participant) => participant.userId);
    // A guide who was replaced keeps no key for this conversation.
    await tx.delete(mentorshipThreadKeys).where(and(
      eq(mentorshipThreadKeys.enrollmentId, access.enrollment.id),
      sql`${mentorshipThreadKeys.userId} not in (${sql.join(participantIds.map((id) => sql`${id}`), sql`, `)})`,
    ));
    for (const wrap of decision.accept) {
      const values = {
        threadKeyId: wrap.threadKeyId.toLowerCase(),
        recipientKeyId: wrap.recipientKeyId,
        ephemeralPublicKey: wrap.ephemeralPublicKey,
        iv: wrap.iv,
        wrappedKey: wrap.wrappedKey,
        wrappedBy: user.id,
        createdAt: new Date(),
      };
      await tx.insert(mentorshipThreadKeys).values({ enrollmentId: access.enrollment.id, userId: wrap.userId, ...values })
        .onConflictDoUpdate({ target: [mentorshipThreadKeys.enrollmentId, mentorshipThreadKeys.userId], set: values });
    }
    return { ok: true as const, changed: decision.accept.length > 0 };
  });
  if (!outcome.ok) {
    res.status(outcome.status).json({ error: outcome.error });
    return;
  }
  if (outcome.changed) publishMentorshipKeys(access.enrollment.id);
  const state = await threadKeyState(db, access, user.id);
  res.set("Cache-Control", "private, no-store").json(ShareMentorshipThreadKeysResponse.parse(state.view));
});

/** Messages saved before secure chat: a participant's app encrypts them, then the readable copy is deleted. */
router.post("/mentorship/threads/:enrollmentId/messages/:messageId/encrypt", async (req, res): Promise<void> => {
  const params = EncryptLegacyMentorshipMessageParams.safeParse(req.params);
  const parsed = EncryptLegacyMentorshipMessageBody.safeParse(req.body);
  if (!params.success || !parsed.success || !ciphertextThreadKeyId(parsed.data.ciphertext)) {
    res.status(400).json({ error: "The encrypted message is not in the expected format." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx.update(mentorshipMessages).set({
      body: "",
      meetingUrl: null,
      meetingStartsAt: null,
      meetingAgenda: "",
      ciphertext: parsed.data.ciphertext,
      encryptionVersion: CIPHERTEXT_VERSION,
    }).where(and(
      eq(mentorshipMessages.id, params.data.messageId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id),
      isNull(mentorshipMessages.encryptionVersion),
      isNull(mentorshipMessages.deletedAt),
    )).returning({ id: mentorshipMessages.id });
    if (row) await tx.update(mentorshipQuestions).set({ options: [] }).where(eq(mentorshipQuestions.messageId, row.id));
    return row;
  });
  if (!updated) {
    res.status(404).json({ error: "This message is already encrypted or was deleted." });
    return;
  }
  const message = (await getMessagesForEnrollment(access.enrollment.id, user.id)).find((item) => item.id === updated.id);
  if (!message) {
    res.status(404).json({ error: "This message could not be reloaded." });
    return;
  }
  publishMentorshipMessage(access.enrollment.id, updated.id);
  res.set("Cache-Control", "private, no-store").json(EncryptLegacyMentorshipMessageResponse.parse(message));
});

router.get("/mentorship/attachments/:attachmentId", async (req, res): Promise<void> => {
  const params = DownloadMentorshipAttachmentParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "Attachment not found." });
    return;
  }
  const [row] = await db.select({
    attachment: mentorshipAttachments,
    enrollmentId: mentorshipMessages.enrollmentId,
  }).from(mentorshipAttachments)
    .innerJoin(mentorshipMessages, eq(mentorshipMessages.id, mentorshipAttachments.messageId))
    .where(and(
      eq(mentorshipAttachments.id, params.data.attachmentId),
      isNull(mentorshipMessages.deletedAt),
    )).limit(1);
  if (!row) {
    res.status(404).json({ error: "Attachment not found." });
    return;
  }
  const access = await loadEnrollmentAccess(row.enrollmentId, req.learner!);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const file = await mentorshipObjectFile(row.attachment.objectPath);
  if (!file) {
    res.status(404).json({ error: "Attachment file is no longer available." });
    return;
  }
  const fileName = sanitizeMentorshipFileName(row.attachment.fileName);
  const disposition = row.attachment.contentType.startsWith("image/") || row.attachment.contentType.startsWith("audio/")
    ? "inline"
    : "attachment";
  res.set({
    "Content-Type": row.attachment.contentType,
    "Content-Length": String(row.attachment.size),
    "Content-Disposition": `${disposition}; filename="attachment"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  pipeline(file.createReadStream(), res, (error) => {
    if (error) req.log.warn({ err: error }, "Could not stream mentorship attachment");
  });
});

export default router;
