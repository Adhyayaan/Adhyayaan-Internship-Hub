import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, FolderOpen, Sparkles, TrendingUp, UserRound } from 'lucide-react-native';
import {
  getGetLearningProfileQueryKey, getListLogsQueryKey, getListPracticeQueryKey, useGetDashboard, useGetLearningProfile, useListLogs, useListPractice, useListStudentProjectAssignments,
  type Dashboard as DashboardData, type Enrollment,
} from '@workspace/api-client-react';
import { PaceChart, PeriodHoursChart, PlanDonut } from '../../src/components/dashboard/charts';
import { ActivityHeatmap, AssignmentList, ConceptList, ModuleSchedule, RecommendationList } from '../../src/components/dashboard/insights';
import { BlockError, Delta, EmptyBlock, KpiCard, Panel, Segmented, Sparkline, TargetBar } from '../../src/components/dashboard/parts';
import { CourseMatches, LearnedTodayBanner, ProfileNudge } from '../../src/components/dashboard/Prompts';
import { StudyBookFeature, WelcomeBanner } from '../../src/components/dashboard/Welcome';
import { TopBar } from '../../src/components/dashboard/TopBar';
import {
  activeDaysBetween, conceptAccuracy, cumulativeVsPace, daysBetween, formatHours, formatIndiaDate, hoursBetween, indiaToday, moduleRows, ordinal, profileNextStep, profileOverallPercent,
  pctChange, periodBuckets, periodFor, planComposition, practiceMeanBetween, practiceTrend, progressOf, scoredAttempts, statusLabel, toDateKey,
  type LogPoint, type ModuleRow, type Period, type RangeKey, type ScoredAttempt,
} from '../../src/shared';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { ErrorPanel, Skeleton } from '../../src/ui/bits';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';

// Port of artifacts/adhyayaan/src/pages/dashboard.tsx. One pathway and one range drive every number.
const RANGES: { value: RangeKey; label: string; long: string }[] = [
  { value: '7d', label: '7D', long: 'last 7 days' },
  { value: '30d', label: '30D', long: 'last 30 days' },
  { value: '90d', label: '90D', long: 'last 90 days' },
  { value: 'all', label: 'Pathway', long: 'since the pathway started' },
];
const go = (href: string) => () => router.push(href as never);
const rangeLong = (p: Period) => RANGES.find((r) => r.value === p.key)!.long;

export default function Today() {
  const q = useGetDashboard();
  const d = q.data;
  const [focus, setFocus] = useState('');
  const [range, setRange] = useState<RangeKey>('30d');
  const today = indiaToday();
  const e = d ? d.enrollments.find((x) => x.id === focus) ?? d.enrollments[0] : undefined;
  const period = periodFor(range, today, e ? toDateKey(e.pacing.startDate) : today);
  const rows = useMemo(() => (e ? moduleRows(e, today) : []), [e, today]);
  const profile = useGetLearningProfile({ query: { queryKey: getGetLearningProfileQueryKey() } });
  const sun = profile.data ? { percent: profileOverallPercent(profile.data), href: profileNextStep(profile.data)?.href ?? '/learning-profile' } : null;
  const upNext = rows.find((r) => r.next);

  return (
    <Screen onRefresh={() => { q.refetch(); profile.refetch(); }} refreshing={q.isRefetching}>
      <Header d={d} e={e} rows={rows} loading={q.isLoading} today={today} range={range} onRange={setRange} onFocus={setFocus} sun={sun} />
      {q.isLoading ? <><Skeleton height={140} /><Skeleton height={300} /></>
        : q.error || !d ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
          : <Body d={d} e={e} rows={rows} today={today} period={period} />}
      {e ? <StudyBookFeature courseId={e.course.id} courseTitle={e.course.title} upNext={upNext ? `Module ${upNext.n} · ${upNext.title}` : undefined} /> : null}
    </Screen>
  );
}

function Header({ d, e, rows, loading, today, range, onRange, onFocus, sun }: { d?: DashboardData; e?: Enrollment; rows: ModuleRow[]; loading: boolean; today: string; range: RangeKey; onRange: (r: RangeKey) => void; onFocus: (id: string) => void; sun: { percent: number; href: string } | null }) {
  const firstName = d?.user?.name.trim().split(/\s+/)[0] || null;
  const target = e ? toDateKey(e.pacing.targetDate) : '';
  const daysLeft = target ? daysBetween(today, target) : null;
  const daysIn = e ? daysBetween(toDateKey(e.pacing.startDate), today) : null;
  const week = e && daysIn !== null ? Math.min(e.pacing.durationWeeks, Math.max(1, Math.floor(daysIn / 7) + 1)) : null;
  return (
    <View style={styles.gap}>
      <TopBar />
      <WelcomeBanner firstName={firstName} week={week} weeks={e ? e.pacing.durationWeeks : null} daysLeft={e && e.pacing.status !== 'complete' ? daysLeft : null} sun={sun} />
      {!e && loading ? <Skeleton height={180} /> : null}
      {e ? (
        <T variant="small">
          <T variant="small" style={styles.pathwayTitle}>{e.course.title}</T> · {e.hours}-hour pathway · {statusLabel(e.status)}{target ? ` · Target ${formatIndiaDate(target, true)}` : ''}
        </T>
      ) : null}
      {d && d.enrollments.length > 1 && e ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel="Pathway to show">
          {d.enrollments.map((x) => {
            const on = x.id === e.id;
            return (
              <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onFocus(x.id)} style={[styles.chip, on && styles.chipOn]}>
                <T numberOfLines={1} style={[styles.chipText, on && styles.chipTextOn]}>{x.course.title}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <View style={styles.controls}>
        {e ? <Segmented<RangeKey> value={range} onChange={onRange} label="Date range" options={RANGES.map(({ value, label }) => ({ value, label }))} /> : <View />}
        <Button size="sm" variant="outline" onPress={go('/logbook')} style={styles.logBtn}><T style={styles.logText}>Log hours</T></Button>
      </View>
    </View>
  );
}

function Body({ d, e, rows, today, period }: { d: DashboardData; e?: Enrollment; rows: ModuleRow[]; today: string; period: Period }) {
  const signedIn = !!d.user;
  const logsQ = useListLogs({ query: { enabled: signedIn, queryKey: getListLogsQueryKey() } });
  const practiceQ = useListPractice({ query: { enabled: signedIn && !!e, queryKey: getListPracticeQueryKey() } });
  const projectsQ = useListStudentProjectAssignments({ query: { enabled: signedIn && !!e } });
  const logs: LogPoint[] = logsQ.data ?? [];
  const scored = useMemo(() => (e ? scoredAttempts((practiceQ.data ?? []) as ScoredAttempt[], e.course.id) : []), [practiceQ.data, e]);
  const many = d.enrollments.length > 1;
  const link = (href: string, text: string) => <Button variant="link" size="sm" onPress={go(href)}>{text}</Button>;

  if (!e) {
    return (
      <>
        <ProfileNudge />
        <LearnedTodayBanner />
        <CourseMatches />
        <NextStepCard today={today} />
      </>
    );
  }

  const logsBlock = (node: ReactNode, h: number) => (logsQ.isLoading ? <Skeleton height={h} /> : logsQ.isError ? <BlockError what="your work logs" onRetry={() => logsQ.refetch()} /> : node);
  const concepts = conceptAccuracy(scored);

  return (
    <>
      <Kpis e={e} logs={logs} logsState={logsQ} scored={scored} practiceLoading={practiceQ.isLoading} today={today} period={period} />
      <ProfileNudge />
      <LearnedTodayBanner />
      <Panel title="Practical hours vs. plan" sub={`Cumulative hours logged against the pace needed for ${e.hours} h by ${formatIndiaDate(toDateKey(e.pacing.targetDate), true)}`}>
        {logsBlock(<PaceChart points={cumulativeVsPace(logs, e.id, toDateKey(e.pacing.startDate), e.pacing.durationWeeks, e.hours, today)} today={today} totalHours={e.hours} courseTitle={e.course.title} />, 280)}
      </Panel>
      <NextStepCard e={e} today={today} />
      <Panel title="Plan composition" sub="Planned hours by module status">
        {rows.length ? <PlanDonut slices={planComposition(rows)} totalHours={rows.reduce((s, r) => s + r.hours, 0)} /> : <EmptyBlock>No module schedule yet.</EmptyBlock>}
      </Panel>
      <Panel title={period.days <= 31 ? 'Hours per day' : 'Hours per week'} sub={`${many ? 'All pathways' : e.course.title} · ${rangeLong(period)}`}>
        {logsBlock(<PeriodHoursChart logs={logs} period={period} focusId={e.id} planPerDay={e.hours / (e.pacing.durationWeeks * 7)} hasOthers={many} />, 230)}
      </Panel>
      <Panel title="Logging consistency" sub={`${many ? 'All pathways · ' : ''}last 12 weeks`} aside={link('/logbook', 'Logbook')}>
        {logsBlock(<ActivityHeatmap logs={logs} today={today} />, 230)}
      </Panel>
      <Panel title="Module schedule" sub={`${rows.length} modules · planned window and status`} aside={link('/my-learning', 'My learning')}>
        <ModuleSchedule rows={rows} />
      </Panel>
      <Panel title="Practice by concept" sub="Accuracy, weakest first" aside={link('/practice', 'Practice')}>
        {practiceQ.isLoading ? <Skeleton height={150} />
          : practiceQ.isError ? <BlockError what="practice results" onRetry={() => practiceQ.refetch()} />
            : concepts.length ? <ConceptList concepts={concepts} />
              : <EmptyBlock action={<Button size="sm" variant="outline" onPress={go('/practice')}>Start a practice check</Button>}>Finish a practice check to see which concepts need more work.</EmptyBlock>}
      </Panel>
      <Panel title="Project briefs" sub="Assigned by your guide" aside={link('/projects', 'Projects')}>
        {projectsQ.isLoading ? <Skeleton height={90} />
          : projectsQ.isError ? <BlockError what="project briefs" onRetry={() => projectsQ.refetch()} />
            : projectsQ.data?.length ? <AssignmentList items={projectsQ.data} today={today} showCourse={many} />
              : <EmptyBlock icon={<FolderOpen size={20} color={colors.mutedForeground} strokeWidth={1.6} />}>No project briefs from your guide yet.</EmptyBlock>}
      </Panel>
      {d.recommendations.length > 0 ? (
        <Panel title="Worth a look" aside={link('/explore', 'All internships')}>
          <RecommendationList courses={d.recommendations} limit={3} />
        </Panel>
      ) : null}
    </>
  );
}

const paceIcon = { behind: AlertTriangle, ahead: TrendingUp, complete: CheckCircle2, on_track: Clock } as const;

function PeriodDelta({ current, previous, unit }: { current: number; previous: number | null; unit: string }) {
  const change = pctChange(current, previous);
  if (change === null) return null;
  return <Delta value={change} text={`${change > 0 ? '+' : ''}${change}%`} label={`${Math.abs(change)}% ${change >= 0 ? 'more' : 'fewer'} ${unit} than the previous period`} />;
}

function Kpis({ e, logs, logsState, scored, practiceLoading, today, period }: {
  e: Enrollment; logs: LogPoint[]; logsState: { isLoading: boolean; isError: boolean }; scored: ScoredAttempt[]; practiceLoading: boolean; today: string; period: Period;
}) {
  const pace = e.pacing;
  const p = progressOf(e);
  const target = toDateKey(pace.targetDate);
  const daysLeft = target ? daysBetween(today, target) : null;
  const hoursLeft = Math.max(0, e.hours - e.loggedHours);
  const weeksLeft = daysLeft !== null && daysLeft > 0 ? Math.ceil(daysLeft / 7) : 0;
  const perWeek = weeksLeft > 0 ? Math.ceil(hoursLeft / weeksLeft) : null;
  const planDiff = pace.completedPercent - pace.expectedPercent;
  const PaceIcon = paceIcon[pace.status as keyof typeof paceIcon] ?? Clock;
  const paceDays = pace.status === 'behind' || pace.status === 'ahead' ? Math.max(1, Math.round(Math.abs(pace.deltaDays))) : null;
  const paceColor = pace.status === 'behind' ? '#ad3a1f' : pace.status === 'ahead' || pace.status === 'complete' ? colors.ledger : colors.primary;
  const logsReady = !logsState.isLoading && !logsState.isError;
  const prevLabel = period.prevFrom ? `previous ${period.days} days` : null;
  const cumulative = useMemo(() => cumulativeVsPace(logs, e.id, toDateKey(pace.startDate), pace.durationWeeks, e.hours, today).flatMap((pt) => (pt.actual === null ? [] : [pt.actual])), [logs, e.id, pace.startDate, pace.durationWeeks, e.hours, today]);
  const hoursNow = hoursBetween(logs, period.from, period.to, e.id);
  const hoursPrev = period.prevFrom && period.prevTo ? hoursBetween(logs, period.prevFrom, period.prevTo, e.id) : null;
  const daysNow = activeDaysBetween(logs, period.from, period.to, e.id);
  const daysPrev = period.prevFrom && period.prevTo ? activeDaysBetween(logs, period.prevFrom, period.prevTo, e.id) : null;
  const bars = useMemo(() => periodBuckets(logs, period, e.id).buckets.map((b) => b.focus), [logs, period, e.id]);
  const practiceNow = practiceMeanBetween(scored, period.from, period.to);
  const practicePrev = practiceMeanBetween(scored, period.prevFrom, period.prevTo);
  const practiceDiff = practiceNow && practicePrev ? practiceNow.mean - practicePrev.mean : null;
  const trend = practiceTrend(scored);
  const waiting = (v: string) => (logsState.isLoading ? '…' : logsState.isError ? '—' : v);

  const cards = [
    <KpiCard key="progress" label="Course progress" value={`${pace.completedPercent}%`}
      delta={<Delta value={planDiff} text={`${planDiff > 0 ? '+' : ''}${planDiff} pts`} label={`${Math.abs(planDiff)} percentage points ${planDiff >= 0 ? 'ahead of' : 'behind'} the plan`} />}
      context={`vs plan ${pace.expectedPercent}% · ${p.done}/${p.mods.length} modules`}
      visual={<TargetBar value={pace.completedPercent} marker={pace.expectedPercent} label={`You have done ${pace.completedPercent}%. The plan expects ${pace.expectedPercent}% by today.`} />} />,
    <KpiCard key="hours" label="Practical hours" value={formatHours(e.loggedHours)} unit={`/ ${e.hours} h`}
      context={hoursLeft === 0 ? 'All required hours logged' : perWeek ? `Need ${perWeek} h/wk to finish` : `${formatHours(hoursLeft)} h still to log`}
      visual={cumulative.length >= 2 ? <Sparkline values={cumulative} label={`Cumulative hours logged since the start: now ${formatHours(e.loggedHours)} of ${e.hours}`} /> : <TargetBar value={p.hourPct} label={`${formatHours(e.loggedHours)} of ${e.hours} hours logged`} />} />,
    <KpiCard key="schedule" label="Study schedule"
      value={<View style={styles.paceValue}>
        <PaceIcon size={20} color={paceColor} style={styles.paceIcon} />
        <T style={[styles.kpiBig, { color: paceColor }]}>{paceDays === null ? (pace.status === 'complete' ? 'Done' : 'On track') : String(paceDays)}</T>
        {/* In this row, not KpiCard's unit: a View has no text baseline, so the unit would float to the top. */}
        {paceDays === null ? null : <T variant="small" style={styles.paceUnit}>{`${paceDays === 1 ? 'day' : 'days'} ${pace.status === 'behind' ? 'behind' : 'ahead'}`}</T>}
      </View>}
      context={pace.cohortPercentile !== null ? `${ordinal(pace.cohortPercentile)} percentile in start-day group` : `${formatHours(pace.completedHours)} h of modules done vs ${formatHours(pace.expectedHours)} h planned`} />,
    <KpiCard key="period-hours" label="Hours logged" value={waiting(formatHours(hoursNow))} unit={logsReady ? 'h' : undefined}
      delta={logsReady ? <PeriodDelta current={hoursNow} previous={hoursPrev} unit="hours" /> : undefined}
      context={!logsReady ? (logsState.isError ? 'Logs unavailable' : 'Loading logs') : prevLabel && hoursPrev !== null ? `vs ${formatHours(hoursPrev)} h ${prevLabel}` : `${formatHours(Math.round((hoursNow / period.days) * 10) / 10)} h/day average`}
      visual={logsReady ? <Sparkline variant="bars" values={bars} label={`Hours logged per ${period.days <= 31 ? 'day' : 'week'} in this period: ${bars.map((h) => formatHours(h)).join(', ')}`} /> : undefined} />,
    <KpiCard key="active-days" label="Active days" value={waiting(String(daysNow))} unit={logsReady ? `/ ${period.days}` : undefined}
      delta={logsReady ? <PeriodDelta current={daysNow} previous={daysPrev} unit="active days" /> : undefined}
      context={!logsReady ? '' : prevLabel && daysPrev !== null ? `vs ${daysPrev} ${prevLabel}` : `${Math.round((daysNow / period.days) * 100)}% of days with a log`}
      visual={logsReady ? <TargetBar value={(daysNow / period.days) * 100} label={`${daysNow} of ${period.days} days had a work log`} /> : undefined} />,
    <KpiCard key="practice" label="Practice score"
      value={practiceLoading ? '…' : practiceNow ? `${practiceNow.mean}%` : '—'}
      unit={practiceNow ? `${practiceNow.count} ${practiceNow.count === 1 ? 'check' : 'checks'}` : undefined}
      delta={practiceDiff !== null ? <Delta value={practiceDiff} text={`${practiceDiff > 0 ? '+' : ''}${practiceDiff} pts`} label={`${Math.abs(practiceDiff)} points ${practiceDiff >= 0 ? 'higher' : 'lower'} than the previous period`} /> : undefined}
      context={practiceLoading ? 'Loading practice' : !practiceNow ? (trend.count ? 'No checks in this period' : 'No scored practice yet') : practicePrev ? `vs ${practicePrev.mean}% ${prevLabel}` : 'No checks in the previous period'}
      visual={trend.series.length >= 2 ? <Sparkline values={trend.series} label={`Scores of the last ${trend.series.length} practice checks: ${trend.series.join('%, ')}%`} /> : undefined} />,
  ];
  // Two columns on a phone, as the web's narrow grid.
  return (
    <View style={styles.kpiGrid} accessibilityLabel="Key numbers">
      {[0, 2, 4].map((i) => <View key={i} style={styles.kpiRow}>{cards[i]}{cards[i + 1]}</View>)}
    </View>
  );
}

function NextStepCard({ e, today }: { e?: Enrollment; today: string }) {
  const p = e ? progressOf(e) : null;
  const next = p && e ? p.mods.find((m) => !e.completedModules.includes(m.id)) : undefined;
  const sched = e && next ? e.pacing.moduleSchedule.find((m) => m.moduleId === next.id) : undefined;
  const index = e && next ? e.pacing.moduleSchedule.findIndex((m) => m.moduleId === next.id) + 1 : 0;
  const end = sched ? toDateKey(sched.endDate) : '';
  const left = end ? daysBetween(today, end) : null;
  return (
    <Panel>
      <View style={styles.nextHead}><Sparkles size={16} color={colors.accent} /><T variant="small" style={styles.bold}>Next step</T></View>
      <T style={styles.nextTitle}>{!e ? 'Choose a first pathway that fits your discipline.' : next ? next.title : `All modules done in ${e.course.title}. Time for the project.`}</T>
      {e && next && sched ? (
        <View style={styles.dl}>
          <View style={styles.flex}><T variant="small">Module</T><T style={styles.dd}>{index}/{p!.mods.length}</T></View>
          <View style={styles.flex}><T variant="small">Planned</T><T style={styles.dd}>{formatHours(sched.estimatedHours)} h</T></View>
          <View style={styles.flex}><T variant="small">Window ends</T><T style={[styles.dd, left !== null && left < 0 && { color: '#ad3a1f' }]}>{formatIndiaDate(end)}{left !== null && left < 0 ? ' · late' : ''}</T></View>
        </View>
      ) : null}
      {e?.assignedGuide ? (
        <View style={styles.guide}>
          <UserRound size={14} color={colors.mutedForeground} />
          <T variant="small" style={styles.flex}>Guide <T variant="small" style={{ color: colors.foreground, fontFamily: fonts.bold }}>{e.assignedGuide.name}</T></T>
          <Button variant="link" size="sm" onPress={go(`/mentorship/${e.id}`)}>Message</Button>
        </View>
      ) : null}
      <View style={styles.nextActions}>
        {e && next ? <Button icon={ArrowRight} onPress={go(`/study/${e.course.id}`)}>Continue module</Button> : null}
        <Button variant="outline" icon={Sparkles} onPress={go('/ai')}>Plan it with the coach</Button>
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: fonts.bold },
  gap: { gap: space.lg },
  pathwayTitle: { fontFamily: fonts.bold, color: colors.primary },
  chips: { gap: space.sm },
  chip: { minHeight: 40, maxWidth: 240, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  chipTextOn: { color: colors.primaryForeground },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  logBtn: { backgroundColor: 'rgba(229,83,46,0.1)', borderColor: 'rgba(229,83,46,0.3)' },
  logText: { fontFamily: fonts.bold, fontSize: 13, color: '#a1361b' },
  kpiGrid: { gap: space.md },
  kpiRow: { flexDirection: 'row', gap: space.md },
  kpiBig: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 32 },
  paceValue: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 6 },
  paceIcon: { alignSelf: 'center' },
  paceUnit: { fontFamily: fonts.bold, paddingBottom: 4 },
  nextHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nextTitle: { marginTop: 6, fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.primary },
  dl: { flexDirection: 'row', gap: space.sm, marginTop: space.md, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(224,217,204,0.7)' },
  dd: { fontFamily: fonts.bold, fontSize: 13 },
  guide: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  nextActions: { gap: space.sm, marginTop: space.md },
  radius: { borderRadius: radius.md },
});
