import type { EventHandler } from "../kafka/consumer";
import { communicationEnrollmentDirectory, communicationLearnerDirectory } from "@workspace/db";
import { directoryHandler, type DirectoryTables } from "../directory-consumers";
import { publishMentorshipRealtimeKeys } from "../chat-realtime";
import { enrollmentFromEvent, learnerFromEvent } from "../projections";
import { applyEnrollmentToRoom, rotateRoomsOfFormerGuide } from "./rooms";

export const TABLES = { learners: communicationLearnerDirectory, enrollments: communicationEnrollmentDirectory } satisfies DirectoryTables;
const apply = directoryHandler(TABLES);

/**
 * Consumer group "communication-directory": Communication's learner and enrolment directories, and its
 * conversation rooms. A new guide on an enrolment, or a guide who stopped being one, renews the room's keys;
 * open chats are then told to reload them.
 */
export const handleCommunicationDirectory: EventHandler = async (event, tx) => {
  await apply(event, tx);
  let changed: string[] = [];
  if (event.type === "enrollment.changed") {
    const record = enrollmentFromEvent(event);
    const p = event.payload as { mentorshipKeyEpoch?: string; guideAssignedAt?: string };
    if (!record.deleted && await applyEnrollmentToRoom(tx, {
      enrollmentId: record.id, learnerId: record.learnerId, guideId: record.guideId, version: record.version,
      keyEpoch: p.mentorshipKeyEpoch ?? "", guideAssignedAt: p.guideAssignedAt ? new Date(p.guideAssignedAt) : null,
    })) changed = [record.id];
  } else if (event.type === "learner.changed") {
    const learner = learnerFromEvent(event);
    if (learner.erased || learner.role !== "guide") changed = await rotateRoomsOfFormerGuide(tx, learner.id);
  }
  return changed.length ? () => { for (const id of changed) publishMentorshipRealtimeKeys(id); } : undefined;
};
