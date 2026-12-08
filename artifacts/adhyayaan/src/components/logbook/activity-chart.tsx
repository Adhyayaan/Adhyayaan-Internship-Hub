import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fmtHours, maxWeekOffset, weekDays, type JournalLog } from './journal';

const dayLabel = (key: string, opts: Intl.DateTimeFormatOptions) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', opts);

/**
 * Compact Monday–Sunday bar chart of logged hours. Values are summed from the learner's own
 * entries; days after today are shown as upcoming, never as zero.
 */
export function LearningActivityChart({ logs, today }: { logs: JournalLog[]; today: string }) {
  const [offset, setOffset] = useState(0);
  const [ready, setReady] = useState(false);
  const maxOffset = useMemo(() => maxWeekOffset(logs, today), [logs, today]);
  const days = useMemo(() => weekDays(logs, today, Math.min(offset, maxOffset)), [logs, today, offset, maxOffset]);
  const total = Math.round(days.reduce((s, d) => s + d.hours, 0) * 100) / 100;
  const peak = Math.max(...days.map((d) => d.hours));
  const scaleMax = Math.max(4, Math.ceil(peak));

  // Bars grow from the baseline once, on first paint; later changes transition from their previous height.
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const range = `${dayLabel(days[0].date, { day: 'numeric', month: 'short' })} – ${dayLabel(days[6].date, { day: 'numeric', month: 'short' })}`;
  const title = offset === 0 ? 'This week' : offset === 1 ? 'Last week' : `Week of ${dayLabel(days[0].date, { day: 'numeric', month: 'short' })}`;

  return (
    <section className="rounded-[15px] border border-[#E2DFD5] bg-white p-4 sm:p-5" aria-labelledby="lj-chart-title" data-testid="logbook-activity-chart">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id="lj-chart-title" className="text-[15px] font-bold text-primary">{title}</h2>
          <p className="text-xs tabular-nums text-[#777487]">{range}</p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-right text-xs text-[#777487]"><strong className="block text-xl font-extrabold leading-none tabular-nums text-primary" data-testid="text-week-hours">{fmtHours(total)}h</strong>logged this week</p>
          <div className="flex gap-1">
            <button type="button" onClick={() => setOffset((o) => Math.min(maxOffset, o + 1))} disabled={offset >= maxOffset} aria-label="Previous week"
              className="grid h-9 w-9 place-items-center rounded-lg border border-[#E2DFD5] text-primary transition-colors hover:bg-[#E9EBF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35 disabled:hover:bg-transparent" data-testid="button-week-prev">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" onClick={() => setOffset((o) => Math.max(0, o - 1))} disabled={offset === 0} aria-label="Next week"
              className="grid h-9 w-9 place-items-center rounded-lg border border-[#E2DFD5] text-primary transition-colors hover:bg-[#E9EBF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35 disabled:hover:bg-transparent" data-testid="button-week-next">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1.5 sm:gap-2.5" aria-hidden>
        {days.map((d, i) => {
          const isToday = d.date === today;
          const tip = `${dayLabel(d.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${d.state === 'future' ? 'upcoming' : `${fmtHours(d.hours)} h`}`;
          return (
            <div key={d.date} className="lj-bar-col group relative flex min-w-0 flex-col items-center">
              <span className={`lj-tip pointer-events-none absolute -top-1 z-10 -translate-y-full ${i < 2 ? 'left-0' : i > 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'} whitespace-nowrap rounded-md bg-[#20245E] px-2 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100`}>{tip}</span>
              <span className={`mb-1 h-4 text-[11px] font-semibold tabular-nums ${d.state === 'logged' ? 'text-primary' : 'text-transparent'}`}>{d.state === 'logged' ? fmtHours(d.hours) : '0'}</span>
              <div className="relative flex h-[76px] w-full max-w-[34px] items-end">
                {d.state === 'future' ? (
                  <span className="block h-full w-full rounded-t-[5px] border border-dashed border-[#D9D6CC]" />
                ) : (
                  <>
                    <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#E2DFD5]" />
                    <span className={`lj-bar relative block h-full w-full origin-bottom rounded-t-[5px] ${isToday ? 'bg-[#FFB84D]' : 'bg-[#3a4aa8]'}`}
                      style={{ transform: `scaleY(${ready ? d.hours / scaleMax : 0})` }} />
                  </>
                )}
              </div>
              <span className={`mt-1.5 text-[11px] tabular-nums ${isToday ? 'font-bold text-primary' : 'text-[#777487]'}`}>{dayLabel(d.date, { weekday: 'narrow' })}</span>
              <span className={`text-[10.5px] tabular-nums ${isToday ? 'font-bold text-primary' : 'text-[#9A97A6]'}`}>{dayLabel(d.date, { day: 'numeric' })}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#777487]" aria-hidden>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#3a4aa8]" />Hours logged</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#FFB84D]" />Today</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-[#B9B5A8]" />Upcoming</span>
      </p>

      <table className="sr-only">
        <caption>Hours logged each day, {range}</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Hours</th></tr></thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}><th scope="row">{dayLabel(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</th><td>{d.state === 'future' ? 'Upcoming' : `${fmtHours(d.hours)} hours`}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
