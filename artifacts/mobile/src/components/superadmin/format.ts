// Pure helpers for the superadmin screens (ports of the web's superadmin/parts and enrolment helpers).

export const DAY = 86_400_000;
export const QUIET_DAYS = 14;

export const num = (n: number) => n.toLocaleString('en-IN');

/** Whole-number percentage of a whole, 0 when the whole is empty. */
export const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

const ROLE_LABEL: Record<string, string> = { student: 'Student', admin: 'Admin', guide: 'Guide', superadmin: 'Superadmin' };
export const roleLabel = (role: string) => ROLE_LABEL[role] ?? role;

/**
 * Days a course has been quiet, or null. Mirrors the server's rule: active, enrolled more than 14 days ago,
 * and no logbook entry in the last 14 days (or ever, counted from enrolment). `lastLogDate` is YYYY-MM-DD.
 */
export function quietDays(course: { status: string; createdAt: string; lastLogDate: string | null }, now = Date.now()): number | null {
  if (course.status === 'completed') return null;
  const enrolled = new Date(course.createdAt).getTime();
  if (now - enrolled < QUIET_DAYS * DAY) return null;
  const since = course.lastLogDate ? new Date(`${course.lastLogDate}T00:00:00`).getTime() : enrolled;
  const days = Math.floor((now - since) / DAY);
  return days >= QUIET_DAYS ? days : null;
}

export function lastLogText(lastLogDate: string | null, now = Date.now()) {
  if (!lastLogDate) return 'No logbook entry yet';
  const days = Math.floor((now - new Date(`${lastLogDate}T00:00:00`).getTime()) / DAY);
  return `Last logbook ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`;
}
