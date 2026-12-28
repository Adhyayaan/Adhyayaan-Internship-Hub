import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream";
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import {
  db,
  mentorshipAttachments,
  mentorshipMessages,
  mentorshipMessageReactions,
  mentorshipNotificationPreferences,
  userNotificationPreferences,
  mentorshipQuestions,
  mentorshipThreadKeys,
  mentorshipKeyBackups,
  mentorshipChatDevices,
  mentorshipThreadReads,
  userChatKeys,
  type Learner,
  type MentorshipMessage,
} from "@workspace/db";
import { emitEvent } from "../lib/events";
import { identityV1 } from "@workspace/contracts";
import { lockMentorshipRoom, mentorshipRoom, mentorshipRoomsOf, RoomChangingError, type MentorshipRoom } from "../lib/communication/rooms";
import { isUnavailable, rpc } from "../lib/rpc/client";
import { activeParticipants, peopleByIds } from "../lib/communication/people";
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
  GetMentorshipThreadKeysParams,
  GetMentorshipThreadKeysResponse,
  GetMyChatKeyResponse,
  GetMyChatSecretResponse,
  SaveMyChatKeyBody,
  SaveMyChatKeyResponse,
  BackUpMentorshipThreadKeyBody,
  BackUpMentorshipThreadKeyParams,
  MarkMentorshipThreadReadBody,
  MarkMentorshipThreadReadParams,
  MarkMentorshipThreadReadResponse,
  ListMentorshipMessagesParams,
  ListMentorshipMessagesQueryParams,
  ListMentorshipMessagesResponse,
  ListMentorshipThreadsResponse,
  RegisterMentorshipDeviceBody,
  RegisterMentorshipDeviceParams,
  ReencryptMentorshipMessageBody,
  ReencryptMentorshipMessageParams,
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
import { chatUploadOrigin, localChatUpload } from "../lib/chat-upload-route";
import { findCourse } from "../lib/catalog";
import { CalendarNotConnectedError, createMeetEvent } from "../lib/google-calendar";
import { logger } from "../lib/logger";
import { getBrowserNotificationPreference, notifyUser } from "../lib/communication/notifications";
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
  sanitizeMentorshipFileName,
} from "../lib/mentorship-rules";
import {
  accountChatSecret,
  CIPHERTEXT_VERSION,
  ciphertextThreadKeyId,
  ENCRYPTED_CONTENT_TYPE,
  encryptedPreview,
  isValidRecoveryBackup,
  isBase64Url,
  mentorshipNotificationCopy,
  verifiedThreadKeyId,
} from "../lib/mentorship-keys";
import {
  chatDeviceRosterId, DEVICE_CHAT_VERSION, isChatDevicePublicKey, MAX_CHAT_DEVICES_PER_ACCOUNT,
  parseDeviceMessage, verifyDeviceMessage,
} from "../lib/mentorship-devices";
import {
  createMentorshipUpload,
  mentorshipObjectFile,
  verifyMentorshipUploadToken,
  verifyUploadedMentorshipFile,
  type MentorshipUploadClaims,
} from "../lib/mentorship-storage";

const router: IRouter = Router();

router.put("/mentorship/devices/:deviceId", requireLearner, async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or guide access is required." });
    return;
  }
  const params = RegisterMentorshipDeviceParams.safeParse(req.params);
  const parsed = RegisterMentorshipDeviceBody.safeParse(req.body);
  if (!params.success || !parsed.success || !isChatDevicePublicKey(parsed.data.publicKey)
    || !isChatDevicePublicKey(parsed.data.signingPublicKey)) {
    res.status(400).json({ error: "The device public keys are not in the expected format." });
    return;
  }
  if (parsed.data.userId !== user.id) {
    res.status(403).json({ error: "This device registration belongs to a different account." });
    return;
  }
  const { deviceId } = params.data;
  const keys = { publicKey: parsed.data.publicKey, signingPublicKey: parsed.data.signingPublicKey };
  const outcome = await db.transaction(async (tx) => {
    await lockChatAccount(tx, user.id);
    const [existing] = await tx.select().from(mentorshipChatDevices).where(eq(mentorshipChatDevices.id, deviceId)).limit(1);
    if (existing) return existing.userId === user.id && existing.publicKey === keys.publicKey
      && existing.signingPublicKey === keys.signingPublicKey ? "existing" : "conflict";
    const [devices] = await tx.select({ total: count() }).from(mentorshipChatDevices).where(eq(mentorshipChatDevices.userId, user.id));
    if ((devices?.total ?? 0) >= MAX_CHAT_DEVICES_PER_ACCOUNT) return "limit";
    const [device] = await tx.insert(mentorshipChatDevices).values({ id: deviceId, userId: user.id, ...keys })
      .onConflictDoNothing().returning({ id: mentorshipChatDevices.id });
    return device ? "added" : "conflict";
  });
  if (outcome === "conflict" || outcome === "limit") {
    res.status(409).json({ error: outcome === "limit" ? "This account has reached its chat device limit." : "The chat device ID is already in use." });
    return;
  }
  if (outcome === "added") await publishChatDeviceChange(user);
  res.sendStatus(204);
});

router.use("/mentorship", requireLearner, checkAssessment);

// A course conversation: Learning's live enrolment with Communication's room state (lib/communication/rooms).
type EnrollmentRow = MentorshipRoom;

/** One writer at a time for an account's chat keys and devices (the account row is Identity's). */
async function lockChatAccount(tx: { execute: typeof db.execute }, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`chat-account:${userId}`}))`);
}
type PersonSummary = { id: string; name: string; role: string };

function roleCanUseMentorship(user: Learner): boolean {
  return user.role === "student" || user.role === "guide";
}

async function loadEnrollmentAccess(
  enrollmentId: string,
  user: Learner,
): Promise<{ enrollment: EnrollmentRow; student: PersonSummary; guide: PersonSummary | null } | null> {
  const enrollment = await mentorshipRoom(enrollmentId);
  if (!enrollment || !canAccessMentorshipThread(user, enrollment)) return null;
  const people = await peopleByIds([enrollment.userId, ...(enrollment.guideId ? [enrollment.guideId] : [])]);
  const student = people.get(enrollment.userId);
  if (!student) return null;
  const guide = enrollment.guideId ? people.get(enrollment.guideId) : undefined;
  return {
    enrollment,
    student,
    guide: guide?.role === "guide" ? guide : null,
  };
}

function currentAssignmentHistory(enrollment: EnrollmentRow) {
  return enrollment.mentorshipGuideAssignedAt
    ? gte(mentorshipMessages.createdAt, enrollment.mentorshipGuideAssignedAt)
    : undefined;
}

function visibleHistory(enrollment: EnrollmentRow, user: Learner) {
  return user.role === "guide" ? currentAssignmentHistory(enrollment) : undefined;
}

const lastMessageFields = {
  id: mentorshipMessages.id,
  senderId: mentorshipMessages.senderId,
  kind: mentorshipMessages.kind,
  deletedAt: mentorshipMessages.deletedAt,
  createdAt: mentorshipMessages.createdAt,
  ciphertext: mentorshipMessages.ciphertext,
  archivedText: sql<string | null>`case when ${mentorshipMessages.ciphertext} is null and ${mentorshipMessages.deletedAt} is null
    then left(coalesce(nullif(${mentorshipMessages.body}, ''), nullif(${mentorshipMessages.meetingAgenda}, ''), (
      select case when ${mentorshipAttachments.contentType} like 'audio/%' then 'Voice note'
        else 'Shared ' || ${mentorshipAttachments.fileName} end
      from ${mentorshipAttachments}
      where ${mentorshipAttachments.messageId} = ${mentorshipMessages.id}
      order by ${mentorshipAttachments.createdAt}, ${mentorshipAttachments.id} limit 1
    )), 160) end`,
};

type LastMessageRow = Pick<MentorshipMessage, "id" | "senderId" | "kind" | "deletedAt" | "createdAt" | "ciphertext">
  & { archivedText: string | null };

function threadView(
  enrollment: EnrollmentRow,
  student: PersonSummary,
  guide: PersonSummary | null,
  user: Learner,
  latest?: LastMessageRow,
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
    guideAssignedAt: enrollment.mentorshipGuideAssignedAt,
    canSend: canSendMentorshipMessage(user, enrollment) && !!guide,
    lastMessagePreview,
    lastMessageAt: latest?.createdAt ?? null,
    lastMessage: latest ? {
      id: latest.id,
      senderId: latest.senderId,
      kind: latest.kind,
      ciphertext: latest.deletedAt ? null : latest.ciphertext,
      archivedText: latest.archivedText,
    } : null,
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
  const history = and(eq(mentorshipMessages.enrollmentId, enrollment.id), visibleHistory(access.enrollment, user));
  const [latest] = await db.select(lastMessageFields).from(mentorshipMessages).where(history)
    .orderBy(desc(mentorshipMessages.createdAt), desc(mentorshipMessages.id)).limit(1);
  const [summary] = await db.select({
    total: count(),
    unread: sql<number>`count(*) filter (where ${mentorshipMessages.senderId} <> ${user.id} and
      (${mentorshipThreadReads.lastReadAt} is null or
      (${mentorshipMessages.createdAt}, ${mentorshipMessages.id}) >
      (${mentorshipThreadReads.lastReadAt}, ${mentorshipThreadReads.lastReadMessageId})))`.mapWith(Number),
  }).from(mentorshipMessages)
    .leftJoin(mentorshipThreadReads, and(eq(mentorshipThreadReads.enrollmentId, enrollment.id), eq(mentorshipThreadReads.userId, user.id)))
    .where(history);
  return threadView(access.enrollment, access.student, access.guide, user, latest, summary?.total ?? 0, summary?.unread ?? 0);
}

router.get("/mentorship/threads", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  const rows = await mentorshipRoomsOf(user);
  if (rows.length === 0) {
    res.set("Cache-Control", "private, no-store");
    res.json(ListMentorshipThreadsResponse.parse([]));
    return;
  }

  const enrollmentIds = rows.map((row) => row.id);
  const listHistory = user.role === "guide"
    ? or(...rows.map((enrollment) => and(eq(mentorshipMessages.enrollmentId, enrollment.id), visibleHistory(enrollment, user))))
    : inArray(mentorshipMessages.enrollmentId, enrollmentIds);
  const personIds = [...new Set(rows.flatMap((row) => [row.userId, ...(row.guideId ? [row.guideId] : [])]))];
  const peopleById = await peopleByIds(personIds);
  const latestRows = await db.selectDistinctOn([mentorshipMessages.enrollmentId], {
    enrollmentId: mentorshipMessages.enrollmentId,
    ...lastMessageFields,
  }).from(mentorshipMessages)
    .where(listHistory)
    .orderBy(mentorshipMessages.enrollmentId, desc(mentorshipMessages.createdAt), desc(mentorshipMessages.id));
  const latestByEnrollment = new Map(latestRows.map((row) => [row.enrollmentId, row]));
  const countRows = await db.select({ enrollmentId: mentorshipMessages.enrollmentId, total: count() })
    .from(mentorshipMessages).where(listHistory)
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
      listHistory,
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
  result.sort((left, right) =>
    (right.lastMessageAt?.getTime() ?? 0) - (left.lastMessageAt?.getTime() ?? 0)
    || (right.lastMessage?.id ?? "").localeCompare(left.lastMessage?.id ?? ""));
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

const MESSAGE_PAGE = 50;

/**
 * One page of the conversation, oldest first: the newest MESSAGE_PAGE messages, or the ones just before `before`.
 * Ordered by (createdAt, id), so messages sent in the same instant are never skipped or repeated across pages.
 * A `before` that is not a visible message of this conversation gives an empty page.
 */
async function getMessagesForEnrollment(enrollment: EnrollmentRow, viewer: Learner, before?: string) {
  const enrollmentId = enrollment.id;
  const viewerId = viewer.id;
  const visible = and(eq(mentorshipMessages.enrollmentId, enrollmentId), visibleHistory(enrollment, viewer));
  let olderThan: SQL | undefined;
  if (before) {
    const [cursor] = await db.select({ id: mentorshipMessages.id, createdAt: mentorshipMessages.createdAt })
      .from(mentorshipMessages).where(and(visible, eq(mentorshipMessages.id, before))).limit(1);
    if (!cursor) return { messages: [], hasEarlier: false };
    olderThan = or(lt(mentorshipMessages.createdAt, cursor.createdAt), and(eq(mentorshipMessages.createdAt, cursor.createdAt), lt(mentorshipMessages.id, cursor.id)));
  }
  const newestFirst = await db.select({ message: mentorshipMessages }).from(mentorshipMessages)
    .where(and(visible, olderThan))
    .orderBy(desc(mentorshipMessages.createdAt), desc(mentorshipMessages.id))
    .limit(MESSAGE_PAGE + 1);
  const hasEarlier = newestFirst.length > MESSAGE_PAGE;
  const messageRows = newestFirst.slice(0, MESSAGE_PAGE).reverse();
  return { messages: await messageViews(enrollment, viewer, messageRows), hasEarlier };
}

/** One visible message of the conversation, shaped like a page entry (after an edit or a delete). */
async function messageById(enrollment: EnrollmentRow, viewer: Learner, messageId: string) {
  const rows = await db.select({ message: mentorshipMessages }).from(mentorshipMessages)
    .where(and(eq(mentorshipMessages.enrollmentId, enrollment.id), visibleHistory(enrollment, viewer), eq(mentorshipMessages.id, messageId))).limit(1);
  return (await messageViews(enrollment, viewer, rows))[0];
}

async function messageViews(enrollment: EnrollmentRow, viewer: Learner, messageRows: { message: typeof mentorshipMessages.$inferSelect }[]) {
  const enrollmentId = enrollment.id;
  const viewerId = viewer.id;
  // Messages of accounts that no longer exist are left out, as before.
  const senders = await peopleByIds(messageRows.map((row) => row.message.senderId));
  const rows = messageRows.flatMap((row) => {
    const sender = senders.get(row.message.senderId);
    return sender ? [{ ...row, senderName: sender.name }] : [];
  });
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
  const counterpartId = viewer.role === "guide" ? enrollment.userId : enrollment.guideId;
  const counterpartRead = readRows.find((read) => read.userId === counterpartId);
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
    const exists = await mentorshipRoom(params.data.enrollmentId);
    res.status(exists ? 403 : 404).json({ error: exists ? "You are not part of this conversation." : "Course conversation not found." });
    return;
  }
  const thread = await buildThread(access.enrollment, req.learner!);
  if (!thread) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const query = ListMentorshipMessagesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Choose a valid message to load from." });
    return;
  }
  const page = await getMessagesForEnrollment(access.enrollment, req.learner!, query.data.before);
  res.set("Cache-Control", "private, no-store");
  res.json(ListMentorshipMessagesResponse.parse({ thread, ...page }));
});

router.post("/mentorship/threads/:enrollmentId/read", async (req, res): Promise<void> => {
  const params = MarkMentorshipThreadReadParams.safeParse(req.params);
  const body = MarkMentorshipThreadReadBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Choose a valid conversation and message." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const [message] = await db.select({ id: mentorshipMessages.id, createdAt: mentorshipMessages.createdAt })
    .from(mentorshipMessages).where(and(eq(mentorshipMessages.id, body.data.messageId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id), visibleHistory(access.enrollment, user))).limit(1);
  if (!message) {
    res.status(404).json({ error: "Message not found." });
    return;
  }
  const [advanced] = await db.insert(mentorshipThreadReads).values({
    enrollmentId: access.enrollment.id, userId: user.id, lastReadAt: sql`(select ${mentorshipMessages.createdAt} from ${mentorshipMessages} where ${mentorshipMessages.id} = ${message.id})`,
    lastReadMessageId: message.id,
  }).onConflictDoUpdate({
    target: [mentorshipThreadReads.enrollmentId, mentorshipThreadReads.userId],
    set: { lastReadAt: sql`excluded.last_read_at`, lastReadMessageId: message.id },
    setWhere: sql`${mentorshipThreadReads.lastReadAt} is null or
      (${mentorshipThreadReads.lastReadAt}, ${mentorshipThreadReads.lastReadMessageId}) <
      (excluded.last_read_at, excluded.last_read_message_id)`,
  }).returning({ userId: mentorshipThreadReads.userId });
  const thread = await buildThread(access.enrollment, user);
  if (!thread) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  if (advanced) publishMentorshipRead(access.enrollment.id, user.id);
  res.json(MarkMentorshipThreadReadResponse.parse(thread));
});

router.post("/mentorship/threads/:enrollmentId/questions/:questionId/responses", async (req, res): Promise<void> => {
  const params = AnswerMentorshipQuestionParams.safeParse(req.params);
  const parsed = AnswerMentorshipQuestionBody.safeParse(req.body);
  const encryption = parsed.success ? messageEncryption(parsed.data.ciphertext) : null;
  if (!params.success || !parsed.success || !encryption) {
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
      currentAssignmentHistory(access.enrollment),
      eq(mentorshipMessages.kind, "question"),
      isNull(mentorshipMessages.deletedAt),
    ))
    .limit(1);
  if (!question || question.senderRole !== "guide") {
    res.status(404).json({ error: "This question was not found in the conversation." });
    return;
  }
  // The browser checks the answer against the displayed options before encrypting it.
  const saved = await db.transaction(async (tx) => {
    if (!await lockMessageContext(tx, access.enrollment, user, encryption, parsed.data.id, "question_response")) return null;
    const [response] = await tx.insert(mentorshipMessages).values({
      id: parsed.data.id,
      enrollmentId: access.enrollment.id,
      senderId: user.id,
      senderRole: "student",
      kind: "question_response",
      body: "",
      ciphertext: parsed.data.ciphertext,
      encryptionVersion: encryption.version,
      replyToMessageId: question.id,
    }).onConflictDoNothing().returning();
    return response;
  });
  if (!saved) {
    res.status(409).json({ error: "Your response could not be saved. Reload the conversation and try again." });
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

router.put("/mentorship/threads/:conversationId/upload-content", ...localChatUpload(true, async (id, user) => {
  const access = await loadEnrollmentAccess(id, user);
  return !!access?.guide && canSendMentorshipMessage(user, access.enrollment);
}));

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
  try {
    // Files are encrypted in the browser. Their real name and type travel only inside the message.
    const upload = await createMentorshipUpload({
      enrollmentId: params.data.enrollmentId,
      userId: req.learner!.id,
      fileName: "attachment",
      contentType: ENCRYPTED_CONTENT_TYPE,
      size: parsed.data.size,
      encrypted: true,
    }, chatUploadOrigin(req));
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
  // The invitation goes to the address Identity has now.
  const { learners: [student] } = await rpc("communication", "identity", identityV1.IdentityService).batchGetLearners({ learnerIds: [access.student.id] });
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
  const encryption = parsed.success ? messageEncryption(parsed.data.ciphertext) : null;
  if (!params.success || !parsed.success || !encryption) {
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
        currentAssignmentHistory(access.enrollment),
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
      if (!await lockMessageContext(tx, access.enrollment, user, encryption, parsed.data.id, parsed.data.kind)) return null;
      const [message] = await tx.insert(mentorshipMessages).values({
        id: parsed.data.id,
        enrollmentId: access.enrollment.id,
        senderId: user.id,
        senderRole: user.role === "guide" ? "guide" : "student",
        kind: parsed.data.kind,
        body: "",
        ciphertext: parsed.data.ciphertext,
        encryptionVersion: encryption.version,
        replyToMessageId,
      }).returning();
      if (!message) throw new Error("Message insert did not return a row.");
      // Metadata only: the message itself is end-to-end encrypted and never leaves this service.
      await emitEvent(tx, { type: "message.sent", learnerId: user.id, key: message.id, payload: { channel: "mentorship", kind: message.kind, enrollmentId: access.enrollment.id, attachmentCount: claims.length } });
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
    if (!result) {
      res.status(409).json({ error: "The conversation key changed. Reload and try again." });
      return;
    }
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
  const encryption = messageEncryption(parsed.data.ciphertext);
  if (!encryption) {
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
      currentAssignmentHistory(access.enrollment),
    )).limit(1);
  if (!message || message.kind !== "text" || message.deletedAt) {
    res.status(404).json({ error: "This message cannot be edited." });
    return;
  }
  if (message.senderId !== user.id) {
    res.status(403).json({ error: "You can only edit your own messages." });
    return;
  }
  const edited = await db.transaction(async (tx) => {
    if (message.encryptionVersion !== encryption.version
      || (encryption.version === CIPHERTEXT_VERSION && ciphertextThreadKeyId(message.ciphertext) !== encryption.threadKeyId)
      || !await lockMessageContext(tx, access.enrollment, user, encryption, message.id, message.kind)) return false;
    const [saved] = await tx.update(mentorshipMessages).set({
      body: "",
      ciphertext: parsed.data.ciphertext,
      editedAt: new Date(),
    }).where(and(eq(mentorshipMessages.id, message.id), isNull(mentorshipMessages.deletedAt)))
      .returning({ id: mentorshipMessages.id });
    return !!saved;
  });
  if (!edited) {
    res.status(409).json({ error: "Archived messages are read-only. Reload if the conversation key changed." });
    return;
  }
  const updated = await messageById(access.enrollment, user, message.id);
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
      visibleHistory(access.enrollment, user),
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
  const updated = await messageById(access.enrollment, user, message.id);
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
      visibleHistory(access.enrollment, user),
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
    recoveryCodeProtected: row.recoveryCodeProtected,
    createdAt: row.createdAt,
    replacedEarlierKey: row.replacedEarlierKey,
  } : null;
}

router.get("/mentorship/chat-secret", async (req, res): Promise<void> => {
  const user = req.learner!;
  if (!roleCanUseMentorship(user)) {
    res.status(403).json({ error: "Student or assigned guide access is required." });
    return;
  }
  const secret = accountChatSecret(user.id);
  if (!secret) {
    req.log.error("CHAT_KEY_SECRET is missing or shorter than 32 characters");
    res.status(503).json({ error: "Secure chat is not available right now. Please try again later." });
    return;
  }
  res.set("Cache-Control", "private, no-store").json(GetMyChatSecretResponse.parse({ secret }));
});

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
  if (!parsed.success || !isValidRecoveryBackup(parsed.data)) {
    res.status(400).json({ error: "The secure chat key is not in the expected format." });
    return;
  }
  const { previousKeyId, ...input } = parsed.data;
  const row = await db.transaction(async (tx) => {
    await lockChatAccount(tx, user.id);
    const [existing] = await tx.select().from(userChatKeys).where(eq(userChatKeys.userId, user.id)).limit(1);
    if (existing?.keyId === input.keyId && existing.recoveryCodeProtected) return existing;
    if ((existing?.keyId ?? null) !== previousKeyId || existing?.keyId === input.keyId) return null;
    const values = {
      ...input, iterations: 0, recoveryCodeProtected: true,
      replacedEarlierKey: !!existing, createdAt: new Date(),
    };
    const [saved] = await tx.insert(userChatKeys).values({ userId: user.id, ...values })
      .onConflictDoUpdate({ target: userChatKeys.userId, set: values }).returning();
    return saved;
  });
  if (!row) {
    res.status(409).json({ error: "Your chat key changed in another session. Reload and try again." });
    return;
  }
  await publishChatDeviceChange(user);
  res.set("Cache-Control", "private, no-store").json(SaveMyChatKeyResponse.parse({ key: chatKeyView(row) }));
});

type Executor = Pick<typeof db, "select">;
type WriteTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function publishChatDeviceChange(user: Learner) {
  const rooms = await mentorshipRoomsOf(user);
  for (const room of rooms) publishMentorshipKeys(room.id);
}

async function threadDevices(executor: Executor, enrollment: EnrollmentRow) {
  const devices = await executor.select({
    id: mentorshipChatDevices.id,
    userId: mentorshipChatDevices.userId,
    publicKey: mentorshipChatDevices.publicKey,
    signingPublicKey: mentorshipChatDevices.signingPublicKey,
  }).from(mentorshipChatDevices)
    .where(inArray(mentorshipChatDevices.userId, [...await activeParticipants(enrollment), ""]))
    .orderBy(mentorshipChatDevices.id);
  const ready = devices.some((device) => device.userId === enrollment.userId)
    && devices.some((device) => device.userId === enrollment.guideId);
  return {
    devices,
    deviceRosterId: ready ? chatDeviceRosterId(enrollment.id, enrollment.mentorshipKeyEpoch, devices) : null,
  };
}

function messageEncryption(ciphertext: string) {
  const envelope = parseDeviceMessage(ciphertext);
  if (envelope) return { version: DEVICE_CHAT_VERSION, envelope } as const;
  const threadKeyId = ciphertextThreadKeyId(ciphertext);
  return threadKeyId ? { version: CIPHERTEXT_VERSION, threadKeyId } as const : null;
}

async function lockMessageContext(tx: WriteTransaction, expected: EnrollmentRow, user: Learner,
  encryption: NonNullable<ReturnType<typeof messageEncryption>>, messageId: string, kind: string,
) {
  if (encryption.version === CIPHERTEXT_VERSION) {
    const current = await lockVerifiedThread(tx, expected.id, user, encryption.threadKeyId);
    return current?.enrollment.mentorshipKeyEpoch === expected.mentorshipKeyEpoch;
  }
  const enrollment = await lockMentorshipRoom(tx, expected.id);
  if (!enrollment || !canAccessMentorshipThread(user, enrollment)
    || enrollment.mentorshipKeyEpoch !== expected.mentorshipKeyEpoch) return false;
  const { devices, deviceRosterId } = await threadDevices(tx, enrollment);
  return deviceRosterId === encryption.envelope.rosterId && verifyDeviceMessage(
    encryption.envelope, { enrollmentId: enrollment.id, messageId, senderId: user.id, kind }, devices,
  );
}

async function verifiedParticipants(executor: Executor, enrollment: EnrollmentRow, lock = false) {
  if (!enrollment.guideId) return { keys: [], threadKeyId: null };
  const query = executor.select({
    userId: userChatKeys.userId, keyId: userChatKeys.keyId, publicKey: userChatKeys.publicKey,
    createdAt: userChatKeys.createdAt, replacedEarlierKey: userChatKeys.replacedEarlierKey,
  }).from(userChatKeys)
    .where(and(eq(userChatKeys.recoveryCodeProtected, true), inArray(userChatKeys.userId, [...await activeParticipants(enrollment), ""])))
    .orderBy(userChatKeys.userId);
  const keys = await (lock ? query.for("share", { of: userChatKeys }) : query);
  return {
    keys,
    threadKeyId: verifiedThreadKeyId(enrollment.id, enrollment.mentorshipKeyEpoch,
      keys.find((key) => key.userId === enrollment.userId)?.keyId ?? null,
      keys.find((key) => key.userId === enrollment.guideId)?.keyId ?? null),
  };
}

async function lockVerifiedThread(tx: WriteTransaction, enrollmentId: string, user: Learner, threadKeyId: string | null) {
  const enrollment = await lockMentorshipRoom(tx, enrollmentId);
  if (!enrollment || !threadKeyId || !canAccessMentorshipThread(user, enrollment) || !canSendMentorshipMessage(user, enrollment)) return null;
  const verified = await verifiedParticipants(tx, enrollment, true);
  return verified.threadKeyId === threadKeyId ? { enrollment, keys: verified.keys } : null;
}

router.get("/mentorship/threads/:enrollmentId/keys", async (req, res): Promise<void> => {
  const params = GetMentorshipThreadKeysParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Choose a valid course conversation." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const enrollment = { ...access.enrollment, guideId: access.guide?.id ?? null };
  const [{ keys, threadKeyId }, roster, backups, legacy] = await Promise.all([
    verifiedParticipants(db, enrollment),
    threadDevices(db, enrollment),
    db.select().from(mentorshipKeyBackups).where(and(
      eq(mentorshipKeyBackups.enrollmentId, enrollment.id), eq(mentorshipKeyBackups.userId, user.id))),
    db.select().from(mentorshipThreadKeys).where(and(
      eq(mentorshipThreadKeys.enrollmentId, enrollment.id), eq(mentorshipThreadKeys.userId, user.id))),
  ]);
  const people = [
    { ...access.student, role: "student" as const },
    ...(access.guide ? [{ ...access.guide, role: "guide" as const }] : []),
  ];
  res.set("Cache-Control", "private, no-store").json(GetMentorshipThreadKeysResponse.parse({
    threadKeyId,
    ...roster,
    participants: people.map((person) => {
      const key = keys.find((entry) => entry.userId === person.id);
      return {
        userId: person.id, name: person.name, role: person.role,
        keyId: key?.keyId ?? null, publicKey: key?.publicKey ?? null,
        keyCreatedAt: key?.createdAt ?? null, keyReplacedEarlierKey: key?.replacedEarlierKey ?? false,
      };
    }),
    backups: [...backups.map((backup) => ({ ...backup, ephemeralPublicKey: null })), ...legacy],
  }));
});

router.put("/mentorship/threads/:enrollmentId/keys", async (req, res): Promise<void> => {
  const params = BackUpMentorshipThreadKeyParams.safeParse(req.params);
  const parsed = BackUpMentorshipThreadKeyBody.safeParse(req.body);
  if (!params.success || !parsed.success || !isBase64Url(parsed.data.iv, 12, 12)
    || !isBase64Url(parsed.data.wrappedKey, 48, 48)) {
    res.status(400).json({ error: "The key backup is not in the expected format." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const backup = parsed.data;
  const saved = await db.transaction(async (tx) => {
    const current = await lockVerifiedThread(tx, access.enrollment.id, user, backup.threadKeyId);
    if (current?.keys.find((key) => key.userId === user.id)?.keyId !== backup.recipientKeyId) return false;
    await tx.insert(mentorshipKeyBackups).values({ ...backup, enrollmentId: access.enrollment.id, userId: user.id })
      .onConflictDoNothing();
    return true;
  });
  if (!saved) {
    res.status(409).json({ error: "The conversation key changed. Reload and try again." });
    return;
  }
  res.sendStatus(204);
});

/**
 * Moves one of the sender's earlier messages to the current conversation key. Messages written with a
 * browser's own device key, or with a conversation key that the sender's account key cannot open,
 * otherwise stay readable only in the browser that holds the older key. Only the author can move a message,
 * and only once: afterwards it opens with the account key, so a second attempt is refused.
 */
router.post("/mentorship/threads/:enrollmentId/messages/:messageId/encrypt", async (req, res): Promise<void> => {
  const params = ReencryptMentorshipMessageParams.safeParse(req.params);
  const parsed = ReencryptMentorshipMessageBody.safeParse(req.body);
  const encryption = parsed.success ? messageEncryption(parsed.data.ciphertext) : null;
  if (!params.success || !parsed.success || encryption?.version !== CIPHERTEXT_VERSION) {
    res.status(400).json({ error: "The message is not encrypted with the conversation key." });
    return;
  }
  const user = req.learner!;
  const access = await loadEnrollmentAccess(params.data.enrollmentId, user);
  if (!access) {
    res.status(403).json({ error: "You are not part of this conversation." });
    return;
  }
  const outcome = await db.transaction(async (tx) => {
    const current = await lockVerifiedThread(tx, access.enrollment.id, user, encryption.threadKeyId);
    if (!current || current.enrollment.mentorshipKeyEpoch !== access.enrollment.mentorshipKeyEpoch) return "conflict";
    const [message] = await tx.select().from(mentorshipMessages).where(and(
      eq(mentorshipMessages.id, params.data.messageId),
      eq(mentorshipMessages.enrollmentId, access.enrollment.id),
      visibleHistory(current.enrollment, user),
    )).for("update").limit(1);
    if (!message?.ciphertext || message.deletedAt) return "missing";
    if (message.senderId !== user.id) return "forbidden";
    const earlier = messageEncryption(message.ciphertext);
    if (!earlier) return "conflict";
    if (earlier.version === CIPHERTEXT_VERSION) {
      if (earlier.threadKeyId === encryption.threadKeyId) return "conflict";
      const accountKeyId = current.keys.find((key) => key.userId === user.id)?.keyId;
      const [readable] = accountKeyId ? await tx.select({ id: mentorshipKeyBackups.threadKeyId }).from(mentorshipKeyBackups).where(and(
        eq(mentorshipKeyBackups.enrollmentId, access.enrollment.id), eq(mentorshipKeyBackups.userId, user.id),
        eq(mentorshipKeyBackups.threadKeyId, earlier.threadKeyId), eq(mentorshipKeyBackups.recipientKeyId, accountKeyId),
      )).limit(1) : [];
      if (readable) return "conflict";
    }
    await tx.update(mentorshipMessages).set({ ciphertext: parsed.data.ciphertext, encryptionVersion: CIPHERTEXT_VERSION })
      .where(eq(mentorshipMessages.id, message.id));
    return "moved";
  });
  if (outcome !== "moved") {
    const [status, error] = outcome === "missing" ? [404, "Message not found in this conversation."]
      : outcome === "forbidden" ? [403, "Only the author can move this message."]
      : [409, "This message already opens in every browser, or the conversation key changed."];
    res.status(status).json({ error });
    return;
  }
  publishMentorshipMessage(access.enrollment.id, params.data.messageId);
  res.sendStatus(204);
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
    messageCreatedAt: mentorshipMessages.createdAt,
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
  if (req.learner!.role === "guide" && access.enrollment.mentorshipGuideAssignedAt
    && row.messageCreatedAt < access.enrollment.mentorshipGuideAssignedAt) {
    res.status(404).json({ error: "Attachment not found." });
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

// A room caught mid-change asks the client to retry; Learning unreachable means no access decision can be made.
router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (error instanceof RoomChangingError) { res.status(409).json({ error: error.message }); return; }
  if (isUnavailable(error)) { res.status(503).json({ error: "Conversations are unavailable right now. Try again shortly." }); return; }
  next(error);
});

export default router;
