import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDot, Clock, type LucideIcon } from 'lucide-react-native';
import type { Course, StudentProjectAssignment } from '@workspace/api-client-react';
import {
  addDays, daysBetween, formatHours, formatIndiaDate, heatmapWeeks, loggingStreak, toDateKey,
  type ConceptStat, type LogPoint, type ModuleRow, type ModuleRowState,
} from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { CHART, tone } from './chart';
import { EmptyBlock, Segmented } from './parts';

// Native ports of artifacts/adhyayaan/src/components/dashboard/insights.tsx.

const HEAT = [
  { max: 0, label: 'No log', color: colors.secondary },
  { max: 1, label: 'Under 1 h', color: 'rgba(58,74,168,0.25)' },
  { max: 2, label: '1–2 h', color: 'rgba(58,74,168,0.5)' },
  { max: 4, label: '2–4 h', color: 'rgba(58,74,168,0.75)' },
  { max: Infinity, label: '4 h or more', color: CHART.navy },
];
const heatColor = (h: number) => (h <= 0 ? HEAT[0]! : HEAT.find((s, i) => i > 0 && h < s.max) ?? HEAT[4]!).color;
const DAYS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

export function ActivityHeatmap({ logs, today, weeks = 12 }: { logs: LogPoint[]; today: string; weeks?: number }) {
  const grid = useMemo(() => heatmapWeeks(logs, today, weeks), [logs, today, weeks]);
  const [picked, setPicked] = useState<{ date: string; hours: number } | null>(null);
  const windowStart = addDays(today, -27);
  const recent = logs.filter((l) => l.date >= windowStart && l.date <= today);
  const activeDays = new Set(recent.map((l) => l.date)).size;
  const recentHours = recent.reduce((s, l) => s + l.hours, 0);
  const streak = loggingStreak(logs, today);
  const loggedDays = grid.flat().filter((c) => c.hours > 0).length;
  const stats: [string, string, string][] = [
    ['Current streak', `${streak}`, streak === 1 ? 'day' : 'days'],
    ['Active days', `${activeDays}`, 'of last 28'],
    ['Per active day', activeDays ? formatHours(Math.round((recentHours / activeDays) * 10) / 10) : '0', 'h, last 28'],
  ];
  return (
    <View style={styles.gap}>
      <View style={styles.statRow}>
        {stats.map(([k, v, u]) => (
          <View key={k} style={styles.stat}>
            <T variant="small" numberOfLines={1} style={styles.statLabel}>{k}</T>
            <T style={styles.statValue}>{v} <T variant="small" style={styles.statUnit}>{u}</T></T>
          </View>
        ))}
      </View>
      <View style={styles.heatRow} accessible accessibilityLabel={`Daily work logs over the last ${weeks} weeks: hours logged on ${loggedDays} days. Current streak ${streak} days.`}>
        <View style={styles.dayLabels}>{DAYS.map((d, i) => <T key={i} style={styles.dayLabel}>{d}</T>)}</View>
        <View style={styles.heatGrid}>
          {grid.map((week, wi) => (
            <View key={wi} style={styles.heatCol}>
              {week.map((c) => (
                <Pressable
                  key={c.date}
                  disabled={c.future}
                  onPress={() => setPicked(c)}
                  style={[styles.cell, { backgroundColor: c.future ? 'transparent' : heatColor(c.hours) }, c.date === today && styles.cellToday]}
                />
              ))}
            </View>
          ))}
        </View>
      </View>
      <View style={styles.heatFoot}>
        <T variant="small" style={styles.flex} accessibilityLiveRegion="polite">
          {picked ? `${formatIndiaDate(picked.date, true)} · ${picked.hours ? `${formatHours(picked.hours)} h logged` : 'no log'}` : 'Tap a day to see its hours'}
        </T>
        <View style={styles.scale} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <T variant="small" style={styles.tiny}>Less</T>
          {HEAT.map((s) => <View key={s.label} style={[styles.scaleBox, { backgroundColor: s.color }]} />)}
          <T variant="small" style={styles.tiny}>More</T>
        </View>
      </View>
    </View>
  );
}

export function ConceptList({ concepts, limit = 6 }: { concepts: ConceptStat[]; limit?: number }) {
  return (
    <View style={styles.gap}>
      {concepts.slice(0, limit).map((c) => (
        <View key={c.concept} accessible accessibilityLabel={`${c.concept}: ${c.correct} of ${c.total} answers correct, ${c.percent}%`}>
          <View style={styles.between}>
            <T numberOfLines={1} style={[styles.flex, styles.body14]}>{c.concept}</T>
            <T style={styles.body14}><T style={styles.strong}>{c.percent}%</T> <T variant="small">{c.correct}/{c.total}</T></T>
          </View>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(c.percent, 2)}%`, backgroundColor: c.percent < 50 ? colors.accent : CHART.navy }]} /></View>
        </View>
      ))}
      {concepts.length > limit ? <T variant="small">+{concepts.length - limit} more concepts practised</T> : null}
    </View>
  );
}

const STATE: Record<ModuleRowState, { label: string; t: { bg: string; fg: string }; Icon: LucideIcon }> = {
  done: { label: 'Done', t: tone.good, Icon: CheckCircle2 },
  overdue: { label: 'Overdue', t: tone.bad, Icon: AlertTriangle },
  current: { label: 'This window', t: tone.primary, Icon: CircleDot },
  upcoming: { label: 'Scheduled', t: tone.neutral, Icon: Clock },
};

export function StatusChip({ text, t, Icon }: { text: string; t: { bg: string; fg: string }; Icon: LucideIcon }) {
  return (
    <View style={[styles.chip, { backgroundColor: t.bg }]}>
      <Icon size={13} color={t.fg} />
      <T style={[styles.chipText, { color: t.fg }]}>{text}</T>
    </View>
  );
}

type Filter = 'all' | 'remaining' | 'overdue';

/** The web's sortable table becomes a filtered list on a phone (as the web's own narrow layout does). */
export function ModuleSchedule({ rows }: { rows: ModuleRow[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  if (!rows.length) return <EmptyBlock>This pathway has no module schedule yet.</EmptyBlock>;
  const counts = { all: rows.length, remaining: rows.filter((r) => r.state !== 'done').length, overdue: rows.filter((r) => r.state === 'overdue').length };
  const totalHours = rows.reduce((s, r) => s + r.hours, 0);
  const shown = rows.filter((r) => filter === 'all' || (filter === 'remaining' ? r.state !== 'done' : r.state === 'overdue'));
  return (
    <View style={styles.gap}>
      <Segmented<Filter> value={filter} onChange={setFilter} label="Filter modules" options={[
        { value: 'all', label: `All ${counts.all}` }, { value: 'remaining', label: `Remaining ${counts.remaining}` }, { value: 'overdue', label: `Overdue ${counts.overdue}` },
      ]} />
      <T variant="small">{formatHours(Math.round(totalHours))} h planned in total</T>
      {shown.length === 0 ? <EmptyBlock>{filter === 'overdue' ? 'No overdue modules.' : 'Every module is done.'}</EmptyBlock> : (
        <View>
          {shown.map((r) => {
            const s = STATE[r.state];
            return (
              <View key={r.id} style={[styles.moduleRow, r.next && styles.moduleNext]}>
                <T variant="small" style={styles.moduleN}>{r.n}</T>
                <View style={styles.flex}>
                  <T style={[styles.body14, r.state === 'done' && { color: colors.mutedForeground }]}>{r.title}</T>
                  <T variant="small" style={styles.tinyText}>{r.weeks} · ends {formatIndiaDate(r.end)} · {formatHours(r.hours)} h</T>
                  {r.next ? <T style={styles.upNext}>Up next</T> : null}
                </View>
                <StatusChip text={s.label} t={s.t} Icon={s.Icon} />
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function AssignmentList({ items, today, showCourse }: { items: StudentProjectAssignment[]; today: string; showCourse: boolean }) {
  const sorted = [...items].sort((a, b) => {
    const open = (x: StudentProjectAssignment) => (x.latestSubmission ? 1 : 0);
    return open(a) - open(b) || (toDateKey(a.dueAt) || '9999').localeCompare(toDateKey(b.dueAt) || '9999');
  });
  return (
    <View>
      {sorted.slice(0, 5).map((a) => {
        const due = toDateKey(a.dueAt);
        const left = due ? daysBetween(today, due) : null;
        const submitted = !!a.latestSubmission;
        const overdue = !submitted && left !== null && left < 0;
        const status = submitted
          ? { text: a.latestSubmission!.version > 1 ? `Submitted v${a.latestSubmission!.version}` : 'Submitted', t: tone.good, Icon: CheckCircle2 }
          : overdue ? { text: 'Overdue', t: tone.bad, Icon: AlertTriangle } : { text: 'To do', t: tone.neutral, Icon: Clock };
        const when = due ? (left === null ? `Due ${formatIndiaDate(due)}` : left === 0 ? 'Due today' : left > 0 ? `Due in ${left} ${left === 1 ? 'day' : 'days'} · ${formatIndiaDate(due)}` : `Was due ${formatIndiaDate(due)}`) : 'No due date';
        return (
          <View key={a.targetId} style={styles.listRow}>
            <View style={styles.flex}>
              <T numberOfLines={2} style={styles.rowTitle}>{a.title}</T>
              <T variant="small" numberOfLines={1} style={styles.tinyText}>{showCourse ? `${a.courseTitle} · ` : ''}{when}</T>
            </View>
            <StatusChip text={status.text} t={status.t} Icon={status.Icon} />
          </View>
        );
      })}
    </View>
  );
}

export function RecommendationList({ courses, limit }: { courses: Course[]; limit?: number }) {
  return (
    <View>
      {courses.slice(0, limit).map((c) => (
        <Pressable key={c.id} accessibilityRole="link" onPress={() => router.push(`/courses/${c.id}` as never)} style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
          <View style={styles.flex}>
            <T numberOfLines={1} style={styles.rowTitle}>{c.title}</T>
            <T variant="small" numberOfLines={1} style={styles.tinyText}>{c.category} · {c.hours} h · {c.mode}</T>
          </View>
          <ArrowRight size={16} color={colors.mutedForeground} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.md },
  between: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  body14: { fontSize: 14, lineHeight: 20 },
  strong: { fontFamily: fonts.bold, color: colors.primary, fontSize: 14 },
  tiny: { fontSize: 11 },
  tinyText: { fontSize: 12, lineHeight: 17 },
  statRow: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, minWidth: 0, borderRadius: radius.md, backgroundColor: '#f2ede3', paddingHorizontal: space.md, paddingVertical: space.sm },
  statLabel: { fontSize: 11 },
  statValue: { fontFamily: fonts.bold, fontSize: 20, color: colors.primary },
  statUnit: { fontSize: 11, fontFamily: fonts.regular },
  heatRow: { flexDirection: 'row', gap: 6 },
  dayLabels: { gap: 3 },
  dayLabel: { height: 14, fontSize: 9, lineHeight: 14, color: colors.mutedForeground },
  heatGrid: { flex: 1, flexDirection: 'row', gap: 3 },
  heatCol: { flex: 1, gap: 3 },
  cell: { height: 14, borderRadius: 3 },
  cellToday: { borderWidth: 1.5, borderColor: colors.primary },
  heatFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  scale: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  scaleBox: { width: 10, height: 10, borderRadius: 3 },
  track: { height: 6, borderRadius: 999, backgroundColor: colors.secondary, overflow: 'hidden', marginTop: 6 },
  fill: { height: '100%', borderRadius: 999 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  chipText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  moduleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  moduleNext: { backgroundColor: 'rgba(32,43,111,0.03)' },
  moduleN: { width: 22, paddingTop: 1 },
  upNext: { fontFamily: fonts.bold, fontSize: 11, color: colors.accent },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.7 },
});
