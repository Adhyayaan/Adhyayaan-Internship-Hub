// Deadlines come from the native picker (ui/PickerField) as YYYY-MM-DD; these turn them into what the API stores.
/** A real calendar date typed as YYYY-MM-DD. */
export function validDateKey(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d!));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
}
/** End of that day in India, as the web sends a project deadline. */
export const deadlineIso = (key: string) => new Date(`${key}T23:59:59+05:30`).toISOString();
/** A stored deadline back as YYYY-MM-DD in India time. */
export function dateForInput(value: string | Date | null | undefined) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
