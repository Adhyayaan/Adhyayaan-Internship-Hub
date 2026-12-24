import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams, useSearch } from 'wouter';
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, Bot, Cpu, Gauge, History, Layers, Sigma, Sparkles, UsersRound } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  getGetSuperadminAiUsageQueryKey,
  getGetSuperadminAiUsageUserQueryKey,
  useGetSuperadminAiUsage,
  useGetSuperadminAiUsageUser,
  type AiUsageArea,
  type AiUsageDay,
  type AiUsageModel,
  type AiUsagePerson,
} from '@workspace/api-client-react';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { CHART, ChartTip, Kpi, Panel, fromKey, shortDay } from '@/components/guide/insights';
import { PeopleTable, PersonCell, TwoLine, type SortState } from '@/components/app/people-table';
import { FilterChips, HeroLink, Legend, Meter, OpsHero, SectionHead, SuperadminGate, num, plural, share } from '@/components/superadmin/parts';
import { AREA_INFO, PERIODS, PLATFORM_ID, areaLabel, change, periodOf, personName, tokens, type Period } from '@/components/superadmin/ai-usage';

type PersonSort = 'tokens' | 'calls' | 'name' | 'last';
const PAGE_SIZE = 25;
const total = (row: { inputTokens: number; outputTokens: number }) => row.inputTokens + row.outputTokens;

/** The period chips; the choice lives in the address so it survives opening a person and coming back. */
function PeriodChips({ period }: { period: Period }) {
  const [loc, navigate] = useLocation();
  return <FilterChips label="Period" value={String(period) as `${Period}`}
    onChange={(value) => navigate(`${loc}?days=${value}`, { replace: true })}
    options={PERIODS.map((days) => ({ value: String(days) as `${Period}`, label: `Last ${days} days` }))} />;
}

function Change({ value }: { value: number | null }) {
  if (value === null) return <>No earlier period to compare</>;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownLeft;
  return <span className="inline-flex items-center gap-1"><Icon className="h-3.5 w-3.5" aria-hidden />{value === 0 ? 'Same as' : `${Math.abs(value)}% ${value > 0 ? 'more than' : 'less than'}`} the period before</span>;
}

function DailyChart({ daily, testid }: { daily: AiUsageDay[]; testid: string }) {
  const rows = daily.map((day) => ({ ...day, label: shortDay(fromKey(day.day)) }));
  if (!rows.some((day) => day.calls)) return <p className="mt-3 grid h-52 place-items-center rounded-xl bg-secondary/40 p-4 text-center text-sm text-muted-foreground">No AI calls in this period.</p>;
  return <div className="mt-3 h-52" data-testid={testid}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: -12 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke={CHART.grid} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: CHART.ink }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
        <YAxis tickFormatter={tokens} tick={{ fontSize: 10, fill: CHART.ink }} tickLine={false} axisLine={false} width={44} />
        <Tooltip cursor={{ fill: 'hsl(var(--secondary))' }} content={({ active, payload }) => active && payload?.length ? <ChartTip>
          <p className="font-bold text-primary">{payload[0]!.payload.label}</p>
          <p>{num(payload[0]!.payload.inputTokens)} input tokens</p>
          <p>{num(payload[0]!.payload.outputTokens)} output tokens</p>
          <p>{plural(payload[0]!.payload.calls, 'call')}</p>
        </ChartTip> : null} />
        <Bar dataKey="inputTokens" name="Input" stackId="tokens" fill={CHART.navy} maxBarSize={22} />
        <Bar dataKey="outputTokens" name="Output" stackId="tokens" fill={CHART.teal} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}

function AreaList({ areas, showPeople }: { areas: AiUsageArea[]; showPeople: boolean }) {
  const all = areas.reduce((sum, area) => sum + total(area), 0);
  if (!areas.length) return <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">No areas used AI in this period.</p>;
  return <ol className="space-y-3.5" data-testid="list-ai-areas">
    {areas.map((area) => <li key={area.area} data-testid={`row-ai-area-${area.area}`}>
      <Meter label={<span className="font-semibold text-primary">{areaLabel(area.area)}</span>}
        value={`${tokens(total(area))} · ${share(total(area), all)}%`} percent={share(total(area), all)} />
      <p className="mt-1 text-xs text-muted-foreground">
        {plural(area.calls, 'call')}{showPeople && area.people ? ` · ${plural(area.people, 'person', 'people')}` : ''} · {tokens(area.inputTokens)} in, {tokens(area.outputTokens)} out
        {AREA_INFO[area.area] && <span className="block">{AREA_INFO[area.area]!.detail}</span>}
      </p>
    </li>)}
  </ol>;
}

function ModelList({ models }: { models: AiUsageModel[] }) {
  const all = models.reduce((sum, model) => sum + total(model), 0);
  if (!models.length) return <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">No models used in this period.</p>;
  return <ol className="space-y-3.5" data-testid="list-ai-models">
    {models.map((model) => <li key={`${model.provider}/${model.model}`}>
      <Meter tone="teal" size="sm" label={<span className="min-w-0 break-all font-semibold text-primary">{model.model}</span>}
        value={`${tokens(total(model))} · ${share(total(model), all)}%`} percent={share(total(model), all)} />
      <p className="mt-1 text-xs text-muted-foreground">{model.provider} · {plural(model.calls, 'call')}</p>
    </li>)}
  </ol>;
}

function Loading({ label }: { label: string }) {
  return <section className="space-y-4" aria-label={label} aria-busy="true">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-28" />)}</div>
    <SkeletonBlock className="h-64" />
  </section>;
}

function CountingNote() {
  return <p className="text-xs leading-relaxed text-muted-foreground" data-testid="text-ai-usage-note">
    Counts come from the token numbers each AI provider returns, from the time usage recording was switched on. An answer a learner stops part-way
    does not report its tokens, and live voice practice is billed by the provider directly, so neither is counted here.
  </p>;
}

/** /superadmin/ai-usage: platform-wide text AI token usage. */
export function SuperadminAiUsagePage() {
  useTitle('AI usage');
  const { user } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const period = periodOf(useSearch());
  const params = { days: period };
  const report = useGetSuperadminAiUsage(params, { query: { enabled: allowed, queryKey: getGetSuperadminAiUsageQueryKey(params), placeholderData: (previous) => previous } });
  const [sort, setSort] = useState<SortState<PersonSort>>({ key: 'tokens', dir: 'desc' });
  const [page, setPage] = useState(1);
  const r = report.data;
  const people = useMemo(() => {
    const rows = [...(r?.users ?? [])];
    const value = (row: AiUsagePerson) => sort.key === 'tokens' ? total(row) : sort.key === 'calls' ? row.calls
      : sort.key === 'last' ? Date.parse(row.lastUsedAt) : 0;
    rows.sort((a, b) => sort.key === 'name' ? personName(a).localeCompare(personName(b)) : value(a) - value(b));
    return sort.dir === 'desc' ? rows.reverse() : rows;
  }, [r?.users, sort]);

  const gate = SuperadminGate({ next: '/superadmin/ai-usage' });
  if (gate || !allowed) return gate;
  const all = r ? total(r.totals) : 0;

  return <div className="min-w-0 space-y-5">
    <OpsHero kicker="Platform operations" icon={<Sparkles className="h-4 w-4" />} title="AI usage" testid="text-ai-usage-title"
      summary={r ? <>{tokens(all)} tokens in {plural(r.totals.calls, 'AI call')} from {shortDay(fromKey(r.from))} to {shortDay(fromKey(r.to))}.</> : 'Text AI tokens by area, model and person.'}
      stats={r ? [
        { label: 'Tokens', value: tokens(all), testid: 'hero-ai-tokens' },
        { label: 'AI calls', short: 'Calls', value: num(r.totals.calls), testid: 'hero-ai-calls' },
        { label: 'People', value: num(r.people), testid: 'hero-ai-people' },
      ] : undefined}
      actions={<HeroLink href="/superadmin" icon={<ArrowLeft className="h-4 w-4" />} testid="link-ai-usage-overview">Platform overview</HeroLink>} />

    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><PeriodChips period={period} /></div>

    {report.isLoading ? <Loading label="Loading AI usage" />
      : report.isError || !r ? <ErrorPanel title="AI usage is unavailable" message={errMsg(report.error)} onRetry={() => report.refetch()} />
        : <>
          <section aria-labelledby="ai-pulse-heading" className="space-y-3">
            <SectionHead index="01" kicker="Pulse" title="How much AI is used" id="ai-pulse-heading" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div data-testid="card-ai-total"><Kpi tone="navy" icon={<Sigma className="h-4 w-4" />} label="Total tokens" value={tokens(all)} detail={<Change value={change(all, total(r.previous))} />} /></div>
              <div data-testid="card-ai-input"><Kpi tone="turmeric" icon={<ArrowDownLeft className="h-4 w-4" />} label="Input tokens" value={tokens(r.totals.inputTokens)} detail="Prompts, course text and files sent" /></div>
              <div data-testid="card-ai-output"><Kpi tone="teal" icon={<ArrowUpRight className="h-4 w-4" />} label="Output tokens" value={tokens(r.totals.outputTokens)} detail="Answers and feedback written" /></div>
              <div data-testid="card-ai-average"><Kpi tone="coral" icon={<Gauge className="h-4 w-4" />} label="Per call" value={r.totals.calls ? tokens(Math.round(all / r.totals.calls)) : '—'} detail={`average of ${plural(r.totals.calls, 'call')}`} /></div>
            </div>
            <Panel kicker={`Last ${r.days} days`} title="Tokens per day" icon={<Bot className="h-4 w-4" />}
              action={<Legend items={[{ label: 'Input', className: 'bg-[#3a4aa8]' }, { label: 'Output', className: 'bg-[#009486]' }]} />}>
              <DailyChart daily={r.daily} testid="chart-ai-daily" />
            </Panel>
          </section>

          <section aria-labelledby="ai-areas-heading" className="space-y-3">
            <SectionHead index="02" kicker="Areas" title="Where the tokens go" id="ai-areas-heading" />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
              <Panel title="By platform area" icon={<Layers className="h-4 w-4" />}><AreaList areas={r.areas} showPeople /></Panel>
              <Panel title="By model" icon={<Cpu className="h-4 w-4" />}><ModelList models={r.models} /></Panel>
            </div>
          </section>

          <section aria-labelledby="ai-people-heading" className="space-y-3">
            <SectionHead index="03" kicker="People" title="Who uses AI" id="ai-people-heading"
              aside={<span className="text-xs text-muted-foreground">{r.users.length >= 200 ? 'The 200 heaviest users' : plural(r.users.length, 'row')}</span>} />
            <PeopleTable<AiUsagePerson, PersonSort>
              label="AI usage by person" testid="table-ai-people" noun={['person', 'people']}
              rows={people.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} rowKey={(row) => row.userId} busy={report.isFetching}
              sort={sort} onSort={(next) => { setSort(next); setPage(1); }}
              page={page} pageSize={PAGE_SIZE} total={people.length} onPage={setPage}
              href={(row) => `/superadmin/ai-usage/${row.userId}?days=${period}`}
              empty={<EmptyPanel title="No AI use in this period" icon={<UsersRound className="h-6 w-6" />}><p>People appear here after their first AI call.</p></EmptyPanel>}
              columns={[
                { id: 'person', header: 'Person', sort: 'name', className: 'w-[40%] lg:w-[32%]', cell: (row) => <PersonCell name={personName(row)} email={row.userId === PLATFORM_ID ? 'Shared and scheduled work' : row.email} href={`/superadmin/ai-usage/${row.userId}?days=${period}`} testid={`text-ai-person-${row.userId}`} /> },
                { id: 'area', header: 'Main area', from: 'lg', className: 'w-[22%]', cell: (row) => <TwoLine top={areaLabel(row.topArea)} bottom={row.role ? row.role.charAt(0).toUpperCase() + row.role.slice(1) : undefined} /> },
                { id: 'calls', header: 'Calls', sort: 'calls', kind: 'number', from: 'xl', className: 'w-24', cell: (row) => <span className="tabular-nums">{num(row.calls)}</span> },
                { id: 'last', header: 'Last used', sort: 'last', kind: 'date', from: 'xl', className: 'w-32', cell: (row) => <span className="whitespace-nowrap text-muted-foreground">{new Date(row.lastUsedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span> },
                { id: 'tokens', header: 'Tokens', sort: 'tokens', kind: 'number', className: 'w-36 text-right', cell: (row) => <TwoLine top={<span className="font-display text-base font-black tabular-nums text-primary">{tokens(total(row))}</span>} bottom={`${share(total(row), all)}% of all`} /> },
              ]}
              card={(row) => <article className="space-y-2 p-4" data-testid={`card-ai-person-${row.userId}`}>
                <PersonCell name={personName(row)} email={row.userId === PLATFORM_ID ? 'Shared and scheduled work' : row.email} href={`/superadmin/ai-usage/${row.userId}?days=${period}`} />
                <p className="text-xs text-muted-foreground"><strong className="font-display text-sm text-primary">{tokens(total(row))} tokens</strong> · {plural(row.calls, 'call')} · mostly {areaLabel(row.topArea)}</p>
              </article>}
            />
          </section>
          <CountingNote />
        </>}
  </div>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rounded-xl bg-secondary/50 px-3 py-2.5"><dt className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-0.5 font-display text-lg font-black tabular-nums text-primary">{children}</dd></div>;
}

/** /superadmin/ai-usage/:userId: one person's usage, with their recent calls. */
export function SuperadminAiUsagePersonPage() {
  const { userId = '' } = useParams<{ userId: string }>();
  const { user } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const period = periodOf(useSearch());
  const params = { userId, days: period };
  const report = useGetSuperadminAiUsageUser(params, { query: { enabled: allowed && !!userId, queryKey: getGetSuperadminAiUsageUserQueryKey(params), placeholderData: (previous) => previous } });
  const r = report.data;
  const name = r ? personName(r) : 'AI usage';
  useTitle(`${name} · AI usage`);

  const gate = SuperadminGate({ next: `/superadmin/ai-usage/${userId}` });
  if (gate || !allowed) return gate;
  const all = r ? total(r.totals) : 0;
  const subtitle = r ? userId === PLATFORM_ID ? 'Shared JobHunt syllabi, scheduled notice reading and operator scripts: work no single person asked for.'
    : [r.email, r.role && r.role.charAt(0).toUpperCase() + r.role.slice(1), r.college].filter(Boolean).join(' · ') || 'This account has been removed; its usage stays in the totals.'
    : 'Loading usage…';

  return <div className="min-w-0 space-y-5">
    <Link href={`/superadmin/ai-usage?days=${period}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-semibold text-primary hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-ai-usage-back">
      <ArrowLeft className="h-4 w-4" />All AI usage
    </Link>
    <OpsHero kicker="AI usage" icon={<Sparkles className="h-4 w-4" />} title={name} testid="text-ai-person-title" summary={subtitle}
      stats={r ? [
        { label: 'Tokens', value: tokens(all), testid: 'hero-person-tokens' },
        { label: 'AI calls', short: 'Calls', value: num(r.totals.calls), testid: 'hero-person-calls' },
        { label: 'Per call', value: r.totals.calls ? tokens(Math.round(all / r.totals.calls)) : '—', testid: 'hero-person-average' },
      ] : undefined} />

    <PeriodChips period={period} />

    {report.isLoading ? <Loading label="Loading this person's AI usage" />
      : report.isError || !r ? <ErrorPanel title="This person's AI usage is unavailable" message={errMsg(report.error)} onRetry={() => report.refetch()} />
        : !r.totals.calls ? <EmptyPanel title={`No AI calls in the last ${r.days} days`} icon={<Bot className="h-6 w-6" />}><p>Choose a longer period to see earlier use.</p></EmptyPanel>
          : <>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
              <Panel kicker={`Last ${r.days} days`} title="Tokens per day" icon={<Bot className="h-4 w-4" />}
                action={<Legend items={[{ label: 'Input', className: 'bg-[#3a4aa8]' }, { label: 'Output', className: 'bg-[#009486]' }]} />}>
                <DailyChart daily={r.daily} testid="chart-ai-person-daily" />
              </Panel>
              <Panel title="Totals" icon={<Sigma className="h-4 w-4" />}>
                <dl className="grid grid-cols-2 gap-2">
                  <Fact label="Input">{tokens(r.totals.inputTokens)}</Fact>
                  <Fact label="Output">{tokens(r.totals.outputTokens)}</Fact>
                  <Fact label="Calls">{num(r.totals.calls)}</Fact>
                  <Fact label="Areas">{num(r.areas.length)}</Fact>
                </dl>
              </Panel>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
              <Panel title="By platform area" icon={<Layers className="h-4 w-4" />}><AreaList areas={r.areas} showPeople={false} /></Panel>
              <Panel title="By model" icon={<Cpu className="h-4 w-4" />}><ModelList models={r.models} /></Panel>
            </div>
            <Panel kicker={r.recent.length >= 100 ? 'The 100 most recent' : plural(r.recent.length, 'call')} title="Recent AI calls" icon={<History className="h-4 w-4" />}>
              <ol className="divide-y divide-border" data-testid="list-ai-recent">
                {r.recent.map((call) => <li key={call.id} className="grid gap-1 py-2.5 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4" data-testid={`row-ai-call-${call.id}`}>
                  <time dateTime={call.occurredAt} className="text-xs text-muted-foreground">{new Date(call.occurredAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  <span className="min-w-0"><span className="block font-semibold text-primary">{areaLabel(call.area)}</span><span className="block break-all text-xs text-muted-foreground">{call.provider} · {call.model}</span></span>
                  <span className="text-sm tabular-nums sm:text-right"><strong className="font-display text-primary">{num(call.inputTokens + call.outputTokens)}</strong><span className="block text-xs text-muted-foreground">{num(call.inputTokens)} in · {num(call.outputTokens)} out</span></span>
                </li>)}
              </ol>
            </Panel>
            <CountingNote />
          </>}
  </div>;
}
