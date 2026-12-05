import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Moon, Sun, Sunrise, X } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * Picks a session start as a local "YYYY-MM-DDTHH:mm" string (the same value a
 * datetime-local input gives): a strip of the next seven days, a calendar for later
 * dates, and 30-minute slots from 7 am to 10 pm. Past slots today are disabled.
 */

const SLOT_MINUTES = 30;
const FIRST_SLOT = 7 * 60;
const LAST_SLOT = 22 * 60;
const STRIP_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y!, m! - 1, d!); };
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d: Date, n: number) => { const next = new Date(d); next.setDate(d.getDate() + n); return next; };
const slotLabel = (minutes: number) => new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60)
  .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const timeKey = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

const SLOTS = Array.from({ length: (LAST_SLOT - FIRST_SLOT) / SLOT_MINUTES + 1 }, (_, i) => FIRST_SLOT + i * SLOT_MINUTES);
const PERIODS = [
  { label: 'Morning', icon: Sunrise, from: 0, to: 12 * 60 },
  { label: 'Afternoon', icon: Sun, from: 12 * 60, to: 17 * 60 },
  { label: 'Evening', icon: Moon, from: 17 * 60, to: 24 * 60 },
] as const;

/** The day to show first: today while bookable slots remain, else tomorrow. */
function firstBookableDay() {
  const now = new Date();
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  return minutesNow < LAST_SLOT ? startOfToday() : addDays(startOfToday(), 1);
}

export function SessionTimePicker({ value, onChange, durationMinutes, optional = false, invalid = false }: {
  value: string;
  onChange: (value: string) => void;
  /** Shows the end time in the summary when the length is known. */
  durationMinutes?: number;
  /** Adds a clear button for forms where the time is optional. */
  optional?: boolean;
  invalid?: boolean;
}) {
  const [day, setDay] = useState(() => (value ? value.slice(0, 10) : dateKey(firstBookableDay())));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const selectedTime = value && value.slice(0, 10) === day ? value.slice(11, 16) : '';
  // Re-render each minute so slots that pass while the dialog is open become unavailable.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(id); }, []);

  // A value set from outside (a reset, or a retry) moves the picker to its day.
  useEffect(() => { if (value) setDay(value.slice(0, 10)); }, [value]);

  const today = startOfToday();
  const strip = useMemo(() => Array.from({ length: STRIP_DAYS }, (_, i) => addDays(today, i)), [today.getTime()]);
  const dayInStrip = strip.some((d) => dateKey(d) === day);
  const isToday = day === dateKey(today);
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const isPast = (minutes: number) => isToday && minutes <= minutesNow;

  function chooseDay(key: string) {
    setDay(key);
    // Keep the chosen time on the new day when it is still in the future there.
    const time = value ? value.slice(11, 16) : '';
    if (!time) return;
    const [h, m] = time.split(':').map(Number);
    const stillValid = key !== dateKey(today) || h! * 60 + m! > minutesNow;
    onChange(stillValid ? `${key}T${time}` : '');
  }

  const start = value ? new Date(value) : null;
  const end = start && durationMinutes ? new Date(start.getTime() + durationMinutes * 60_000) : null;
  const fmtTime = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  const tile = (selected: boolean) => `flex min-h-[4.25rem] min-w-[3.6rem] flex-1 basis-0 snap-start flex-col items-center justify-center rounded-2xl border text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected
    ? 'border-[hsl(var(--ledger))] bg-[hsl(var(--ledger))] text-primary-foreground shadow-sm'
    : 'border-border bg-card text-foreground hover:border-[hsl(var(--ledger))]/50'}`;

  return (
    <div className={`rounded-2xl border bg-background/60 p-3 sm:p-4 ${invalid ? 'border-destructive/60' : 'border-border'}`} data-testid="session-time-picker">
      <div role="radiogroup" aria-label="Session date" className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
        {strip.map((d, i) => {
          const key = dateKey(d);
          const fullyPast = i === 0 && minutesNow >= LAST_SLOT;
          return (
            <button key={key} type="button" role="radio" aria-checked={day === key} disabled={fullyPast} onClick={() => chooseDay(key)}
              className={`${tile(day === key)} disabled:cursor-not-allowed disabled:opacity-40`} data-testid={`day-${key}`}>
              <span className={`text-[10px] font-bold uppercase tracking-wide ${day === key ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>
                {i === 0 ? 'Today' : i === 1 ? 'Tmrw' : d.toLocaleDateString('en-IN', { weekday: 'short' })}
              </span>
              <span className="font-display text-xl font-black leading-tight">{d.getDate()}</span>
              <span className={`text-[10px] font-semibold ${day === key ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
            </button>
          );
        })}
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild>
            <button type="button" role="radio" aria-checked={!dayInStrip} aria-label="Choose a later date" className={tile(!dayInStrip)} data-testid="button-more-dates">
              {dayInStrip
                ? <><CalendarDays className="h-5 w-5 text-[hsl(var(--ledger))]" /><span className="mt-1 text-[10px] font-bold text-primary">More dates</span></>
                : <><span className="text-[10px] font-bold uppercase tracking-wide text-primary-foreground/85">{fromKey(day).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                  <span className="font-display text-xl font-black leading-tight">{fromKey(day).getDate()}</span>
                  <span className="text-[10px] font-semibold text-primary-foreground/85">{fromKey(day).toLocaleDateString('en-IN', { month: 'short' })}</span></>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto rounded-2xl p-0">
            <Calendar
              mode="single"
              required
              selected={fromKey(day)}
              defaultMonth={fromKey(day)}
              onSelect={(d) => { if (d) { chooseDay(dateKey(d)); setCalendarOpen(false); } }}
              disabled={[{ before: today }, { after: addDays(today, 365) }]}
              startMonth={today}
              endMonth={addDays(today, 365)}
              weekStartsOn={1}
              className="rounded-2xl [--cell-size:2.25rem]"
              classNames={{ today: 'rounded-md [&_button]:font-bold [&_button]:text-accent' }}
            />
          </PopoverContent>
        </Popover>
      </div>

      <div className="mt-3 space-y-3" role="radiogroup" aria-label="Session start time">
        {PERIODS.map(({ label, icon: Icon, from, to }) => {
          const slots = SLOTS.filter((minutes) => minutes >= from && minutes < to);
          if (slots.every(isPast)) return null;
          return (
            <div key={label}>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</p>
              <div className="grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-4 sm:grid-cols-6">
                {slots.map((minutes) => {
                  const key = timeKey(minutes);
                  const selected = selectedTime === key;
                  return (
                    <button key={key} type="button" role="radio" aria-checked={selected} disabled={isPast(minutes)} onClick={() => onChange(`${day}T${key}`)}
                      className={`h-9 rounded-xl border text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 ${selected
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-border bg-card text-foreground hover:border-primary/40'}`}
                      data-testid={`slot-${key}`}>
                      {slotLabel(minutes)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex min-h-9 flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-sm" aria-live="polite" data-testid="text-session-summary">
          {start && !Number.isNaN(start.getTime())
            ? <><span className="font-bold text-primary">{start.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
              <span className="text-muted-foreground"> · {fmtTime(start)}{end ? ` – ${fmtTime(end)}` : ''}</span></>
            : <span className="text-muted-foreground">{optional ? 'No time set. Choose a slot to add one.' : 'Choose a day and a start time.'}</span>}
        </p>
        {optional && value && (
          <button type="button" onClick={() => onChange('')} className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-clear-time">
            <X className="h-3.5 w-3.5" />Clear
          </button>
        )}
      </div>
    </div>
  );
}
