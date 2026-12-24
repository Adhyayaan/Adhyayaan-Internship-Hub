import { sendLogNoteDigests } from "./logbook-note-digest";
import { startReminderSweep } from "./reminder-sweep";

/**
 * Communication's scheduled work: the guide-notes daily email. Reminders about other services' records are
 * swept by their owners (learning-reminders, projects-reminders, identity/assessment-reminders, jobhunt-reminders)
 * and arrive as notification.requested events.
 */
export const runNotificationSweep = (now = new Date()) => sendLogNoteDigests(now);

export function startNotificationScheduler() {
  return startReminderSweep("notification-sweep", runNotificationSweep);
}
