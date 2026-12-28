import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Activity, ChartNoAxesCombined, ChevronRight, CircleAlert, FolderGit2, Target, TrendingDown, TrendingUp, Users } from 'lucide-react-native';
import { average, formatHours, guideDaysBetween, guideFromKey, guideToday, pct, weeklyHours, WEEKS, type Pace, type Summary } from '../../../src/shared';
import { colors, fonts, radius, space } from '../../../src/theme';
import { T } from '../../../src/ui/Text';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { useGuideData } from '../../../src/components/guide/data';
import { Avatar, Chips, GPanel, GuideHero, HourBars, Kpi, KpiGrid, Muted, PlanBar, SearchBox, SectionHead } from '../../../src/components/guide/Parts';
import { PaceMap } from '../../../src/components/guide/PaceMap';

// Port of GuideStudentsPage in artifacts/adhyayaan/src/pages/guide-students.tsx. On a phone the roster and a
// learner's profile are separate screens (/guide/students/[learnerId]), as the web does below its lg breakpoint.

const open = (id: string) => router.push(`/guide/students/${id}`);

function CohortPulse({ summaries }: { summaries: Summary[] }) {
  const withPathways = summaries.filter((x) => x.completion !== null);
  const avgCompletion = average(withPathways.map((x) => x.completion!));
  const avgExpected = average(withPathways.map((x) => x.expected!));
  const weeks = weeklyHours(summaries.flatMap((x) => x.logs));
  const thisWeek = weeks.at(-1)!.hours;
  const lastWeek = weeks.at(-2)!.hours;
  const active = summaries.filter((x) => x.lastLog && guideDaysBetween(guideFromKey(x.lastLog), guideToday()) < 7).length;
  const scores = summaries.flatMap((x) => x.projectScores);
  const assigned = summaries.reduce((n, x) => n + x.projects.length, 0);
  const submitted = summaries.reduce((n, x) => n + x.projects.filter((p) => p.target.latestSubmission).length, 0);
  const attention = summaries.filter((x) => x.flags.length).length;
  const points = summaries.flatMap((x) => x.learner.courses.map((c) => ({
    id: x.learner.id, name: x.learner.name, course: c.courseTitle, x: c.pacing.expectedPercent, y: c.pacing.completedPercent, status: c.pacing.status as Pace,
  })));
  const Trend = thisWeek >= lastWeek ? TrendingUp : TrendingDown;
  return (
    <>
      <SectionHead kicker="01 / Cohort pulse" title="How your learners are moving" color={colors.ledger} note="Signals for support, not a ranking." />
      <KpiGrid>
        <Kpi tone="navy" icon={Users} label="Assigned learners" value={summaries.length} detail={`${summaries.reduce((n, x) => n + x.learner.courses.length, 0)} pathways`} />
        <Kpi tone="teal" icon={Target} label="Average completion" value={pct(avgCompletion)} detail={avgExpected === null ? 'No pathways yet' : `${Math.round(avgExpected)}% expected by now`} />
        <Kpi tone="turmeric" icon={Activity} label="Hours this week" value={formatHours(thisWeek)}
          detail={<View style={s.row}><Trend size={14} color={thisWeek >= lastWeek ? colors.ledger : colors.accent} /><T variant="small" style={s.tiny}>{formatHours(lastWeek)} last week · {active} active</T></View>} />
        <Kpi tone="navy" icon={FolderGit2} label="Project reviews" value={scores.length ? `${Math.round(average(scores)!)}` : '—'} detail={assigned ? `avg AI score · ${submitted}/${assigned} submitted` : 'No projects assigned'} />
        <Kpi tone="coral" icon={CircleAlert} label="Need a check-in" value={attention} detail={attention ? 'see flags in the roster' : 'nothing flagged'} />
      </KpiGrid>
      <GPanel kicker="Each dot is one pathway" title="Pace map" icon={ChartNoAxesCombined}>
        {points.length ? <PaceMap points={points} onOpen={open} /> : <Muted>No pathway progress yet.</Muted>}
      </GPanel>
      <GPanel kicker={`Last ${WEEKS} weeks`} title="Logged practical hours" icon={Activity}>
        <HourBars data={weeks} every={2} height={200} label={`Hours logged by all learners per week: ${weeks.map((w) => `week of ${w.label}, ${w.hours} hours`).join('; ')}`} />
      </GPanel>
    </>
  );
}

type Filter = 'all' | 'attention' | 'behind' | 'quiet';
const quiet = (x: Summary) => x.flags.some((f) => f.key === 'quiet');

function Roster({ summaries }: { summaries: Summary[] }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const counts: Record<Filter, number> = {
    all: summaries.length,
    attention: summaries.filter((x) => x.flags.length).length,
    behind: summaries.filter((x) => x.pace === 'behind').length,
    quiet: summaries.filter(quiet).length,
  };
  const needle = search.trim().toLowerCase();
  const visible = summaries.filter((x) => {
    if (filter === 'attention' && !x.flags.length) return false;
    if (filter === 'behind' && x.pace !== 'behind') return false;
    if (filter === 'quiet' && !quiet(x)) return false;
    if (!needle) return true;
    const l = x.learner;
    return [l.name, l.email, l.college, l.discipline, ...l.courses.map((c) => c.courseTitle)].some((v) => v.toLowerCase().includes(needle));
  });
  const options: { id: Filter; label: string }[] = [
    { id: 'all', label: `All · ${counts.all}` },
    { id: 'attention', label: `Needs check-in · ${counts.attention}` },
    { id: 'behind', label: `Behind plan · ${counts.behind}` },
    { id: 'quiet', label: `Quiet 7+ days · ${counts.quiet}` },
  ];
  return (
    <View style={s.roster} accessibilityLabel="Learner roster">
      <View style={s.rosterHead}>
        <View style={s.between}><T variant="h3">Learners</T><View style={s.count}><T style={s.countText}>{summaries.length}</T></View></View>
        <SearchBox value={search} onChange={setSearch} placeholder="Name, college or pathway" label="Search learners" />
        <Chips value={filter} options={options} onChange={setFilter} label="Filter learners" />
      </View>
      {visible.length ? visible.map((x, i) => (
        <Pressable key={x.learner.id} onPress={() => open(x.learner.id)} accessibilityRole="link" accessibilityLabel={`${x.learner.name}${x.flags.length ? `, ${x.flags.length} flags` : ''}`}
          style={({ pressed }) => [s.item, i > 0 && s.rule, pressed && { backgroundColor: colors.secondary }]}>
          <Avatar name={x.learner.name} />
          <View style={s.flex}>
            <View style={s.between}>
              <T numberOfLines={1} style={[s.name, s.flex]}>{x.learner.name}</T>
              {x.flags.length ? <View style={s.flagPill}><CircleAlert size={12} color={colors.accent} /><T style={s.flagText}>{x.flags.length}</T></View> : null}
            </View>
            <T numberOfLines={1} variant="small" style={s.tiny}>{x.learner.courses.map((c) => c.courseTitle).join(' · ') || 'No pathway yet'}</T>
            <View style={s.row}>
              <View style={s.flex}><PlanBar completion={x.completion} expected={x.expected} small /></View>
              <T style={s.pct}>{pct(x.completion)}</T>
            </View>
          </View>
          <ChevronRight size={16} color={colors.mutedForeground} />
        </Pressable>
      )) : <View style={s.none}><T variant="small">No learners match.</T></View>}
    </View>
  );
}

export default function GuideStudents() {
  const { dashboard, summaries, refetch, refreshing, partial } = useGuideData();
  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <GuideHero kicker="Guide workspace / Students overview" title="Every learner, in one view."
        sub="Pace, practical hours, study signals, projects and conversations for each learner assigned to you, with prompts for who to check in with." />
      {dashboard.isLoading ? <CardSkeletons n={3} />
        : dashboard.isError ? <ErrorPanel error={dashboard.error} onRetry={() => dashboard.refetch()} />
          : !summaries.length ? <Empty title="No learners assigned yet" body="Learners appear here when the programme team assigns them to you." />
            : <>
              <CohortPulse summaries={summaries} />
              <SectionHead kicker="02 / Learner profiles" title="Open a learner for the full picture" />
              <Roster summaries={summaries} />
              {partial ? <T variant="small" style={s.tiny}>Some project or mentorship details could not be loaded, so those sections may be incomplete.</T> : null}
            </>}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tiny: { fontSize: 12, lineHeight: 17 },
  roster: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' },
  rosterHead: { padding: space.lg, gap: space.md, borderBottomWidth: 1, borderColor: colors.border },
  count: { backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 1 },
  countText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  rule: { borderTopWidth: 1, borderColor: colors.border },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  flagPill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#fbe6e0', borderRadius: radius.full, paddingHorizontal: 6 },
  flagText: { fontFamily: fonts.bold, fontSize: 10, color: colors.accent },
  pct: { width: 38, textAlign: 'right', fontFamily: fonts.bold, fontSize: 11, color: colors.foreground },
  none: { padding: space.xl, alignItems: 'center' },
});
