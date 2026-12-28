import { and, eq } from "drizzle-orm";
import { communicationLearnerDirectory, db } from "@workspace/db";
import { logger } from "../logger";
import { notifyUsers } from "./notifications";
import { nudgeDay, nudgeFor } from "./engagement-nudge-rules";

/**
 * Daily nudge inviting every student back to the app: stored in their notification list and pushed to their phones.
 * At most one a day per student: the store keeps each (recipient, dedupe key) once, so the 30-minute sweep,
 * restarts and a second process all add nothing after the first send.
 * ENGAGEMENT_NUDGES=off pauses it. Production only: a local server pointed at a shared database must not message real learners.
 */
export async function sendEngagementNudges(now: Date): Promise<number> {
  const day = nudgeDay(now);
  if (!day || process.env.NODE_ENV !== "production" || process.env.ENGAGEMENT_NUDGES === "off") return 0;
  const students = await db.select({ id: communicationLearnerDirectory.id, name: communicationLearnerDirectory.name })
    .from(communicationLearnerDirectory)
    .where(and(eq(communicationLearnerDirectory.role, "student"), eq(communicationLearnerDirectory.erased, false)));
  const created = await notifyUsers(students.map(({ id, name }) => ({
    recipientId: id, type: "app_nudge", ...nudgeFor(day, name), dedupeKey: `nudge:${day}`,
  })));
  if (created) logger.info({ day, students: students.length, created }, "Daily app nudges sent");
  return created;
}
