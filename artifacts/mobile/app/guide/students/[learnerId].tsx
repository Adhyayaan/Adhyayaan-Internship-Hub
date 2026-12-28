import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Activity, BookOpenCheck, Brain, CalendarClock, Clock3, ExternalLink, FileText, FolderGit2, GraduationCap, Mail, MessagesSquare,
  NotebookPen, ShieldCheck, Sparkles, Target,
} from 'lucide-react-native';
import type { GuideCourseProgress } from '@workspace/api-client-react';
import { ago, formatHours, guideFromKey, guideToday, ordinal, pacingLabel, pct, indiaToday, streaks, weeklyHours, type Pace, type ProjectRow, type Summary } from '../../../src/shared';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { ActivityHeatmap } from '../../../src/components/dashboard/insights';
import { CHART, tone } from '../../../src/components/dashboard/chart';
import { fmtDay, useGuideData } from '../../../src/components/guide/data';
import { safeLink } from '../../../src/components/guide/files';
import { Avatar, FileLink, Fill, FlagList, FootLink, GPanel, HourBars, Kpi, KpiGrid, Muted, PaceChip, Pill, PlanBar, StatRow } from '../../../src/components/guide/Parts';
import { LearnerProfileSummary } from '../../../src/components/guide/ProfileSummary';

// StudentDetail in artifacts/adhyayaan/src/pages/guide-students.tsx.

function ModuleTrack({ course }: { course: GuideCourseProgress }) {
  const today = guideToday();
  const modules = course.pacing.moduleSchedule;
  const expectedDone = modules.filter((m) => guideFromKey(m.endDate) < today).length;
  if (!modules.length) return null;
  const late = course.completedModules < expectedDone;
  return (
    <View style={s.gap6}>
      <View style={s.track} accessible accessibilityLabel={`${course.completedModules} of ${modules.length} modules complete; ${expectedDone} expected by now.`}>
        {modules.map((m, i) => (
          <View key={m.moduleId} style={[s.seg, { backgroundColor: i < course.completedModules ? (late ? CHART.coral : CHART.teal) : colors.secondary }]}>
            {i === expectedDone - 1 ? <View style={s.segMark} /> : null}
          </View>
        ))}
      </View>
      <T variant="small" style={s.micro}>{course.completedModules}/{modules.length} modules · {expectedDone} expected by now</T>
    </View>
  );
}

function PathwaySubmission({ course }: { course: GuideCourseProgress }) {
  const [open, setOpen] = useState(false);
  const link = safeLink(course.projectUrl);
  const files = course.portfolioFiles;
  if (!link && !course.reflection && !files.length) return <T variant="small" style={s.micro}>No project link, reflection or portfolio files yet.</T>;
  return (
    <View style={s.sub}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.subHead}>
        <FileText size={16} color={colors.ledger} />
        <T style={[s.flex, s.subTitle]}>Reflection and portfolio{files.length ? ` · ${files.length} ${files.length === 1 ? 'file' : 'files'}` : ''}</T>
        <T style={s.show}>{open ? 'Hide' : 'Show'}</T>
      </Pressable>
      {open ? (
        <View style={s.subBody}>
          {link ? <Button variant="link" icon={ExternalLink} onPress={() => void Linking.openURL(link)} style={s.left}>Open project link</Button> : null}
          {course.reflection ? <View><T style={s.label}>REFLECTION</T><T style={s.body}>{course.reflection}</T></View> : null}
          {files.map((f) => <FileLink key={f.id} id={f.id} url={f.downloadUrl} name={f.fileName} size={f.size} />)}
        </View>
      ) : null}
    </View>
  );
}

function Signal({ icon: Icon, label, value, percent, hint }: { icon: typeof Brain; label: string; value: string; percent?: number | null; hint: string }) {
  return (
    <View style={s.gap6}>
      <View style={s.between}><View style={s.row}><Icon size={16} color={colors.ledger} /><T style={s.signal}>{label}</T></View><T style={s.value}>{value}</T></View>
      {percent !== undefined ? <Fill value={percent ?? 0} /> : null}
      <T variant="small" style={s.micro}>{hint}</T>
    </View>
  );
}

function projectState(row: ProjectRow) {
  const sub = row.target.latestSubmission;
  if (!sub) {
    const overdue = row.assignment.dueAt && new Date(row.assignment.dueAt).getTime() < Date.now();
    return overdue ? { label: 'Overdue', ...tone.bad } : { label: 'Not submitted', ...tone.neutral };
  }
  if (sub.evaluationStatus === 'pending') return { label: 'AI review running', bg: 'rgba(240,169,25,0.25)', fg: colors.primary };
  if (sub.evaluationStatus === 'failed') return { label: 'Review failed', ...tone.bad };
  return { label: 'Reviewed', ...tone.good };
}

function Detail({ summary }: { summary: Summary }) {
  const { learner } = summary;
  const weeks = weeklyHours(summary.logs, 10);
  const { activeDays, longest } = streaks(summary.logs);
  const firstThread = summary.threads[0];
  const heatLogs = summary.logs.map((l) => ({ date: l.date.slice(0, 10), hours: l.hours, enrollmentId: '' }));
  return (
    <>
      <View style={s.header}>
        <View style={s.cover}><View style={s.strip}><View style={[s.f3, { backgroundColor: colors.accent }]} /><View style={[s.f2, { backgroundColor: colors.turmeric }]} /><View style={[s.f2, { backgroundColor: colors.ledger }]} /></View></View>
        <View style={s.headerBody}>
          <View style={s.lift}><Avatar name={learner.name} size={80} /></View>
          <T style={s.name} accessibilityRole="header">{learner.name}</T>
          <T variant="small">{[learner.discipline, learner.college].filter(Boolean).join(' · ') || 'Profile not completed'}</T>
          <PaceChip pace={summary.pace} />
          <View style={s.facts}>
            <Pressable onPress={() => void Linking.openURL(`mailto:${learner.email}`)} accessibilityRole="link" style={s.row}><Mail size={16} color={colors.mutedForeground} /><T style={s.email}>{learner.email}</T></Pressable>
            <View style={s.row}><GraduationCap size={16} color={colors.mutedForeground} /><T variant="small">{learner.courses.length} {learner.courses.length === 1 ? 'pathway' : 'pathways'}</T></View>
            <View style={s.row}><CalendarClock size={16} color={colors.mutedForeground} /><T variant="small">{summary.lastLog ? `Last logbook entry ${ago(summary.lastLog)}` : 'No logbook entries yet'}</T></View>
          </View>
          <View style={s.actions}>
            {firstThread ? <Button size="sm" icon={MessagesSquare} onPress={() => router.push(`/mentorship/${firstThread.enrollmentId}`)}>{`Message${summary.unread ? ` · ${summary.unread} new` : ''}`}</Button> : null}
            <Button size="sm" variant="outline" icon={NotebookPen} onPress={() => router.push('/guide/logbook')}>Logbook</Button>
            <Button size="sm" variant="outline" icon={FolderGit2} onPress={() => router.push('/guide/projects')}>Projects</Button>
          </View>
        </View>
      </View>

      {summary.flags.length ? <FlagList flags={summary.flags} /> : null}

      <KpiGrid>
        <Kpi tone="teal" icon={Target} label="Completion" value={pct(summary.completion)} detail={summary.expected === null ? 'No pathway yet' : `${Math.round(summary.expected)}% expected by now`} />
        <Kpi tone="turmeric" icon={Clock3} label="Practical hours" value={formatHours(summary.hours)} detail={`of ${summary.target} h assigned`} />
        <Kpi tone="navy" icon={Brain} label="Practice average" value={pct(summary.practiceAverage)} detail={`${summary.practiceRuns} ${summary.practiceRuns === 1 ? 'attempt' : 'attempts'}`} />
        <Kpi tone="coral" icon={Sparkles} label="Project AI score" value={summary.projectAverage === null ? '—' : Math.round(summary.projectAverage)} detail={summary.projects.length ? `${summary.projectScores.length} of ${summary.projects.length} reviewed` : 'No projects assigned'} />
      </KpiGrid>

      {learner.courses.length ? (
        <GPanel kicker="Course plan" title="Pathways" icon={GraduationCap}>
          {learner.courses.map((c) => (
            <View key={c.enrollmentId} style={s.pathway}>
              <T style={s.pathTitle}>{c.courseTitle}</T>
              <T variant="small" style={s.tiny}>{c.hours}-hour pathway · {fmtDay(c.pacing.startDate)} → {fmtDay(c.pacing.targetDate)}</T>
              <View style={s.row}><PaceChip pace={c.pacing.status as Pace} /><T variant="small" style={s.tiny}>{pacingLabel(c.pacing.status, c.pacing.deltaDays)}</T></View>
              <View style={s.row}>
                <View style={s.flex}><PlanBar completion={c.pacing.completedPercent} expected={c.pacing.expectedPercent} /></View>
                <T style={s.value}>{c.pacing.completedPercent}% <T variant="small" style={s.tiny}>/ {c.pacing.expectedPercent}%</T></T>
              </View>
              <ModuleTrack course={c} />
              {c.pacing.cohortPercentile !== null ? <T variant="small" style={s.micro}>Course progress is around the {ordinal(c.pacing.cohortPercentile)} percentile of learners who started on the same date. This compares progress only, not ability.</T> : null}
              <PathwaySubmission course={c} />
            </View>
          ))}
          <T variant="small" style={s.micro}>Navy marker: where the course plan expects the learner today.</T>
        </GPanel>
      ) : null}

      <GPanel kicker="Logbook" title="Practical activity" icon={Activity}>
        <ActivityHeatmap logs={heatLogs} today={indiaToday()} />
        <StatRow items={[['Entries', summary.logs.length], ['Active days', activeDays], ['Longest streak', `${longest} d`]]} />
        {weeks.every((w) => !w.hours) ? <Muted>No hours logged in the last 10 weeks.</Muted>
          : <HourBars data={weeks} every={2} height={150} label={`Hours logged per week: ${weeks.map((w) => `${w.label} ${w.hours} hours`).join('; ')}`} />}
      </GPanel>

      <GPanel kicker="Study" title="Learning signals" icon={BookOpenCheck}>
        <Signal icon={BookOpenCheck} label="Lessons read" value={String(summary.lessonsRead)} hint="Study book lessons marked as read" />
        <Signal icon={ShieldCheck} label="Teach-back checks" value={summary.checks ? `${summary.secure}/${summary.checks} secure` : '0'} percent={summary.checks ? (summary.secure / summary.checks) * 100 : null} hint="Checks where Adhya judged the explanation secure" />
        <Signal icon={Brain} label="Practice average" value={pct(summary.practiceAverage)} percent={summary.practiceAverage} hint={`${summary.practiceRuns} scored practice ${summary.practiceRuns === 1 ? 'attempt' : 'attempts'}`} />
        {summary.logs.length ? (
          <View style={s.latest}>
            <T style={s.label}>LATEST LOGBOOK ENTRIES</T>
            {summary.logs.slice(0, 3).map((log) => (
              <View key={log.id} style={s.logCard}>
                <View style={s.between}><T style={s.value}>{fmtDay(log.date)} · {formatHours(log.hours)} h</T><T numberOfLines={1} variant="small" style={[s.tiny, s.shrink]}>{log.courseTitle}</T></View>
                <T numberOfLines={2} style={s.body}>{log.activity}</T>
                {log.learning ? <T numberOfLines={1} variant="small" style={s.tiny}>Learnt: {log.learning}</T> : null}
              </View>
            ))}
          </View>
        ) : null}
      </GPanel>

      <GPanel kicker="Assigned work" title="Projects" icon={FolderGit2} action={<FootLink label="Open" onPress={() => router.push('/guide/projects')} />}>
        {summary.projects.length ? summary.projects.map((row) => {
          const st = projectState(row);
          const sub = row.target.latestSubmission;
          const score = sub?.evaluation?.overallScore ?? null;
          return (
            <View key={row.target.id} style={s.pathway}>
              <View style={s.between}><T numberOfLines={2} style={[s.pathTitle, s.flex]}>{row.assignment.title}</T><Pill text={st.label} bg={st.bg} fg={st.fg} /></View>
              <T variant="small" style={s.tiny}>{row.assignment.courseTitle}{row.assignment.dueAt ? ` · due ${fmtDay(row.assignment.dueAt)}` : ''}{sub ? ` · v${sub.version} submitted ${fmtDay(sub.submittedAt)}` : ''}</T>
              {score !== null ? <View style={s.row}><View style={s.flex}><Fill value={score} label={`AI review score ${score} out of 100`} /></View><T style={s.value}>{score}<T variant="small" style={s.micro}>/100</T></T></View> : null}
            </View>
          );
        }) : <Muted>No projects assigned to this learner yet.</Muted>}
        <T variant="small" style={s.micro}>AI scores are review drafts, not grades.</T>
      </GPanel>

      <GPanel kicker="Conversations" title="Mentorship" icon={MessagesSquare}>
        {summary.threads.length ? (
          <>
            <StatRow items={[['Messages', summary.messages], ['Unread', summary.unread], ['Last contact', summary.lastMessageAt ? ago(summary.lastMessageAt) : '—']]} />
            {summary.threads.map((t) => (
              <Pressable key={t.enrollmentId} onPress={() => router.push(`/mentorship/${t.enrollmentId}`)} accessibilityRole="link" style={({ pressed }) => [s.pathway, pressed && { backgroundColor: colors.secondary }]}>
                <View style={s.between}><T numberOfLines={1} style={[s.value, s.flex]}>{t.courseTitle}</T>{t.unreadCount > 0 ? <Pill text={`${t.unreadCount} new`} bg={colors.accent} fg={colors.accentForeground} /> : null}</View>
                <T numberOfLines={2} style={s.body}>{t.lastMessagePreview ?? 'No messages yet. Start the conversation.'}</T>
                {t.lastMessageAt ? <T variant="small" style={s.micro}>{ago(t.lastMessageAt)}</T> : null}
              </Pressable>
            ))}
          </>
        ) : <Muted>No mentorship conversation yet.</Muted>}
      </GPanel>

      <LearnerProfileSummary learnerId={learner.id} />

      <GPanel kicker="Audited access" title="Earlier assessment reports" icon={FileText}>
        {learner.reports.length ? [...learner.reports].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).map((r) => (
          <Pressable key={r.id} onPress={() => router.push(`/guide/learners/${learner.id}/reports/${r.id}`)} accessibilityRole="link" style={({ pressed }) => [s.report, pressed && { backgroundColor: colors.secondary }]}>
            <FileText size={16} color={colors.ledger} />
            <T style={[s.value, s.flex]}>Version {r.version} · {fmtDay(r.completedAt)}</T>
            <ExternalLink size={16} color={colors.mutedForeground} />
          </Pressable>
        )) : <T variant="small">No saved learning reports.</T>}
        <T variant="small" style={s.micro}>Opening a report is recorded. Use it to support the learner, not to rank them.</T>
      </GPanel>
    </>
  );
}

export default function GuideStudent() {
  const { learnerId = '' } = useLocalSearchParams<{ learnerId: string }>();
  const { dashboard, summaries, refetch, refreshing, partial } = useGuideData();
  const summary = summaries.find((x) => x.learner.id === learnerId);
  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <BackLink label="All learners" fallback="/guide/students" />
      {dashboard.isLoading ? <CardSkeletons n={3} />
        : dashboard.isError ? <ErrorPanel error={dashboard.error} onRetry={() => dashboard.refetch()} />
          : !summary ? <Empty title="Learner not found" body="This learner is not assigned to you, or is no longer in your list." action={<Button variant="outline" onPress={() => router.replace('/guide/students')}>All learners</Button>} />
            : <>
              <Detail summary={summary} />
              {partial ? <T variant="small" style={s.tiny}>Some project or mentorship details could not be loaded, so those sections may be incomplete.</T> : null}
            </>}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, textAlign: 'right' },
  f3: { flex: 3 },
  f2: { flex: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  gap6: { gap: 6 },
  left: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  tiny: { fontSize: 12, lineHeight: 17 },
  micro: { fontSize: 11, lineHeight: 16 },
  body: { fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, color: colors.mutedForeground },
  value: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  header: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' },
  cover: { height: 80, backgroundColor: colors.primary, justifyContent: 'flex-end' },
  strip: { flexDirection: 'row', height: 6 },
  headerBody: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: 6 },
  lift: { marginTop: -40 },
  name: { fontFamily: fonts.black, fontSize: 24, lineHeight: 29, color: colors.primary },
  facts: { gap: 6, marginTop: space.sm },
  email: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.sm },
  pathway: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: 'rgba(248,244,237,0.5)', padding: space.md, gap: 6 },
  pathTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  track: { flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 12, borderRadius: 3 },
  segMark: { position: 'absolute', right: -3, top: -4, width: 3, height: 20, borderRadius: 2, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.card },
  sub: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card },
  subHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: space.md },
  subTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  show: { fontSize: 12, color: colors.ledger },
  subBody: { borderTopWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  signal: { fontFamily: fonts.bold, fontSize: 14 },
  latest: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, gap: 8 },
  logCard: { backgroundColor: 'rgba(248,244,237,0.7)', borderRadius: radius.md, padding: space.md, gap: 2 },
  report: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md },
});
