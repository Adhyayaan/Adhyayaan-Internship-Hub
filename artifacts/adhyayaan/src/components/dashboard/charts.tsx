import { useMemo } from 'react';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTip } from '@/components/guide/insights';
import { formatHours, formatIndiaDate } from '@/lib/app';
import { CHART, LegendKey, boxSwatch, lineSwatch } from './parts';
import { periodBuckets, type LogPoint, type ModuleRowState, type PacePoint, type Period, type PlanSlice } from './metrics';

const axisTick = { fill: CHART.ink, fontSize: 11 };
const shortDate = (key: string) => formatIndiaDate(key);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Primary chart: cumulative logged hours against the required pace for the whole pathway. */
export function PaceChart({ points, today, totalHours, courseTitle, period }: { points: PacePoint[]; today: string; totalHours: number; courseTitle: string; period?: Period }) {
  const nowPoint = points.find((p) => p.date === today) ?? [...points].reverse().find((p) => p.actual !== null);
  const ticks = useMemo(() => points.filter((_, i) => i % 7 === 0).map((p) => p.date), [points]);
  const rangeStart = period && period.key !== 'all' && points.length && period.from > points[0].date ? period.from : null;
  const summary = nowPoint && nowPoint.actual !== null
    ? `${courseTitle}: ${formatHours(nowPoint.actual)} hours logged by ${shortDate(nowPoint.date)}; the required pace for that day is ${formatHours(nowPoint.required)} hours of ${totalHours}.`
    : `${courseTitle}: required pace from 0 to ${totalHours} hours.`;
  return (
    <div>
      <LegendKey items={[
        { label: 'Logged hours', swatch: lineSwatch(CHART.navy) },
        { label: 'Required pace', swatch: lineSwatch(CHART.teal, true) },
        ...(rangeStart ? [{ label: 'Range start', swatch: lineSwatch('hsl(var(--primary) / .35)', true) }] : []),
      ]} />
      <div className="mt-3 h-[260px] w-full sm:h-[320px] lg:h-[388px]" role="img" aria-label={summary} data-testid="chart-pace">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <defs>
              <linearGradient id="pace-actual" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART.navy} stopOpacity={0.16} />
                <stop offset="100%" stopColor={CHART.navy} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="date" ticks={ticks} tickFormatter={shortDate} tick={axisTick} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis domain={[0, totalHours]} tick={axisTick} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => `${v}h`} />
            {rangeStart && <ReferenceLine x={rangeStart} stroke="hsl(var(--primary) / .35)" strokeDasharray="2 3" label={{ value: 'Range start', position: 'insideTopLeft', fill: CHART.ink, fontSize: 11 }} />}
            <ReferenceLine x={today} stroke={CHART.ink} strokeDasharray="2 3" label={{ value: 'Today', position: 'insideTopRight', fill: CHART.ink, fontSize: 11 }} />
            <Tooltip cursor={{ stroke: CHART.ink, strokeWidth: 1 }} content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as PacePoint | undefined) : undefined;
              if (!p) return null;
              const gap = p.actual === null ? null : r1(p.actual - p.required);
              return (
                <ChartTip>
                  <p className="font-semibold text-primary">{formatIndiaDate(p.date, true)}</p>
                  {p.actual !== null && <p className="tabular-nums">Logged: <strong>{formatHours(p.actual)} h</strong></p>}
                  <p className="tabular-nums">Required: {formatHours(p.required)} h</p>
                  {gap !== null && <p className="tabular-nums text-muted-foreground">{gap >= 0 ? `${formatHours(gap)} h ahead of pace` : `${formatHours(-gap)} h behind pace`}</p>}
                </ChartTip>
              );
            }} />
            <Line type="linear" dataKey="required" stroke={CHART.teal} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
            <Area type="monotone" dataKey="actual" stroke={CHART.navy} strokeWidth={2} fill="url(#pace-actual)" connectNulls={false} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'hsl(var(--card))' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Hours per day (short ranges) or per rolling week (long ranges) for the header's period, stacked by pathway, against the plan. */
export function PeriodHoursChart({ logs, period, focusId, planPerDay, hasOthers }: { logs: LogPoint[]; period: Period; focusId: string; planPerDay: number; hasOthers: boolean }) {
  const { unit, buckets } = useMemo(() => periodBuckets(logs, period, focusId), [logs, period, focusId]);
  const plan = r1(unit === 'day' ? planPerDay : planPerDay * 7);
  const data = buckets.map((b) => ({ ...b, label: shortDate(b.start) }));
  const total = data.reduce((s, b) => s + b.focus + b.other, 0);
  const max = Math.max(plan, ...data.map((b) => b.focus + b.other));
  return (
    <div>
      <LegendKey items={[
        { label: 'This pathway', swatch: boxSwatch('bg-[#3a4aa8]') },
        ...(hasOthers ? [{ label: 'Other pathways', swatch: boxSwatch('bg-[hsl(var(--muted-foreground)/.35)]') }] : []),
        { label: `Plan ${formatHours(plan)} h/${unit}`, swatch: lineSwatch(CHART.teal, true) },
      ]} />
      <div className="mt-3 h-[220px] w-full" role="img" data-testid="chart-period-hours"
        aria-label={`Hours logged per ${unit}: ${data.map((b) => `${b.label} ${formatHours(b.focus + b.other)} hours`).join('; ')}. Plan ${formatHours(plan)} hours a ${unit}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -16 }} barCategoryGap={unit === 'day' && data.length > 14 ? '12%' : '22%'}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
            <YAxis domain={[0, Math.ceil(max)]} allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => `${v}h`} />
            <Tooltip cursor={{ fill: 'hsl(var(--secondary) / .6)' }} content={({ active, payload }) => {
              const b = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
              return b ? (
                <ChartTip>
                  <p className="font-semibold text-primary">{unit === 'day' ? formatIndiaDate(b.start, true) : `${formatIndiaDate(b.start)} – ${formatIndiaDate(b.end)}`}</p>
                  <p className="tabular-nums">This pathway: <strong>{formatHours(b.focus)} h</strong></p>
                  {hasOthers && <p className="tabular-nums">Other pathways: {formatHours(b.other)} h</p>}
                  <p className="tabular-nums text-muted-foreground">Plan: {formatHours(plan)} h</p>
                </ChartTip>
              ) : null;
            }} />
            <ReferenceLine y={plan} stroke={CHART.teal} strokeWidth={2} strokeDasharray="5 4" ifOverflow="extendDomain" />
            <Bar dataKey="focus" stackId="h" fill={CHART.navy} maxBarSize={28} isAnimationActive={false} radius={hasOthers ? [0, 0, 0, 0] : [3, 3, 0, 0]} />
            {hasOthers && <Bar dataKey="other" stackId="h" fill="hsl(var(--muted-foreground) / .35)" maxBarSize={28} radius={[3, 3, 0, 0]} isAnimationActive={false} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {total === 0 && <p className="mt-2 text-center text-xs text-muted-foreground">No hours logged in this period.</p>}
    </div>
  );
}

export const PLAN_STATE: Record<ModuleRowState, { label: string; color: string; swatch: string }> = {
  done: { label: 'Done', color: CHART.navy, swatch: 'bg-[#3a4aa8]' },
  current: { label: 'This window', color: CHART.teal, swatch: 'bg-[#009486]' },
  overdue: { label: 'Overdue', color: CHART.coral, swatch: 'bg-[#e5532e]' },
  upcoming: { label: 'Scheduled', color: 'hsl(var(--muted-foreground) / .3)', swatch: 'bg-[hsl(var(--muted-foreground)/.3)]' },
};

/** Donut: how the pathway's planned hours split by module status. */
export function PlanDonut({ slices, totalHours }: { slices: PlanSlice[]; totalHours: number }) {
  const done = slices.find((s) => s.state === 'done')?.hours ?? 0;
  const pct = (h: number) => (totalHours ? Math.round((h / totalHours) * 100) : 0);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-4" data-testid="chart-plan-donut">
      <div className="relative h-32 w-32 shrink-0" role="img" aria-label={`Planned hours by module status: ${slices.map((s) => `${PLAN_STATE[s.state].label} ${formatHours(s.hours)} hours`).join('; ')}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="hours" nameKey="state" innerRadius="70%" outerRadius="100%" paddingAngle={slices.length > 1 ? 2 : 0} stroke="hsl(var(--card))" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
              {slices.map((s) => <Cell key={s.state} fill={PLAN_STATE[s.state].color} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => {
              const s = active ? (payload?.[0]?.payload as PlanSlice | undefined) : undefined;
              return s ? <ChartTip><p className="font-semibold text-primary">{PLAN_STATE[s.state].label}</p><p className="tabular-nums">{formatHours(s.hours)} h · {pct(s.hours)}% of plan</p></ChartTip> : null;
            }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div><p className="font-display text-xl font-bold tabular-nums text-primary">{pct(done)}%</p><p className="text-[11px] text-muted-foreground">of plan done</p></div>
        </div>
      </div>
      <ul className="min-w-[10rem] flex-1 space-y-2 text-sm">
        {slices.map((s) => (
          <li key={s.state} className="flex items-center justify-between gap-3">
            <span className="inline-flex min-w-0 items-center gap-2 whitespace-nowrap text-muted-foreground"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-sm ${PLAN_STATE[s.state].swatch}`} />{PLAN_STATE[s.state].label}</span>
            <span className="shrink-0 tabular-nums"><strong className="font-semibold text-foreground">{formatHours(s.hours)} h</strong> <span className="text-xs text-muted-foreground">{pct(s.hours)}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
