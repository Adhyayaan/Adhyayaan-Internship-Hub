import { sendLogNoteDigests } from "./logbook-note-digest";
import { sendEngagementNudges } from "./communication/engagement-nudges";
import { startReminderSweep } from "./reminder-sweep";

/**
 * Communication's scheduled work: the guide-notes daily email and the daily app nudge for students. Reminders about other services' records are
 * swept by their owners (learning-reminders, projects-reminders, identity/assessment-reminders, jobhunt-reminders)
 * and arrive as notification.requested events.
 */
export const runNotificationSweep = async (now = new Date()) => {
  // One failing does not stop the other.
  const [digests, nudges] = await Promise.allSettled([sendLogNoteDigests(now), sendEngagementNudges(now)]);
  for (const result of [digests, nudges]) if (result.status === "rejected") throw result.reason;
};

export function startNotificationScheduler() {
  return startReminderSweep("notification-sweep", runNotificationSweep);
}
