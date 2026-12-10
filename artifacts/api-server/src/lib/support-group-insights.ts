/**
 * Summaries shown on each course group card: recent activity, shared files and what is coming up.
 * Pure, so they can be tested without the database. Every figure is counted from the group's own messages.
 */

/** Days of activity shown on the card, and compared with the same number of days before. */
export const ACTIVITY_DAYS = 14;

export type FileKind = "documents" | "datasets" | "images" | "audio";

/** Which shelf an uploaded file belongs on, from its content type. */
export function fileKind(contentType: string): FileKind {
  const type = contentType.toLowerCase().split(";")[0]!.trim();
  if (type.startsWith("image/")) return "images";
  if (type.startsWith("audio/")) return "audio";
  if (type === "text/csv" || type.includes("spreadsheetml") || type === "application/vnd.ms-excel") return "datasets";
  return "documents";
}

export function countFiles(contentTypes: string[]) {
  const files: Record<FileKind, number> = { documents: 0, datasets: 0, images: 0, audio: 0 };
  for (const type of contentTypes) files[fileKind(type)]++;
  return files;
}

/**
 * Daily message counts for the last ACTIVITY_DAYS days, oldest first, plus the total for the ACTIVITY_DAYS before.
 * `ages` are rows of (whole days since the message was sent, messages that day): 0 is the last 24 hours.
 */
export function activityByDay(ages: { age: number; total: number }[]) {
  const activity = Array.from({ length: ACTIVITY_DAYS }, () => 0);
  let previousActivityTotal = 0;
  for (const { age, total } of ages) {
    if (age >= 0 && age < ACTIVITY_DAYS) activity[ACTIVITY_DAYS - 1 - age]! += total;
    else if (age >= ACTIVITY_DAYS && age < ACTIVITY_DAYS * 2) previousActivityTotal += total;
  }
  return { activity, previousActivityTotal };
}

/** Distinct names of the most recent senders, newest first, for the avatar stack. */
export function recentSenders(names: string[], limit = 3) {
  return [...new Set(names.filter((name) => name.trim()))].slice(0, limit);
}
