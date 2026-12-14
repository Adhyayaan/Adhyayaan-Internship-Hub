import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, CheckCircle2, CircleDot, Clock } from 'lucide-react';
import type { Course, Enrollment, StudentProjectAssignment } from '@workspace/api-client-react';
import { formatHours, formatIndiaDate, progressOf } from '@/lib/app';
import { EmptyBlock, Segmented } from './parts';
import { addDays, daysBetween, heatmapWeeks, loggingStreak, moduleState, toDateKey, type ConceptStat, type LogPoint, type ModuleRowState } from './metrics';

/* ---------- Logging consistency heatmap ---------- */

const HEAT_STEPS = [
  { min: 0, max: 0, label: 'No log', className: 'bg-secondary' },
  { min: 0.01, max: 1, label: 'Under 1 h', className: 'bg-[#3a4aa8]/25' },
  { min: 1, max: 2, label: '1–2 h', className: 'bg-[#3a4aa8]/50' },
  { min: 2, max: 4, label: '2–4 h', className: 'bg-[#3a4aa8]/75' },
  { min: 4, max: Infinity, label: '4 h or more', className: 'bg-[#3a4aa8]' },
];
const heatClass = (h: number) => (h <= 0 ? HEAT_STEPS[0] : HEAT_STEPS.find((s, i) => i > 0 && h < s.max) ?? HEAT_STEPS[4]).className;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function ActivityHeatmap({ logs, today, weeks = 12 }: { logs: LogPoint[]; today: string; weeks?: number }) {
  const grid = useMemo(() => heatmapWeeks(logs, today, weeks), [logs, today, weeks]);
  const [hover, setHover] = useState<{ date: string; hours: number } | null>(null);
  const windowStart = addDays(today, -27);
  const recent = logs.filter((l) => l.date >= windowStart && l.date <= today);
  const activeDays = new Set(recent.map((l) => l.date)).size;
  const recentHours = recent.reduce((s, l) => s + l.hours, 0);
  const streak = loggingStreak(logs, today);
  const loggedDays = grid.flat().filter((c) => c.hours > 0).length;

  return (
    <div>
      <dl className="grid grid-cols-3 gap-2">
        {[
          ['Current streak', `${streak}`, streak === 1 ? 'day' : 'days', 'stat-streak'],
          ['Active days', `${activeDays}`, 'of last 28', 'stat-active-days'],
          ['Per active day', activeDays ? formatHours(Math.round((recentHours / activeDays) * 10) / 10) : '0', 'h, last 28', 'stat-hours-per-day'],
        ].map(([k, v, u, id]) => (
          <div key={k} className="min-w-0 rounded-lg bg-secondary/60 px-3 py-2" data-testid={id}>
            <dt className="truncate text-[11px] text-muted-foreground">{k}</dt>
            <dd className="font-display text-xl font-bold tabular-nums text-primary">{v} <span className="text-xs font-normal text-muted-foreground">{u}</span></dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex gap-1.5">
        <div className="grid shrink-0 gap-[3px] pr-0.5 text-[10px] leading-none text-muted-foreground" style={{ gridTemplateRows: 'repeat(7, 14px)' }} aria-hidden>
          {DAYS.map((d, i) => <span key={d} className="flex items-center">{i % 2 === 0 ? d : ''}</span>)}
        </div>
        <div className="grid min-w-0 flex-1 grid-flow-col gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`, gridTemplateRows: 'repeat(7, 14px)' }}
          role="img" aria-label={`Daily work logs over the last ${weeks} weeks: hours logged on ${loggedDays} days. Current streak ${streak} days.`} data-testid="heatmap-activity"
          onMouseLeave={() => setHover(null)}>
          {grid.flat().map((c) => (
            <span key={c.date} onMouseEnter={() => !c.future && setHover(c)} onClick={() => !c.future && setHover(c)}
              className={`h-full w-full rounded-[3px] ${c.future ? 'bg-transparent' : heatClass(c.hours)} ${c.date === today ? 'ring-1 ring-primary ring-offset-1 ring-offset-card' : ''}`} />
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums" aria-live="polite">{hover ? `${formatIndiaDate(hover.date, true)} · ${hover.hours ? `${formatHours(hover.hours)} h logged` : 'no log'}` : 'Point at a day to see its hours'}</span>
        <span className="inline-flex items-center gap-1" aria-hidden>Less{HEAT_STEPS.map((s) => <span key={s.label} title={s.label} className={`h-2.5 w-2.5 rounded-[3px] ${s.className}`} />)}More</span>
      </div>
    </div>
  );
}

/* ---------- Practice accuracy by concept ---------- */

export function ConceptList({ concepts, limit = 6 }: { concepts: ConceptStat[]; limit?: number }) {
  const shown = concepts.slice(0, limit);
  return (
    <ol className="space-y-3" data-testid="list-concepts">
      {shown.map((c) => (
        <li key={c.concept} className="min-w-0">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-foreground" title={c.concept}>{c.concept}</span>
            <span className="shrink-0 tabular-nums"><strong className="font-semibold text-primary">{c.percent}%</strong> <span className="text-xs text-muted-foreground">{c.correct}/{c.total}</span></span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${c.concept}: ${c.correct} of ${c.total} answers correct, ${c.percent}%`}>
            <div className={`h-full rounded-full ${c.percent < 50 ? 'bg-accent' : 'bg-[#3a4aa8]'}`} style={{ width: `${Math.max(c.percent, 2)}%` }} />
          </div>
        </li>
      ))}
      {concepts.length > limit && <li className="text-xs text-muted-foreground">+{concepts.length - limit} more concepts practised</li>}
    </ol>
  );
}

/* ---------- Module schedule table ---------- */

const stateMeta: Record<ModuleRowState, { label: string; className: string; Icon: typeof Clock }> = {
  done: { label: 'Done', className: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', Icon: CheckCircle2 },
  overdue: { label: 'Overdue', className: 'bg-accent/10 text-[hsl(12_70%_40%)]', Icon: AlertTriangle },
  current: { label: 'This window', className: 'bg-primary/10 text-primary', Icon: CircleDot },
  upcoming: { label: 'Scheduled', className: 'bg-secondary text-muted-foreground', Icon: Clock },
};

type ModuleFilter = 'all' | 'remaining' | 'overdue';
type SortKey = 'n' | 'hours' | 'end' | 'state';
const stateRank: Record<ModuleRowState, number> = { overdue: 0, current: 1, upcoming: 2, done: 3 };

export type ModuleRow = { id: string; n: number; title: string; hours: number; start: string; end: string; weeks: string; next: boolean; state: ModuleRowState };

/** One row per scheduled module, in pathway order. Shared by the table and the plan donut. */
export function moduleRows(e: Enrollment, today: string): ModuleRow[] {
  const titles = new Map(progressOf(e).mods.map((m) => [m.id, m.title]));
  const nextId = e.pacing.moduleSchedule.find((m) => !e.completedModules.includes(m.moduleId))?.moduleId;
  return e.pacing.moduleSchedule.map((m, i) => ({
    id: m.moduleId,
    n: i + 1,
    title: titles.get(m.moduleId) ?? `Module ${i + 1}`,
    hours: m.estimatedHours,
    start: toDateKey(m.startDate),
    end: toDateKey(m.endDate),
    weeks: m.startWeek === m.endWeek ? `Week ${m.startWeek}` : `Weeks ${m.startWeek}–${m.endWeek}`,
    next: m.moduleId === nextId,
    state: moduleState(e.completedModules.includes(m.moduleId), toDateKey(m.startDate), toDateKey(m.endDate), today),
  }));
}

function SortHeader({ k, sort, onSort, children, align = 'left', className = '' }: { k: SortKey; sort: { key: SortKey; dir: 1 | -1 }; onSort: (k: SortKey) => void; children: string; align?: 'left' | 'right'; className?: string }) {
  const on = sort.key === k;
  const Icon = on ? (sort.dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th scope="col" aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className={`py-2 pr-3 font-medium ${align === 'right' ? 'text-right' : 'text-left'} ${className}`}>
      <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-1 rounded hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'text-primary' : ''}`} data-testid={`sort-modules-${k}`}>
        {children}<Icon aria-hidden className={`h-3 w-3 ${on ? '' : 'opacity-40'}`} />
      </button>
    </th>
  );
}

export function ModuleScheduleTable({ rows }: { rows: ModuleRow[] }) {
  const [filter, setFilter] = useState<ModuleFilter>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'n', dir: 1 });
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'hours' ? -1 : 1 }));
  const counts = { all: rows.length, remaining: rows.filter((r) => r.state !== 'done').length, overdue: rows.filter((r) => r.state === 'overdue').length };
  const maxHours = Math.max(1, ...rows.map((r) => r.hours));
  const totalHours = rows.reduce((s, r) => s + r.hours, 0);
  const shown = rows
    .filter((r) => filter === 'all' || (filter === 'remaining' ? r.state !== 'done' : r.state === 'overdue'))
    .sort((a, b) => {
      const v = sort.key === 'n' ? a.n - b.n : sort.key === 'hours' ? a.hours - b.hours : sort.key === 'end' ? a.end.localeCompare(b.end) : stateRank[a.state] - stateRank[b.state];
      return (v || a.n - b.n) * sort.dir;
    });

  if (!rows.length) return <EmptyBlock>This pathway has no module schedule yet.</EmptyBlock>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented<ModuleFilter> value={filter} onChange={setFilter} label="Filter modules" testId="filter-modules" options={[
          { value: 'all', label: `All ${counts.all}` }, { value: 'remaining', label: `Remaining ${counts.remaining}` }, { value: 'overdue', label: `Overdue ${counts.overdue}` },
        ]} />
        <p className="text-xs tabular-nums text-muted-foreground">{formatHours(Math.round(totalHours))} h planned in total</p>
      </div>
      {shown.length === 0 ? <EmptyBlock>{filter === 'overdue' ? 'No overdue modules.' : 'Every module is done.'}</EmptyBlock> : (
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="region" aria-label="Module schedule" tabIndex={0}>
          <table className="w-full text-sm sm:min-w-[600px]" data-testid="table-modules">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <SortHeader k="n" sort={sort} onSort={onSort}>#</SortHeader>
                <th scope="col" className="py-2 pr-3 text-left font-medium">Module</th>
                <SortHeader k="hours" sort={sort} onSort={onSort} align="right">Planned</SortHeader>
                <th scope="col" className="hidden w-24 py-2 pr-3 text-left font-medium sm:table-cell">Share of plan</th>
                <SortHeader k="end" sort={sort} onSort={onSort} className="hidden sm:table-cell">Window</SortHeader>
                <SortHeader k="state" sort={sort} onSort={onSort}>Status</SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const meta = stateMeta[r.state];
                const share = totalHours ? Math.round((r.hours / totalHours) * 100) : 0;
                return (
                  <tr key={r.id} className={`border-b border-border/60 last:border-0 ${r.next ? 'bg-primary/[.03]' : ''}`} data-testid={`row-module-${r.n}`}>
                    <td className="w-10 py-2.5 pr-2 tabular-nums text-muted-foreground">{r.n}</td>
                    <td className="max-w-[9rem] py-2.5 pr-3 sm:max-w-[15rem]">
                      <span className={`block truncate ${r.state === 'done' ? 'text-muted-foreground' : 'text-foreground'}`} title={r.title}>{r.title}</span>
                      <span className="block text-[11px] tabular-nums text-muted-foreground sm:hidden">{r.weeks} · ends {formatIndiaDate(r.end)}</span>
                      {r.next && <span className="text-[11px] font-semibold text-accent">Up next</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatHours(r.hours)} h</td>
                    <td className="hidden py-2.5 pr-3 sm:table-cell">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-secondary" aria-hidden><div className={`h-full rounded-full ${r.state === 'done' ? 'bg-[#3a4aa8]' : 'bg-[#3a4aa8]/40'}`} style={{ width: `${(r.hours / maxHours) * 100}%` }} /></div>
                        <span className="text-xs tabular-nums text-muted-foreground">{share}%</span>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap py-2.5 pr-3 text-xs tabular-nums text-muted-foreground sm:table-cell"><span className="text-foreground">{r.weeks}</span> · {formatIndiaDate(r.start)} – {formatIndiaDate(r.end)}</td>
                    <td className="py-2.5">
                      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold ${meta.className}`}><meta.Icon aria-hidden className="h-3.5 w-3.5" />{meta.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


/* ---------- Guide-assigned projects ---------- */

export function AssignmentList({ items, today, showCourse }: { items: StudentProjectAssignment[]; today: string; showCourse: boolean }) {
  const sorted = [...items].sort((a, b) => {
    const open = (x: StudentProjectAssignment) => (x.latestSubmission ? 1 : 0);
    return open(a) - open(b) || (toDateKey(a.dueAt) || '9999').localeCompare(toDateKey(b.dueAt) || '9999');
  });
  return (
    <ul className="divide-y divide-border/70" data-testid="list-assignments">
      {sorted.slice(0, 5).map((a) => {
        const due = toDateKey(a.dueAt);
        const left = due ? daysBetween(today, due) : null;
        const submitted = !!a.latestSubmission;
        const overdue = !submitted && left !== null && left < 0;
        const status = submitted
          ? { text: a.latestSubmission!.version > 1 ? `Submitted v${a.latestSubmission!.version}` : 'Submitted', className: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', Icon: CheckCircle2 }
          : overdue ? { text: 'Overdue', className: 'bg-accent/10 text-[hsl(12_70%_40%)]', Icon: AlertTriangle }
            : { text: 'To do', className: 'bg-secondary text-muted-foreground', Icon: Clock };
        return (
          <li key={a.targetId} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0" data-testid={`row-assignment-${a.targetId}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground" title={a.title}>{a.title}</p>
              <p className="truncate text-xs tabular-nums text-muted-foreground">
                {showCourse && <>{a.courseTitle} · </>}
                {due ? (left === null ? `Due ${formatIndiaDate(due)}` : left === 0 ? 'Due today' : left > 0 ? `Due in ${left} ${left === 1 ? 'day' : 'days'} · ${formatIndiaDate(due)}` : `Was due ${formatIndiaDate(due)}`) : 'No due date'}
              </p>
            </div>
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold ${status.className}`}><status.Icon aria-hidden className="h-3.5 w-3.5" />{status.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Compact recommendations ---------- */

/** `fill`: rows share the parent's spare height evenly (for an equal-height card). */
export function RecommendationList({ courses, limit, fill = false }: { courses: Course[]; limit?: number; fill?: boolean }) {
  return (
    <ul className={`divide-y divide-border/70 ${fill ? 'flex flex-1 flex-col' : ''}`}>
      {courses.slice(0, limit).map((c) => (
        <li key={c.id} className={fill ? 'flex flex-1' : undefined}>
          <Link href={`/courses/${c.id}`} className="group flex min-w-0 flex-1 items-center gap-3 rounded-md py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`card-course-${c.id}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground group-hover:text-primary">{c.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{c.category} · {c.hours} h · {c.mode}</span>
            </span>
            <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
