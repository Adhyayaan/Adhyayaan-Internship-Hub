import { createHash, randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Socket } from "node:net";
import { and, desc, eq } from "drizzle-orm";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import {
  communicationMentorshipRooms,
  db,
  pool,
  mentorshipAttachments,
  mentorshipMessages,
  mentorshipMessageReactions,
  mentorshipQuestions,
  mentorshipThreadReads,
  supportGroups,
  supportGroupMembers,
  supportGroupMessages,
  supportGroupMessageReactions,
  supportGroupQuestions,
  supportGroupAttachments,
  supportGroupReads,
  type UserNotification,
  type Learner,
} from "@workspace/db";
import { logger } from "./logger";
import { peopleByIds } from "./communication/people";
import { mentorshipRoom } from "./communication/rooms";
import { Code, ConnectError } from "@connectrpc/connect";
import { identityV1 } from "@workspace/contracts";
import { learnerFromWire } from "./learner-wire";
import { rpc } from "./rpc/client";
import { runtime } from "./runtime";
import { learnerFromAssertion, USER_ASSERTION_HEADER, verifyUserAssertion } from "./service-identity";
import { canAccessMentorshipThread } from "./mentorship-rules";
import { supportGroupAccess } from "./support-group-rules";
import { readPositionIncludesMessage, summarizeChatReactions } from "./chat-features";

const CHANNEL = "adhyayaan_chat_events";
const SESSION_COOKIE = "adhyayaan_session";
const MAX_ROOMS_PER_SOCKET = 12;
const MAX_USER_SOCKETS = 5;
const MAX_TYPING_EVENTS_PER_WINDOW = 8;
const TYPING_WINDOW_MS = 5_000;

function chatErrorDetails(error: unknown) {
  // Drizzle query errors include bound parameters in both the message and the stack.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const code = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
  const rpcCode = error instanceof ConnectError ? Code[error.code] : undefined;
  return {
    errorType: error instanceof Error ? error.name : undefined,
    errorCode: rpcCode ?? (typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? code : undefined),
  };
}

type PgNotification = { channel: string; payload?: string };
type ListenerClient = {
  query(text: string): Promise<unknown>;
  on(event: "notification", listener: (notification: PgNotification) => void): void;
  on(event: "error", listener: (error: Error) => void): void;
  on(event: "end", listener: () => void): void;
  release(error?: Error): void;
};

type RoomKind = "mentorship" | "support-group";
type ChatEvent =
  | { id: string; type: "mentorship.message"; roomId: string; messageId: string }
  | { id: string; type: "mentorship.read"; roomId: string; actorId: string }
  | { id: string; type: "mentorship.keys"; roomId: string }
  | { id: string; type: "mentorship.typing"; roomId: string; actorId: string; name: string; typing: boolean }
  | { id: string; type: "mentorship.notification"; recipientId: string; roomId: string; messageId: string }
  | { id: string; type: "support-group.message"; roomId: string; messageId: string }
  | { id: string; type: "support-group.read"; roomId: string; actorId: string }
  | { id: string; type: "support-group.typing"; roomId: string; actorId: string; name: string; typing: boolean }
  | { id: string; type: "support-group.revoked"; roomId: string; userId: string }
  | { id: string; type: "session.revoked"; userId: string }
  | { id: string; type: "notification.created"; recipientId: string; notification: UserNotification }
  | { id: string; type: "notification.refresh" };

type ClientCommand =
  | { type: "subscribe"; room: { kind: RoomKind; id: string } }
  | { type: "unsubscribe"; room: { kind: RoomKind; id: string } }
  | { type: "read"; room: { kind: RoomKind; id: string } }
  | { type: "typing"; room: { kind: RoomKind; id: string }; typing: boolean };

type Connection = {
  socket: WebSocket;
  user: Learner;
  /** SHA-256 of the session token, used to recheck the sign-in every heartbeat. */
  sessionDigest: string;
  rooms: Set<string>;
  alive: boolean;
  typingWindowStart: number;
  typingEvents: number;
};

type MentorshipMessageRow = typeof mentorshipMessages.$inferSelect;
type SupportGroupMessageRow = typeof supportGroupMessages.$inferSelect;

const rooms = new Map<string, Set<Connection>>();
const userConnections = new Map<string, Set<Connection>>();
const connections = new Set<Connection>();
let listenerClient: ListenerClient | null = null;
let listenerRetry: ReturnType<typeof setTimeout> | null = null;
let listenerStopping = false;

function roomKey(room: { kind: RoomKind; id: string }) {
  return `${room.kind}:${room.id}`;
}

function send(connection: Connection, event: Record<string, unknown>) {
  if (connection.socket.readyState !== WebSocket.OPEN) return;
  connection.socket.send(JSON.stringify(event));
}

function cookieValue(request: IncomingMessage, name: string): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function originAllowed(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const forwardedHost = request.headers["x-forwarded-host"]?.toString().split(",")[0]?.trim();
  const expectedHost = forwardedHost || request.headers.host;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

function rejectUpgrade(socket: Socket, status: number, message: string) {
  const statusText = status === 401 ? "Unauthorized" : status === 403 ? "Forbidden" : "Bad Request";
  socket.write(`HTTP/1.1 ${status} ${statusText}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`);
  socket.destroy();
}

async function authorizeRoom(user: Learner, room: { kind: RoomKind; id: string }, messageCreatedAt?: Date): Promise<boolean> {
  if (room.kind === "mentorship") {
    if (user.role !== "student" && user.role !== "guide") return false;
    if (user.role === "student" && user.assessmentRequired && !user.assessmentCompletedAt) return false;
    // Asked of Learning live; if it cannot answer, the socket gets nothing (fails closed).
    const enrollment = await mentorshipRoom(room.id).catch((error: unknown) => {
      logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not check a chat room; access refused");
      return null;
    });
    const assignmentStart = enrollment?.mentorshipGuideAssignedAt;
    return !!enrollment && canAccessMentorshipThread(user, enrollment)
      && !(user.role === "guide" && assignmentStart && messageCreatedAt && messageCreatedAt < assignmentStart);
  }

  if (user.role !== "student" && user.role !== "guide") return false;
  if (user.role === "student" && user.assessmentRequired && !user.assessmentCompletedAt) return false;
  const [group] = await db.select({ guideId: supportGroups.guideId }).from(supportGroups)
    .where(eq(supportGroups.id, room.id)).limit(1);
  if (!group) return false;
  const [membership] = user.role === "student"
    ? await db.select({ userId: supportGroupMembers.userId }).from(supportGroupMembers)
      .where(and(eq(supportGroupMembers.groupId, room.id), eq(supportGroupMembers.userId, user.id)))
      .limit(1)
    : [];
  return supportGroupAccess(user, group, !!membership).allowed;
}

function addToRoom(connection: Connection, key: string) {
  const room = rooms.get(key) ?? new Set<Connection>();
  room.add(connection);
  rooms.set(key, room);
  connection.rooms.add(key);
}

function removeFromRoom(connection: Connection, key: string) {
  const room = rooms.get(key);
  room?.delete(connection);
  if (!room?.size) rooms.delete(key);
  connection.rooms.delete(key);
}

function removeConnection(connection: Connection) {
  connections.delete(connection);
  for (const key of [...connection.rooms]) removeFromRoom(connection, key);
  const userRoom = userConnections.get(connection.user.id);
  userRoom?.delete(connection);
  if (!userRoom?.size) userConnections.delete(connection.user.id);
}

function parseCommand(raw: RawData): ClientCommand | null {
  try {
    const source = typeof raw === "string" ? raw : raw.toString();
    if (source.length > 2_048) return null;
    const value = JSON.parse(source) as Record<string, unknown>;
    if (!value || typeof value !== "object" || !["subscribe", "unsubscribe", "read", "typing"].includes(String(value.type))) return null;
    const room = value.room as Record<string, unknown> | undefined;
    if (!room || (room.kind !== "mentorship" && room.kind !== "support-group")
      || typeof room.id !== "string" || !room.id || room.id.length > 128) return null;
    if (value.type === "typing" && typeof value.typing !== "boolean") return null;
    return value as ClientCommand;
  } catch {
    return null;
  }
}

function canConnect(user: Learner | null): user is Learner {
  return !!user && !user.mustChangePassword && (user.role === "guide"
    || (user.role === "student" && (!user.assessmentRequired || !!user.assessmentCompletedAt)));
}

/** The learner for a sign-in, asked of Identity every time (a revoked session must end the socket). */
async function sessionLearner(sessionDigest: string): Promise<Learner | null> {
  const { learner } = await rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest });
  return learner ? learnerFromWire(learner) : null;
}

async function refreshConnection(connection: Connection): Promise<boolean> {
  const user = await sessionLearner(connection.sessionDigest);
  if (!canConnect(user) || user.role !== connection.user.role) {
    removeConnection(connection);
    connection.socket.close(1008, "Chat session ended");
    return false;
  }
  connection.user = user;
  return connection.socket.readyState === WebSocket.OPEN;
}

async function refreshRoom(connection: Connection, room: { kind: RoomKind; id: string }, messageCreatedAt?: Date): Promise<boolean> {
  if (!await refreshConnection(connection)) return false;
  if (await authorizeRoom(connection.user, room, messageCreatedAt)) return true;
  if (!messageCreatedAt) removeFromRoom(connection, roomKey(room));
  return false;
}

async function handleCommand(connection: Connection, command: ClientCommand) {
  const key = roomKey(command.room);
  if (command.type === "unsubscribe") {
    removeFromRoom(connection, key);
    return;
  }
  if (!await refreshRoom(connection, command.room)) {
    send(connection, { type: "error", code: "access_denied", room: command.room });
    return;
  }
  if (command.type === "subscribe") {
    if (connection.rooms.has(key)) return;
    if (connection.rooms.size >= MAX_ROOMS_PER_SOCKET) {
      send(connection, { type: "error", code: "room_limit", message: "Too many chat spaces are open." });
      return;
    }
    addToRoom(connection, key);
    send(connection, { type: "subscribed", room: command.room });
    return;
  }
  if (!connection.rooms.has(key)) {
    send(connection, { type: "error", code: "subscribe_first", room: command.room });
    return;
  }
  if (command.type === "read") {
    // Mentorship receipts are submitted over HTTP once the client has displayed a specific message.
    if (command.room.kind === "mentorship") return;
    const [latest] = await db.select({
      id: supportGroupMessages.id,
      senderId: supportGroupMessages.senderId,
      createdAt: supportGroupMessages.createdAt,
    }).from(supportGroupMessages)
      .where(eq(supportGroupMessages.groupId, command.room.id))
      .orderBy(desc(supportGroupMessages.createdAt), desc(supportGroupMessages.id)).limit(1);
    if (!latest || latest.senderId === connection.user.id) return;
    const [previous] = await db.select().from(supportGroupReads)
      .where(and(
        eq(supportGroupReads.groupId, command.room.id),
        eq(supportGroupReads.userId, connection.user.id),
      )).limit(1);
    if (readPositionIncludesMessage(previous?.lastReadAt ?? null, previous?.lastReadMessageId ?? null, latest.createdAt, latest.id)) return;
    await db.insert(supportGroupReads).values({
      groupId: command.room.id,
      userId: connection.user.id,
      lastReadAt: latest.createdAt,
      lastReadMessageId: latest.id,
    }).onConflictDoUpdate({
      target: [supportGroupReads.groupId, supportGroupReads.userId],
      set: { lastReadAt: latest.createdAt, lastReadMessageId: latest.id },
    });
    await publishChatEvent({ id: randomUUID(), type: "support-group.read", roomId: command.room.id, actorId: connection.user.id });
    return;
  }
  const now = Date.now();
  if (now - connection.typingWindowStart >= TYPING_WINDOW_MS) {
    connection.typingWindowStart = now;
    connection.typingEvents = 0;
  }
  connection.typingEvents += 1;
  if (connection.typingEvents > MAX_TYPING_EVENTS_PER_WINDOW) return;
  const event = command.room.kind === "mentorship"
    ? { id: randomUUID(), type: "mentorship.typing", roomId: command.room.id, actorId: connection.user.id, name: connection.user.name, typing: command.typing } satisfies ChatEvent
    : { id: randomUUID(), type: "support-group.typing", roomId: command.room.id, actorId: connection.user.id, name: connection.user.name, typing: command.typing } satisfies ChatEvent;
  await publishChatEvent(event);
}

async function loadMentorshipMessage(messageId: string) {
  // Who to push to comes from Communication's room row; each recipient is then authorized live (refreshRoom).
  const [found] = await db.select({
    message: mentorshipMessages,
    studentId: communicationMentorshipRooms.learnerId,
    guideId: communicationMentorshipRooms.guideId,
  }).from(mentorshipMessages)
    .innerJoin(communicationMentorshipRooms, eq(communicationMentorshipRooms.enrollmentId, mentorshipMessages.enrollmentId))
    .where(eq(mentorshipMessages.id, messageId)).limit(1);
  if (!found) return null;
  const sender = (await peopleByIds([found.message.senderId])).get(found.message.senderId);
  if (!sender) return null;
  const row = { ...found, senderName: sender.name };
  const [attachments, reactions, reads, questionRows] = await Promise.all([
    db.select().from(mentorshipAttachments).where(eq(mentorshipAttachments.messageId, messageId)),
    db.select().from(mentorshipMessageReactions).where(eq(mentorshipMessageReactions.messageId, messageId)),
    db.select().from(mentorshipThreadReads).where(eq(mentorshipThreadReads.enrollmentId, row.message.enrollmentId)),
    row.message.kind === "question"
      ? db.select().from(mentorshipQuestions).where(eq(mentorshipQuestions.messageId, messageId)).limit(1)
      : Promise.resolve([]),
  ]);
  return { ...row, attachments, reactions, reads, question: questionRows[0] ?? null };
}

function mentorshipMessageForViewer(
  row: NonNullable<Awaited<ReturnType<typeof loadMentorshipMessage>>>,
  viewerId: string,
) {
  const counterpartRead = row.reads.find((read) => read.userId !== viewerId);
  const message = row.message as MentorshipMessageRow;
  return {
    ...message,
    body: message.deletedAt ? "" : message.body,
    senderName: row.senderName,
    readByCount: message.senderId === viewerId && readPositionIncludesMessage(
      counterpartRead?.lastReadAt ?? null,
      counterpartRead?.lastReadMessageId ?? null,
      message.createdAt,
      message.id,
    ) ? 1 : 0,
    reactions: message.deletedAt ? [] : summarizeChatReactions(row.reactions, viewerId).get(message.id) ?? [],
    question: row.question ? { type: row.question.type, options: row.question.options } : null,
    attachments: message.deletedAt ? [] : row.attachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      size: attachment.size,
      downloadUrl: `/api/mentorship/attachments/${attachment.id}`,
      isImage: attachment.contentType.startsWith("image/"),
      encrypted: attachment.encrypted,
    })),
  };
}

async function loadSupportGroupMessage(messageId: string) {
  const [found] = await db.select({ message: supportGroupMessages }).from(supportGroupMessages)
    .where(eq(supportGroupMessages.id, messageId)).limit(1);
  if (!found) return null;
  const sender = (await peopleByIds([found.message.senderId])).get(found.message.senderId);
  if (!sender) return null;
  const row = { ...found, senderName: sender.name };
  const [attachments, reactions, reads, questionRows] = await Promise.all([
    db.select().from(supportGroupAttachments).where(eq(supportGroupAttachments.messageId, messageId)),
    db.select().from(supportGroupMessageReactions).where(eq(supportGroupMessageReactions.messageId, messageId)),
    db.select().from(supportGroupReads).where(eq(supportGroupReads.groupId, row.message.groupId)),
    row.message.kind === "question"
      ? db.select().from(supportGroupQuestions).where(eq(supportGroupQuestions.messageId, messageId)).limit(1)
      : Promise.resolve([]),
  ]);
  return { ...row, attachments, reactions, reads, question: questionRows[0] ?? null };
}

function supportGroupMessageForViewer(
  row: NonNullable<Awaited<ReturnType<typeof loadSupportGroupMessage>>>,
  viewerId: string,
) {
  const message = row.message as SupportGroupMessageRow;
  return {
    ...message,
    body: message.deletedAt ? "" : message.body,
    senderName: row.senderName ?? "Group member",
    readByCount: row.reads.filter((read) => read.userId !== message.senderId
      && readPositionIncludesMessage(read.lastReadAt, read.lastReadMessageId, message.createdAt, message.id)).length,
    reactions: message.deletedAt ? [] : summarizeChatReactions(row.reactions, viewerId).get(message.id) ?? [],
    question: row.question ? { type: row.question.type, options: row.question.options } : null,
    replyToMessageId: message.replyToMessageId,
    attachments: message.deletedAt ? [] : row.attachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      size: attachment.size,
      downloadUrl: `/api/support-groups/attachments/${attachment.id}`,
      isImage: attachment.contentType.startsWith("image/"),
    })),
  };
}

function publishToRoom(subscribers: Connection[], event: Record<string, unknown>, exceptUserId?: string) {
  for (const connection of subscribers) {
    if (connection.user.id !== exceptUserId) send(connection, event);
  }
}

async function dispatch(event: ChatEvent) {
  if (event.type === "session.revoked") {
    await Promise.all([...userConnections.get(event.userId) ?? []].map(refreshConnection));
    return;
  }

  if (event.type === "notification.created") {
    for (const connection of userConnections.get(event.recipientId) ?? []) {
      if (await refreshConnection(connection)) send(connection, { type: event.type, notification: event.notification });
    }
    return;
  }

  if (event.type === "notification.refresh") {
    for (const connection of connections) send(connection, { type: event.type });
    return;
  }

  if (event.type === "mentorship.notification") {
    const recipients = userConnections.get(event.recipientId);
    if (!recipients?.size) return;
    const row = await loadMentorshipMessage(event.messageId);
    if (!row) return;
    for (const connection of recipients) {
      if (!await refreshRoom(connection, { kind: "mentorship", id: event.roomId }, row.message.createdAt)) continue;
      send(connection, {
        type: "mentorship.notification",
        enrollmentId: event.roomId,
        messageId: event.messageId,
        message: mentorshipMessageForViewer(row, connection.user.id),
      });
    }
    return;
  }

  if (event.type === "support-group.revoked") {
    for (const connection of userConnections.get(event.userId) ?? []) {
      removeFromRoom(connection, `support-group:${event.roomId}`);
      send(connection, { type: "support-group.access-revoked", groupId: event.roomId });
    }
    return;
  }

  if (event.type === "mentorship.message") {
    if (!connections.size) return;
    const row = await loadMentorshipMessage(event.messageId);
    if (!row || row.message.enrollmentId !== event.roomId) return;
    const room = { kind: "mentorship", id: event.roomId } as const;
    const key = roomKey(room);
    const recipients = new Set([
      ...(userConnections.get(row.studentId) ?? []),
      ...(row.guideId ? userConnections.get(row.guideId) ?? [] : []),
    ]);
    await Promise.all(Array.from(recipients, async (connection) => {
      if (!await refreshRoom(connection, room, row.message.createdAt)) return;
      send(connection, { type: "mentorship.thread-updated", enrollmentId: event.roomId });
      if (connection.rooms.has(key)) send(connection, {
        type: "mentorship.message",
        enrollmentId: event.roomId,
        message: mentorshipMessageForViewer(row, connection.user.id),
      });
    }));
    return;
  }

  const kind = event.type.startsWith("mentorship.") ? "mentorship" : "support-group";
  const room = { kind, id: event.roomId } as const;
  const candidates = [...rooms.get(roomKey(room)) ?? []];
  if (!candidates.length) return;
  const allowed = await Promise.all(candidates.map((connection) => refreshRoom(connection, room)));
  const subscribers = candidates.filter((connection, index) => allowed[index]);
  if (!subscribers.length) return;

  if (event.type === "support-group.message") {
    const row = await loadSupportGroupMessage(event.messageId);
    if (!row) return;
    for (const connection of [...subscribers]) {
      send(connection, {
        type: "support-group.message",
        groupId: event.roomId,
        message: supportGroupMessageForViewer(row, connection.user.id),
      });
    }
    return;
  }

  if (event.type === "mentorship.keys") {
    publishToRoom(subscribers, { type: event.type, enrollmentId: event.roomId });
    return;
  }
  if (event.type === "mentorship.read") {
    publishToRoom(subscribers, { type: event.type, enrollmentId: event.roomId, userId: event.actorId }, event.actorId);
    return;
  }
  if (event.type === "support-group.read") {
    publishToRoom(subscribers, { type: event.type, groupId: event.roomId, userId: event.actorId }, event.actorId);
    return;
  }
  if (event.type === "mentorship.typing") {
    publishToRoom(subscribers, { type: event.type, enrollmentId: event.roomId, userId: event.actorId, name: event.name, typing: event.typing }, event.actorId);
    return;
  }
  if (event.type === "support-group.typing") {
    publishToRoom(subscribers, { type: event.type, groupId: event.roomId, userId: event.actorId, name: event.name, typing: event.typing }, event.actorId);
  }
}

async function publishChatEvent(event: ChatEvent) {
  try {
    await pool.query("SELECT pg_notify('adhyayaan_chat_events', $1)", [JSON.stringify(event)]);
  } catch (error) {
    logger.error({ ...chatErrorDetails(error), eventType: event.type }, "Could not publish a chat event");
  }
}

function scheduleListenerReconnect() {
  if (listenerStopping || listenerRetry) return;
  listenerRetry = setTimeout(() => {
    listenerRetry = null;
    void connectListener();
  }, 2_000);
}

async function connectListener() {
  if (listenerStopping || listenerClient) return;
  let client: ListenerClient | null = null;
  try {
    client = await pool.connect();
    const activeClient = client;
    await activeClient.query(`LISTEN ${CHANNEL}`);
    listenerClient = activeClient;
    activeClient.on("notification", (notification) => {
      if (notification.channel !== CHANNEL || !notification.payload) return;
      try {
        const event = JSON.parse(notification.payload) as ChatEvent;
        void dispatch(event).catch((error: unknown) => {
          logger.warn({ ...chatErrorDetails(error), eventType: event?.type }, "Could not deliver a chat event");
        });
      } catch {
        logger.warn("Ignored a malformed chat event");
      }
    });
    const disconnect = (error?: Error) => {
      if (listenerClient !== activeClient) return;
      listenerClient = null;
      activeClient.release(error ?? new Error("Chat event listener disconnected"));
      scheduleListenerReconnect();
    };
    activeClient.on("error", disconnect);
    activeClient.on("end", () => disconnect());
    for (const connection of connections) send(connection, { type: "resync" });
    logger.info("PostgreSQL chat event listener connected");
  } catch (error) {
    client?.release(error instanceof Error ? error : new Error("Chat event listener failed"));
    logger.warn(chatErrorDetails(error), "Could not connect the PostgreSQL chat event listener");
    scheduleListenerReconnect();
  }
}

export async function publishChatSessionRevocation(userId: string): Promise<void> {
  const event = { id: randomUUID(), type: "session.revoked", userId } as const;
  try {
    await dispatch(event);
  } catch (error) {
    logger.warn(chatErrorDetails(error), "Could not revalidate local chat sessions");
  }
  await publishChatEvent(event);
}

export function publishMentorshipRealtimeMessage(enrollmentId: string, messageId: string) {
  void publishChatEvent({ id: randomUUID(), type: "mentorship.message", roomId: enrollmentId, messageId });
}

export function publishMentorshipRealtimeRead(enrollmentId: string, actorId: string) {
  void publishChatEvent({ id: randomUUID(), type: "mentorship.read", roomId: enrollmentId, actorId });
}

/** A participant's chat key or the conversation key changed: open apps reload the keys. */
export function publishMentorshipRealtimeKeys(enrollmentId: string) {
  void publishChatEvent({ id: randomUUID(), type: "mentorship.keys", roomId: enrollmentId });
}

export function publishMentorshipRealtimeTyping(enrollmentId: string, actorId: string, name: string, typing: boolean) {
  void publishChatEvent({ id: randomUUID(), type: "mentorship.typing", roomId: enrollmentId, actorId, name, typing });
}

export function publishMentorshipRealtimeNotification(recipientId: string, enrollmentId: string, messageId: string) {
  void publishChatEvent({ id: randomUUID(), type: "mentorship.notification", recipientId, roomId: enrollmentId, messageId });
}

export function publishSupportGroupRealtimeMessage(groupId: string, messageId: string) {
  void publishChatEvent({ id: randomUUID(), type: "support-group.message", roomId: groupId, messageId });
}

export function publishSupportGroupRealtimeRead(groupId: string, actorId: string) {
  void publishChatEvent({ id: randomUUID(), type: "support-group.read", roomId: groupId, actorId });
}

export function publishSupportGroupRealtimeTyping(groupId: string, actorId: string, name: string, typing: boolean) {
  void publishChatEvent({ id: randomUUID(), type: "support-group.typing", roomId: groupId, actorId, name, typing });
}

export function revokeSupportGroupRealtimeAccess(groupId: string, userIds: string[]) {
  for (const userId of userIds) {
    void publishChatEvent({ id: randomUUID(), type: "support-group.revoked", roomId: groupId, userId });
  }
}

export function publishNotificationRealtimeCreated(recipientId: string, notification: UserNotification) {
  const { id, type, title, body, href, createdAt, readAt } = notification;
  void publishChatEvent({
    id: randomUUID(),
    type: "notification.created",
    recipientId,
    notification: { id, type, title, body, href, createdAt, readAt } as UserNotification,
  });
}

export function publishNotificationRealtimeRefresh() {
  void publishChatEvent({ id: randomUUID(), type: "notification.refresh" });
}

export function startChatRealtime(server: Server): () => void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const heartbeat = setInterval(() => {
    for (const connection of connections) {
      if (!connection.alive) {
        connection.socket.terminate();
        continue;
      }
      connection.alive = false;
      void refreshConnection(connection).then((valid) => {
        if (valid) connection.socket.ping();
      }).catch((error: unknown) => {
        logger.warn(chatErrorDetails(error), "Could not revalidate a chat session");
        connection.socket.terminate();
      });
    }
  }, 30_000);

  const onUpgrade = async (request: IncomingMessage, socket: Socket, head: Buffer) => {
    let pathname = "";
    try {
      pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    } catch {
      rejectUpgrade(socket, 400, "Invalid WebSocket path.");
      return;
    }
    if (pathname !== "/ws") return;
    if (!originAllowed(request)) {
      rejectUpgrade(socket, 403, "WebSocket origin is not allowed.");
      return;
    }
    let user: Learner | null;
    let sessionDigest: string;
    if (runtime.mode === "service") {
      // Behind the gateway: it checked the cookie and signed who this is.
      const claims = verifyUserAssertion(request.headers[USER_ASSERTION_HEADER]?.toString(), "communication");
      if (!claims?.learner || !claims.sid) {
        rejectUpgrade(socket, 401, "Please sign in.");
        return;
      }
      user = learnerFromAssertion(claims.learner);
      sessionDigest = claims.sid;
    } else {
      const token = cookieValue(request, SESSION_COOKIE);
      if (!token) {
        rejectUpgrade(socket, 401, "Please sign in.");
        return;
      }
      sessionDigest = createHash("sha256").update(token).digest("hex");
      try {
        user = token.length < 128 ? await sessionLearner(sessionDigest) : null;
      } catch (error) {
        logger.warn(chatErrorDetails(error), "Could not authenticate a chat WebSocket");
        rejectUpgrade(socket, 503, "Chat is temporarily unavailable.");
        return;
      }
    }
    if (!user || user.mustChangePassword || (user.role === "student" && user.assessmentRequired && !user.assessmentCompletedAt)) {
      rejectUpgrade(socket, 401, "Please sign in again.");
      return;
    }
    if (!["student", "guide"].includes(user.role)) {
      rejectUpgrade(socket, 403, "Chat access is not available for this account.");
      return;
    }
    if ((userConnections.get(user.id)?.size ?? 0) >= MAX_USER_SOCKETS) {
      rejectUpgrade(socket, 429, "Too many chat connections are open.");
      return;
    }

    wss.handleUpgrade(request, socket, head, (webSocket) => {
      const connection: Connection = {
        socket: webSocket,
        user,
        sessionDigest,
        rooms: new Set(),
        alive: true,
        typingWindowStart: Date.now(),
        typingEvents: 0,
      };
      connections.add(connection);
      const userRoom = userConnections.get(user.id) ?? new Set<Connection>();
      userRoom.add(connection);
      userConnections.set(user.id, userRoom);
      webSocket.on("pong", () => { connection.alive = true; });
      webSocket.on("message", (raw) => {
        const command = parseCommand(raw);
        if (!command) {
          send(connection, { type: "error", code: "invalid_command", message: "This chat action was not valid." });
          return;
        }
        void handleCommand(connection, command).catch((error: unknown) => {
          logger.warn({ ...chatErrorDetails(error), userId: user.id }, "Could not handle a chat WebSocket command");
          send(connection, { type: "error", code: "chat_unavailable", message: "Chat is temporarily unavailable." });
        });
      });
      webSocket.on("close", () => removeConnection(connection));
      webSocket.on("error", (error) => logger.warn({ err: error, userId: user.id }, "Chat WebSocket error"));
      send(connection, { type: "connected" });
    });
  };

  server.on("upgrade", onUpgrade);
  listenerStopping = false;
  void connectListener();
  return () => {
    listenerStopping = true;
    clearInterval(heartbeat);
    if (listenerRetry) clearTimeout(listenerRetry);
    listenerClient?.release();
    listenerClient = null;
    server.off("upgrade", onUpgrade);
    for (const connection of connections) connection.socket.close(1001, "Server shutting down");
    wss.close();
  };
}
