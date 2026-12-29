import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { ArrowRight, BookOpenCheck, Check, Search } from 'lucide-react-native';
import {
  getGetJobhuntInsightsQueryKey, getGetJobhuntProfileQueryKey, getGetJobhuntSavedSyllabusQueryKey, getListJobhuntJobsQueryKey, getListJobhuntSavedJobsQueryKey,
  useGetJobhuntInsights, useGetJobhuntProfile, useGetJobhuntSavedSyllabus, useListJobhuntJobs, useListJobhuntSavedJobs,
} from '@workspace/api-client-react';
import { PHASES, STATUS_LABELS, labelFor, shortDate } from '../../../../adhyayaan/src/components/jobhunt/format';
import { BarList, ColumnChart, DeadlineChip, EmptyNotice, JobCard, JPanel, LoadingRows, PageFrame, SectionHeading, SectionTitle } from '../../../src/components/jobhunt/UI';
import { useToggleSave } from '../../../src/components/jobhunt/hooks';
import { KpiCard } from '../../../src/components/dashboard/parts';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { ErrorPanel } from '../../../src/ui/bits';
import { T } from '../../../src/ui/Text';

const go = (href: string) => router.push(href as Href);

// Port of JobHuntHome in pages/jobhunt.tsx.
export default function JobHuntHome() {
  const profile = useGetJobhuntProfile({ query: { queryKey: getGetJobhuntProfileQueryKey() } });
  const insights = useGetJobhuntInsights({ query: { queryKey: getGetJobhuntInsightsQueryKey() } });
  const saved = useListJobhuntSavedJobs({ query: { queryKey: getListJobhuntSavedJobsQueryKey() } });
  const syllabus = useGetJobhuntSavedSyllabus({ query: { queryKey: getGetJobhuntSavedSyllabusQueryKey() } });
  const params = { view: 'recommended' as const, page: 1 };
  const top = useListJobhuntJobs(params, { query: { queryKey: getListJobhuntJobsQueryKey(params) } });
  const { toggle, pending } = useToggleSave();
  const data = insights.data;
  const completeness = profile.data?.completeness ?? 0;
  const firstName = profile.data?.name?.split(' ')[0];
  const applied = data?.pipeline.filter((stage) => !['interested', 'planning', 'started', 'withdrawn'].includes(stage.status)).reduce((sum, stage) => sum + stage.count, 0) ?? 0;
  const tracked = data?.pipeline.reduce((sum, stage) => sum + stage.count, 0) ?? 0;
  const savedCount = saved.data?.savedJobs.length ?? 0;
  const profileHref = profile.data?.qualifications.length ? '/jobhunt/profile' : '/jobhunt/onboarding';
  const steps = profile.data && saved.data && data ? [
    { done: completeness >= 80, title: completeness >= 80 ? 'Your profile is ready' : `Complete your profile (${completeness}% done)`, body: 'Your qualifications, category and preferences decide which notices match you.', href: profileHref, action: profile.data.qualifications.length ? 'Complete your profile' : 'Set up your profile' },
    { done: savedCount > 0, title: savedCount ? `${savedCount} notice${savedCount === 1 ? '' : 's'} saved` : 'Save the notices you plan to apply for', body: 'Each saved notice gets a syllabus, and they combine into one study map.', href: '/jobhunt/jobs', action: 'Discover notices' },
    { done: tracked > 0, title: tracked ? `${tracked} application${tracked === 1 ? '' : 's'} tracked` : 'Track an application', body: 'Record your form date, reference number and each stage after you apply.', href: tracked ? '/jobhunt/applications' : '/jobhunt/saved', action: tracked ? 'Open tracker' : 'Open saved notices' },
  ] : null;
  const stepsDone = steps?.filter((st) => st.done).length ?? 0;
  const nextStep = steps?.findIndex((st) => !st.done) ?? -1;
  const hasDeadlineChart = !!data?.deadlineWeeks.some((week) => week.count);
  const refresh = () => { void insights.refetch(); void top.refetch(); void saved.refetch(); void profile.refetch(); void syllabus.refetch(); };

  return (
    <PageFrame back={false} onRefresh={refresh} refreshing={insights.isRefetching}>
      <SectionTitle kicker="JobHunt" title={`Welcome${firstName ? `, ${firstName}` : ''}`} sub="Government jobs that fit you, the last dates to watch and what to study next."
        aside={<><Button variant="outline" icon={BookOpenCheck} onPress={() => go('/jobhunt/syllabus')}>Study map</Button><Button icon={Search} onPress={() => go('/jobhunt/jobs')}>Find jobs</Button></>} />

      {steps && stepsDone < steps.length ? (
        <View style={s.steps}>
          <View style={s.stepsHead}>
            <View style={s.flex}><T variant="h3">Get started with JobHunt</T><T variant="small">{stepsDone} of {steps.length} steps done</T></View>
            <View style={s.dashes}>{steps.map((st, i) => <View key={i} style={[s.dash, { backgroundColor: st.done ? colors.ledger : colors.secondary }]} />)}</View>
          </View>
          {steps.map((st, i) => (
            <View key={st.title} style={[s.step, i === nextStep && s.stepNext]}>
              <View style={s.stepRow}>
                <View style={[s.stepNum, st.done ? s.stepDone : i === nextStep ? s.stepOn : null]}>
                  {st.done ? <Check size={16} color={colors.white} accessibilityLabel="Done" /> : <T style={[s.stepNumText, i === nextStep && { color: colors.white }]}>{i + 1}</T>}
                </View>
                <View style={s.flex}>
                  <T variant="label" style={st.done && { color: colors.mutedForeground }}>{st.title}</T>
                  <T variant="small">{st.body}</T>
                  {i === 0 && !st.done ? <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: completeness }}><View style={[s.barFill, { width: `${completeness}%` }]} /></View> : null}
                </View>
              </View>
              {!st.done ? <Button variant={i === nextStep ? 'default' : 'outline'} icon={ArrowRight} onPress={() => go(st.href)}>{st.action}</Button> : null}
            </View>
          ))}
        </View>
      ) : null}

      {insights.error ? <ErrorPanel error={insights.error} onRetry={() => insights.refetch()} /> : (
        <>
          <View style={s.kpis}>
            <View style={s.kpi}><KpiCard label="Recommended for you" value={String(data?.recommendedCount ?? '—')} context={data ? `of ${data.actionableCount.toLocaleString('en-IN')} open notices` : undefined} /></View>
            <View style={s.kpi}><KpiCard label="Closing this week" value={String(data?.closingThisWeekCount ?? '—')} context="recommended notices" valueColor={data?.closingThisWeekCount ? '#a33a1d' : colors.primary} /></View>
            <View style={s.kpi}><KpiCard label="New this week" value={String(data?.newThisWeekCount ?? '—')} context="recommended notices" /></View>
            <View style={s.kpi}><KpiCard label="Saved notices" value={saved.data ? String(savedCount) : '—'} context={<Pressable accessibilityRole="link" onPress={() => go('/jobhunt/saved')}><T style={s.link}>Open list</T></Pressable>} /></View>
            <View style={[s.kpi, s.kpiWide]}><KpiCard label="Applications sent" value={String(applied)} context={`${tracked} in your tracker`} /></View>
          </View>

          <View style={s.gap}>
            <SectionHeading title="Best matches for you" sub="Open notices, closest to your profile first"
              aside={<Button variant="ghost" size="sm" icon={ArrowRight} onPress={() => go('/jobhunt/recommended')}>See all</Button>} />
            {top.isLoading ? <LoadingRows /> : top.error ? <ErrorPanel error={top.error} onRetry={() => top.refetch()} /> : top.data?.jobs.length
              ? top.data.jobs.slice(0, 5).map((job) => <JobCard key={job.id} job={job} onSave={() => void toggle(job)} saving={pending === job.id} />)
              : <EmptyNotice title="Your matches will appear here" body="No open notice matches your profile closely yet. Add your qualifications and preferences, or look through every notice." href="/jobhunt/jobs" action="Find jobs" />}
          </View>

          <JPanel title="Your next last dates" sub="Saved and tracked notices">
            {data?.upcomingDeadlines.length ? data.upcomingDeadlines.map((entry) => (
              <Pressable key={entry.jobId} accessibilityRole="link" onPress={() => go(`/jobhunt/jobs/${entry.jobId}`)} style={s.deadline}>
                <T numberOfLines={2} variant="label">{entry.title}</T>
                <T numberOfLines={1} style={s.tiny}>{entry.authority}{entry.applicationStatus ? ` · ${STATUS_LABELS[entry.applicationStatus] ?? labelFor(entry.applicationStatus)}` : ''}</T>
                <DeadlineChip date={entry.closeDate} />
              </Pressable>
            )) : <T variant="small">{data ? 'Save or track notices and their last dates will be listed here, nearest first.' : 'Loading…'}</T>}
          </JPanel>
          <JPanel title="Application journey" sub="Your own updates in the tracker" aside={<Button variant="ghost" size="sm" icon={ArrowRight} onPress={() => go('/jobhunt/applications')}>Open</Button>}>
            <View style={s.tiles}>{PHASES.map((phase) => {
              const count = data?.pipeline.filter((stage) => (phase.statuses as readonly string[]).includes(stage.status)).reduce((sum, stage) => sum + stage.count, 0) ?? 0;
              return <View key={phase.id} style={s.tile}><T style={s.tileNum}>{count}</T><T numberOfLines={1} style={s.tileLabel}>{phase.label}</T></View>;
            })}</View>
          </JPanel>
          <JPanel title="Your study map" sub="One syllabus for every saved notice" aside={<Button variant="ghost" size="sm" icon={ArrowRight} onPress={() => go('/jobhunt/syllabus')}>Open</Button>}>
            {syllabus.data?.items.length ? (
              <>
                <View style={s.tiles}>{([['Notices', syllabus.data.items.length], ['Topics', syllabus.data.topicCount], ['Shared', syllabus.data.sharedTopicCount]] as const).map(([label, value]) => (
                  <View key={label} style={s.tile}><T style={s.tileNum}>{value}</T><T style={s.tileLabel}>{label}</T></View>
                ))}</View>
                <T style={s.tiny}>“Shared” topics appear in two or more of your exams.{syllabus.data.preparingCount > 0 ? ` Preparing ${syllabus.data.preparingCount} more syllabus${syllabus.data.preparingCount === 1 ? '' : 'es'}…` : ''}</T>
              </>
            ) : <T variant="small">Save notices you want to apply for. Their syllabi combine here into one study plan, with the topics most exams share first.</T>}
          </JPanel>

          {data && data.actionableCount > 0 ? (
            <View style={s.gap}>
              <SectionHeading title="Where you stand" sub="Built from the open notices and your profile" />
              {hasDeadlineChart ? (
                <JPanel title="Recommended notices closing" sub="Last dates in each of the next 8 weeks">
                  <ColumnChart label="Recommended notices closing per week" data={data.deadlineWeeks.map((week) => ({ key: week.weekStart, label: shortDate(week.weekStart), value: week.count, detail: `${week.count} notice${week.count === 1 ? '' : 's'} closing from ${shortDate(week.weekStart)}` }))} />
                </JPanel>
              ) : null}
              <JPanel title="How open notices match you" sub="Every notice you can still act on, by profile match">
                <BarList label="Open notices by match" total={Math.max(1, data.actionableCount)} rows={data.matchBands.map((band) => ({ key: band.label, label: band.label, value: band.count, detail: `${band.count} notices` }))} />
              </JPanel>
              {data.topSectors.length > 0 ? (
                <JPanel title="Top sectors for you" sub="Among recommended notices">
                  <BarList label="Recommended notices by sector" rows={data.topSectors.map((row) => ({ key: row.sector, label: labelFor(row.sector), value: row.count, detail: `${row.count} notices` }))} />
                </JPanel>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </PageFrame>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.md },
  tiny: { fontSize: 12, color: colors.mutedForeground },
  link: { fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
  steps: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden' },
  stepsHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  dashes: { flexDirection: 'row', gap: 4 },
  dash: { width: 24, height: 6, borderRadius: 3 },
  step: { padding: space.lg, gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  stepNext: { backgroundColor: '#e5532e0a' },
  stepRow: { flexDirection: 'row', gap: space.md },
  stepNum: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  stepDone: { backgroundColor: colors.ledger, borderColor: colors.ledger },
  stepOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepNumText: { fontFamily: fonts.bold, fontSize: 14, color: colors.mutedForeground },
  bar: { height: 6, marginTop: space.sm, borderRadius: 3, backgroundColor: colors.secondary, overflow: 'hidden', maxWidth: 240 },
  barFill: { height: '100%', backgroundColor: colors.accent, borderRadius: 3 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  kpi: { flexBasis: '47%', flexGrow: 1 },
  kpiWide: { flexBasis: '100%' },
  deadline: { gap: 4, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tiles: { flexDirection: 'row', gap: 6 },
  tile: { flex: 1, borderRadius: radius.sm, backgroundColor: '#eee7da99', paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center' },
  tileNum: { fontFamily: fonts.black, fontSize: 20, color: colors.primary, fontVariant: ['tabular-nums'] },
  tileLabel: { fontSize: 11, fontFamily: fonts.bold, color: colors.mutedForeground },
});
