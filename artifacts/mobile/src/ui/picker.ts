// Values the native picker reads and writes: a date as YYYY-MM-DD and a time as HH:MM, in the phone's own calendar.
const pad = (n: number) => String(n).padStart(2, '0');
export const dateKeyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const clockOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** The Date the picker opens on: the stored value, or now when it is empty or unreadable. */
export function pickerDate(mode: 'date' | 'time', value: string, now = new Date()) {
  const d = new Date(now);
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const time = /^(\d{2}):(\d{2})$/.exec(value);
  if (mode === 'date' && date) d.setFullYear(Number(date[1]), Number(date[2]) - 1, Number(date[3]));
  if (mode === 'time' && time) d.setHours(Number(time[1]), Number(time[2]), 0, 0);
  return d;
}
/** How a value reads on the field: "27 Dec" this year, "3 Jan 2027" otherwise, or "2:30 pm". Short, so it fits half a row. */
export function pickerLabel(mode: 'date' | 'time', value: string, now = new Date()) {
  if (!value) return '';
  const d = pickerDate(mode, value, now);
  return mode === 'date'
    ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
    : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}
