import { randomUUID } from "node:crypto";
import { eq, inArray, or, sql } from "drizzle-orm";
import { communicationEnrollmentDirectory, communicationLearnerDirectory, communicationMentorshipRooms, mentorshipAttachments, mentorshipChatDevices, mentorshipKeyBackups, mentorshipMessageReactions, mentorshipMessages, mentorshipNotificationPreferences, mentorshipThreadKeys, mentorshipThreadReads, pushDevices, supportGroupAttachments, supportGroupMembers, supportGroupMessageReactions, supportGroupMessages, supportGroupReads, supportGroups, userChatKeys, userNotificationPreferences, userNotifications } from "@workspace/db";
import { del, nul, directoryEnrollments, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Communication (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  // Conversations the learner guided keep going with the next guide: a new key epoch, and history starts again.
  custom: async (tx, learnerId) => {
    const moved = await tx.update(communicationMentorshipRooms)
      .set({ guideId: null, guideSince: null, keyEpoch: randomUUID(), updatedAt: new Date() })
      .where(eq(communicationMentorshipRooms.guideId, learnerId)).returning({ id: communicationMentorshipRooms.enrollmentId });
    const roomIds = moved.map((row) => row.id);
    return {
      anonymised: roomIds.length,
      afterCommit: roomIds.length ? () => {
        void import("../../chat-realtime").then((realtime) => { for (const id of roomIds) realtime.publishMentorshipRealtimeKeys(id); });
      } : undefined,
    };
  },
  enrollmentsOf: async (tx, learnerId) => [...new Set([
    ...await directoryEnrollments(communicationEnrollmentDirectory)(tx, learnerId),
    ...(await tx.select({ id: communicationMentorshipRooms.enrollmentId }).from(communicationMentorshipRooms)
      .where(eq(communicationMentorshipRooms.learnerId, learnerId))).map((row) => row.id),
  ])],
  byEnrollment: [
    { table: mentorshipMessages, column: mentorshipMessages.enrollmentId }, { table: mentorshipKeyBackups, column: mentorshipKeyBackups.enrollmentId },
    { table: mentorshipThreadKeys, column: mentorshipThreadKeys.enrollmentId }, { table: mentorshipThreadReads, column: mentorshipThreadReads.enrollmentId },
    { table: supportGroupMembers, column: supportGroupMembers.enrollmentId },
  ],
  rules: [
    del(communicationMentorshipRooms, communicationMentorshipRooms.learnerId), nul(communicationMentorshipRooms, communicationMentorshipRooms.guideId),
    del(mentorshipMessages, mentorshipMessages.senderId), del(mentorshipAttachments, mentorshipAttachments.uploadedBy),
    del(mentorshipMessageReactions, mentorshipMessageReactions.userId), del(mentorshipThreadReads, mentorshipThreadReads.userId),
    del(mentorshipThreadKeys, mentorshipThreadKeys.userId), nul(mentorshipThreadKeys, mentorshipThreadKeys.wrappedBy),
    del(mentorshipKeyBackups, mentorshipKeyBackups.userId), del(mentorshipChatDevices, mentorshipChatDevices.userId),
    del(mentorshipNotificationPreferences, mentorshipNotificationPreferences.userId), del(userChatKeys, userChatKeys.userId),
    del(supportGroups, supportGroups.guideId), del(supportGroupMembers, supportGroupMembers.userId), del(supportGroupMessages, supportGroupMessages.senderId),
    del(supportGroupAttachments, supportGroupAttachments.uploadedBy), del(supportGroupMessageReactions, supportGroupMessageReactions.userId),
    del(supportGroupReads, supportGroupReads.userId), del(userNotifications, userNotifications.recipientId), nul(userNotifications, userNotifications.actorId),
    del(pushDevices, pushDevices.userId),
    del(userNotificationPreferences, userNotificationPreferences.userId),
  ],
  files: async (tx, learnerId, enrollmentIds) => {
    const mentorship = await tx.select({ objectPath: mentorshipAttachments.objectPath }).from(mentorshipAttachments)
      .leftJoin(mentorshipMessages, eq(mentorshipMessages.id, mentorshipAttachments.messageId))
      .where(or(
        eq(mentorshipAttachments.uploadedBy, learnerId), eq(mentorshipMessages.senderId, learnerId),
        enrollmentIds.length ? inArray(mentorshipMessages.enrollmentId, enrollmentIds) : sql`false`,
      ));
    const groups = await tx.select({ objectPath: supportGroupAttachments.objectPath }).from(supportGroupAttachments)
      .leftJoin(supportGroupMessages, eq(supportGroupMessages.id, supportGroupAttachments.messageId))
      .leftJoin(supportGroups, eq(supportGroups.id, supportGroupMessages.groupId))
      .where(or(eq(supportGroupAttachments.uploadedBy, learnerId), eq(supportGroupMessages.senderId, learnerId), eq(supportGroups.guideId, learnerId)));
    return [...mentorship, ...groups].map((row) => ({ store: "mentorship" as const, objectPath: row.objectPath }));
  },
  learnerDirectory: communicationLearnerDirectory,
  enrollmentDirectory: communicationEnrollmentDirectory,
};

export const handler = erasureHandler("communication", plan);
