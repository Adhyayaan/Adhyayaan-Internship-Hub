import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { communicationMentorshipRooms as rooms, db, type CommunicationMentorshipRoom } from "@workspace/db";
import { liveEnrollment, liveEnrollmentsOf, type LiveEnrollment } from "../enrollment-client";

/**
 * A course conversation as Communication serves it: the enrolment as Learning reports it now (who the student
 * and guide are: asked live, every request) merged with Communication's room row (since when the guide sees
 * the history, and the key epoch). Field names follow the enrolment row the chat code was written against.
 *
 * Ordering: the room row changes only under its lock, and message writes lock it too, so every message is
 * stored under the epoch current at its commit. When Learning's live guide differs from the room's, the room is
 * brought in line here (new epoch, history from now), so a message sent to the previous guide in the same
 * moment stays outside the new guide's history.
 */
export type MentorshipRoom = {
  id: string; userId: string; courseId: string; guideId: string | null; status: string; hours: number; createdAt: Date;
  mentorshipGuideAssignedAt: Date | null; mentorshipKeyEpoch: string;
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Learning's answer is older than the room (an event got there first): the caller should retry. */
export class RoomChangingError extends Error {
  constructor() { super("This conversation is being updated. Try again in a moment."); }
}

const merge = (live: LiveEnrollment, room: CommunicationMentorshipRoom): MentorshipRoom => ({
  id: live.id, userId: live.userId, courseId: live.courseId, guideId: room.guideId, status: live.status, hours: live.hours,
  createdAt: live.createdAt, mentorshipGuideAssignedAt: room.guideSince, mentorshipKeyEpoch: room.keyEpoch,
});

const inLine = (live: LiveEnrollment, room: CommunicationMentorshipRoom): boolean =>
  room.guideId === live.guideId && room.learnerId === live.userId;

/** The room row, locked, created from Learning's enrolment if new and moved to its current guide if it changed. */
async function lockInLine(tx: Transaction, live: LiveEnrollment): Promise<{ room: CommunicationMentorshipRoom; changed: boolean }> {
  await tx.insert(rooms).values({
    enrollmentId: live.id, learnerId: live.userId, guideId: live.guideId, guideSince: live.mentorshipGuideAssignedAt,
    keyEpoch: live.seedKeyEpoch, enrollmentVersion: live.version,
  }).onConflictDoNothing();
  const [room] = await tx.select().from(rooms).where(eq(rooms.enrollmentId, live.id)).for("update").limit(1);
  if (!room) throw new Error("The conversation row could not be created.");
  if (inLine(live, room)) return { room, changed: false };
  if (live.version < room.enrollmentVersion) throw new RoomChangingError();
  const [moved] = await tx.update(rooms).set({
    learnerId: live.userId, guideId: live.guideId, guideSince: live.guideId ? new Date() : null,
    keyEpoch: randomUUID(), enrollmentVersion: live.version, updatedAt: new Date(),
  }).where(eq(rooms.enrollmentId, live.id)).returning();
  return { room: moved!, changed: true };
}

function announceKeys(enrollmentId: string) {
  // Lazy: chat-realtime imports this module.
  void import("../chat-realtime").then((realtime) => realtime.publishMentorshipRealtimeKeys(enrollmentId));
}

/** The conversation for this enrolment, or null when Learning has no such enrolment. */
export async function mentorshipRoom(enrollmentId: string): Promise<MentorshipRoom | null> {
  const live = await liveEnrollment("communication", enrollmentId);
  if (!live) return null;
  const [room] = await db.select().from(rooms).where(eq(rooms.enrollmentId, enrollmentId)).limit(1);
  if (room && inLine(live, room)) return merge(live, room);
  const { room: current, changed } = await db.transaction((tx) => lockInLine(tx, live));
  if (changed) announceKeys(enrollmentId);
  return merge(live, current);
}

/** As mentorshipRoom, with the room row locked for the rest of the transaction (message and key writes). */
export async function lockMentorshipRoom(tx: Transaction, enrollmentId: string): Promise<MentorshipRoom | null> {
  const live = await liveEnrollment("communication", enrollmentId);
  if (!live) return null;
  const { room, changed } = await lockInLine(tx, live);
  if (changed) announceKeys(enrollmentId);
  return merge(live, room);
}

/** The student's own conversations, or the guide's; newest first. */
export async function mentorshipRoomsOf(user: { id: string; role: string }): Promise<MentorshipRoom[]> {
  const lives = await liveEnrollmentsOf("communication", user);
  if (!lives.length) return [];
  const rows = await db.select().from(rooms).where(inArray(rooms.enrollmentId, lives.map((live) => live.id)));
  const byId = new Map(rows.map((row) => [row.enrollmentId, row]));
  const result: MentorshipRoom[] = [];
  for (const live of lives) {
    const room = byId.get(live.id);
    if (room && inLine(live, room)) { result.push(merge(live, room)); continue; }
    const { room: current, changed } = await db.transaction((tx) => lockInLine(tx, live));
    if (changed) announceKeys(live.id);
    result.push(merge(live, current));
  }
  return result;
}

/**
 * The enrollment.changed consumer's part: apply a newer enrolment state to the room (seeding it when new), so the
 * keys move even while nobody has the conversation open. Returns whether the room changed.
 */
export async function applyEnrollmentToRoom(tx: Transaction, event: {
  enrollmentId: string; learnerId: string; guideId: string | null; version: number; keyEpoch: string; guideAssignedAt: Date | null;
}): Promise<boolean> {
  const inserted = await tx.insert(rooms).values({
    enrollmentId: event.enrollmentId, learnerId: event.learnerId, guideId: event.guideId, guideSince: event.guideAssignedAt,
    keyEpoch: event.keyEpoch || "initial", enrollmentVersion: event.version,
  }).onConflictDoNothing().returning({ id: rooms.enrollmentId });
  if (inserted.length) return true;
  const [room] = await tx.select().from(rooms).where(eq(rooms.enrollmentId, event.enrollmentId)).for("update").limit(1);
  if (!room || event.version <= room.enrollmentVersion) return false;
  if (room.guideId === event.guideId && room.learnerId === event.learnerId) {
    await tx.update(rooms).set({ enrollmentVersion: event.version }).where(eq(rooms.enrollmentId, event.enrollmentId));
    return false;
  }
  await tx.update(rooms).set({
    learnerId: event.learnerId, guideId: event.guideId, guideSince: event.guideId ? new Date() : null,
    keyEpoch: randomUUID(), enrollmentVersion: event.version, updatedAt: new Date(),
  }).where(eq(rooms.enrollmentId, event.enrollmentId));
  return true;
}

/** Someone stopped being a guide: renew the keys of every room they were the guide of. Returns the rooms. */
export async function rotateRoomsOfFormerGuide(tx: Transaction, guideId: string): Promise<string[]> {
  const rotated = await tx.update(rooms).set({ keyEpoch: randomUUID(), updatedAt: new Date() })
    .where(eq(rooms.guideId, guideId)).returning({ id: rooms.enrollmentId });
  return rotated.map((row) => row.id);
}
