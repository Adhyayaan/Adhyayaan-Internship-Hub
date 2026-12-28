import { useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { ChartNoAxesCombined, CircleAlert, Clock3, FolderGit2, MessagesSquare, NotebookPen, type LucideIcon } from 'lucide-react-native';
import { ago, average, courseHealth, formatHours, greeting, guideDaysBetween, guideFirstName, guideFromKey, guideToday, lastWeekDays, pct, plural } from '../../../src/shared';
import { colors, fonts, radius, space } from '../../../src/theme';
import { T } from '../../../src/ui/Text';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { useGuideData } from '../../../src/components/guide/data';
import { AllClear, Avatar, FootLink, GPanel, GuideHero, HeroStats, HourBars, Muted, SectionHead, StatRow } from '../../../src/components/guide/Parts';
import { CourseHealthCard } from '../../../src/components/guide/CourseHealthCard';

// Port of GuideDashboardPage in artifacts/adhyayaan/src/pages/guide.tsx.

const DAY = 86_400_000;

function QuickLink({ href, icon: Icon, label, value }: { href: Href; icon: LucideIcon; label: string; value: number }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="link" accessibilityLabel={`${label}: ${value}`} style={({ pressed }) => [s.quick, pressed && s.pressed]}>
      <View style={s.quickIcon}><Icon size={18} color={colors.primaryForeground} /></View>
      <T numberOfLines={2} style={s.quickLabel}>{label}</T>
      <T style={s.quickValue}>{value}</T>
    </Pressable>
  );
}

function FocusCard({ tone, icon: Icon, title, count, empty, footer, children }: { tone: 'coral' | 'navy' | 'teal'; icon: LucideIcon; title: string; count: number; empty: string; footer: ReactNode; children: ReactNode }) {
  const bar = { coral: colors.accent, navy: colors.primary, teal: colors.ledger }[tone];
  const chip = { coral: { bg: '#fbe6e0', fg: colors.accent }, navy: { bg: '#e4e6f1', fg: colors.primary }, teal: { bg: colors.ledgerSoft, fg: colors.ledger } }[tone];
  return (
    <View style={s.focus} accessibilityLabel={title}>
      <View style={[s.focusBar, { backgroundColor: bar }]} />
      <View style={s.focusHead}>
        <View style={[s.focusIcon, { backgroundColor: chip.bg }]}><Icon size={16} color={chip.fg} /></View>
        <T variant="h3" style={s.flex}>{title}</T>
        <View style={[s.count, { backgroundColor: chip.bg }]}><T style={[s.countText, { color: chip.fg }]}>{count}</T></View>
      </View>
      {count ? <View>{children}</View> : <AllClear>{empty}</AllClear>}
      <View style={s.focusFoot}>{footer}</View>
    </View>
  );
}

function FocusRow({ href, name, title, meta, aside }: { href: Href; name: string; title: string; meta: string; aside?: ReactNode }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="link" style={({ pressed }) => [s.focusRow, pressed && { backgroundColor: colors.secondary }]}>
      <Avatar name={name} />
      <View style={s.flex}>
        <T numberOfLines={1} style={s.rowTitle}>{title}</T>
        <T numberOfLines={1} variant="small" style={s.tiny}>{meta}</T>
      </View>
      {aside}
    </Pressable>
  );
}

const tag = (text: string, bg: string, fg: string) => <View style={[s.tag, { backgroundColor: bg }]}><T style={[s.tagText, { color: fg }]}>{text}</T></View>;

export default function GuideDashboard() {
  const { user, dashboard: q, summaries, projects, threads, refetch, refreshing, partial } = useGuideData();
  const data = q.data;
  const threadList = useMemo(() => threads.data ?? [], [threads.data]);
  const assignments = useMemo(() => projects.data?.assignments ?? [], [projects.data]);

  const checkIns = summaries.filter((x) => x.flags.length);
  const inbox = threadList.filter((t) => t.unreadCount > 0).sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  const unread = inbox.reduce((n, t) => n + t.unreadCount, 0);
  const submissions = assignments.flatMap((a) => a.targets.filter((t) => t.latestSubmission).map((t) => ({ assignment: a, target: t, submission: t.latestSubmission! })))
    .sort((a, b) => b.submission.submittedAt.localeCompare(a.submission.submittedAt));
  const recent = submissions.filter((x) => Date.now() - new Date(x.submission.submittedAt).getTime() < 14 * DAY);

  const logs = useMemo(() => summaries.flatMap((x) => x.logs.map((log) => ({ ...log, learner: x.learner, learnerId: x.learner.id }))).sort((a, b) => b.date.localeCompare(a.date)), [summaries]);
  const week = lastWeekDays(logs);
  const weekHours = week.reduce((n, d) => n + d.hours, 0);
  const weekEntries = logs.filter((l) => guideDaysBetween(guideFromKey(l.date), guideToday()) < 7);
  const weekLearners = new Set(weekEntries.map((l) => l.learnerId)).size;
  const courses = useMemo(() => courseHealth(data?.learners ?? []), [data]);

  if (!user) return null;
  const summary = !data ? 'Loading your learners…'
    : !summaries.length ? 'No learners are assigned to you yet.'
      : [checkIns.length ? `${plural(checkIns.length, 'learner')} could use a check-in` : 'No one is flagged for a check-in',
        unread ? plural(unread, 'unread message') : 'your inbox is clear',
        recent.length ? `${plural(recent.length, 'project submission')} in the last two weeks` : ''].filter(Boolean).join(' · ') + '.';

  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <GuideHero kicker={guideToday().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} title={`${greeting()}, ${guideFirstName(user.name)}.`} sub={summary}>
        {data && summaries.length ? <HeroStats items={[
          ['Learners', summaries.length],
          ['Hrs / week', formatHours(weekHours)],
          ['Avg done', pct(average(summaries.filter((x) => x.completion !== null).map((x) => x.completion!)))],
        ]} /> : null}
      </GuideHero>

      <View style={s.quickGrid} accessibilityLabel="Guide shortcuts">
        <QuickLink href="/guide/students" icon={ChartNoAxesCombined} label="Students overview" value={summaries.length} />
        <QuickLink href="/guide/logbook" icon={NotebookPen} label="Learner logbooks" value={weekEntries.length} />
        <QuickLink href="/guide/projects" icon={FolderGit2} label="Projects" value={recent.length} />
        <QuickLink href="/mentorship" icon={MessagesSquare} label="Mentorship" value={unread} />
      </View>

      {q.isLoading ? <CardSkeletons n={2} height={220} />
        : q.isError || !data ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
          : !summaries.length ? <Empty title="No learners assigned yet" body="Your assigned learners will appear here when the programme team adds them." />
            : <>
              <SectionHead kicker="01 / Today" title="What needs you" />
              <FocusCard tone="coral" icon={CircleAlert} title="Check-ins" count={checkIns.length} empty="Nobody is flagged right now." footer={<FootLink label="Open Students overview" onPress={() => router.push('/guide/students')} />}>
                {checkIns.slice(0, 5).map((x) => <FocusRow key={x.learner.id} href={`/guide/students/${x.learner.id}`} name={x.learner.name} title={x.learner.name} meta={x.flags[0]!.label}
                  aside={x.flags.length > 1 ? tag(`+${x.flags.length - 1}`, '#fbe6e0', colors.accent) : undefined} />)}
              </FocusCard>
              <FocusCard tone="navy" icon={MessagesSquare} title="Unread messages" count={inbox.length} empty="You're up to date with every learner." footer={<FootLink label="Open Mentorship" onPress={() => router.push('/mentorship')} />}>
                {inbox.slice(0, 5).map((t) => <FocusRow key={t.enrollmentId} href={`/mentorship/${t.enrollmentId}`} name={t.studentName} title={t.studentName} meta={t.lastMessagePreview ?? t.courseTitle}
                  aside={<View style={s.asideCol}>{tag(String(t.unreadCount), colors.accent, colors.accentForeground)}<T style={s.micro}>{ago(t.lastMessageAt)}</T></View>} />)}
              </FocusCard>
              <FocusCard tone="teal" icon={FolderGit2} title="New submissions" count={recent.length} empty="No project submissions in the last two weeks." footer={<FootLink label="Open Projects" onPress={() => router.push('/guide/projects')} />}>
                {recent.slice(0, 5).map(({ assignment, target, submission }) => {
                  const score = submission.evaluation?.overallScore ?? null;
                  return <FocusRow key={target.id} href="/guide/projects" name={target.learnerName} title={target.learnerName} meta={`${assignment.title} · ${ago(submission.submittedAt)}`}
                    aside={submission.evaluationStatus === 'pending' ? tag('Reviewing', 'rgba(240,169,25,0.25)', colors.primary)
                      : submission.evaluationStatus === 'failed' ? tag('Review failed', '#fbe6e0', colors.accent)
                        : score !== null ? <View style={s.asideCol}><T style={s.score}>{score}</T><T style={s.micro}>AI SCORE</T></View> : undefined} />;
                })}
              </FocusCard>

              <SectionHead kicker="02 / Courses" title="Course health" color={colors.ledger} note="Navy marker: where the course plan expects learners today." />
              {courses.map((c) => <CourseHealthCard key={c.id} course={c} />)}
              <T variant="small" style={s.tiny}>Pace compares progress with each course plan. It is a prompt for a check-in, not a measure of ability.</T>

              <SectionHead kicker="03 / Activity" title="What your learners did" color={colors.primary} />
              <GPanel kicker="Logbook" title="Latest entries" icon={NotebookPen} action={<FootLink label="All" onPress={() => router.push('/guide/logbook')} />}>
                {logs.length ? logs.slice(0, 5).map((log) => (
                  <Pressable key={log.id} onPress={() => router.push(`/guide/students/${log.learner.id}`)} accessibilityRole="link" accessibilityLabel={`Open ${log.learner.name}`} style={s.logRow}>
                    <Avatar name={log.learner.name} />
                    <View style={[s.flex, s.logCard]}>
                      <View style={s.between}><T numberOfLines={1} style={[s.rowTitle, s.flex]}>{log.learner.name}</T><T variant="small" style={s.tiny}>{ago(log.date)} · {formatHours(log.hours)} h</T></View>
                      <T numberOfLines={2} style={s.body}>{log.activity}</T>
                      <T numberOfLines={1} variant="small" style={s.micro}>{log.courseTitle}</T>
                    </View>
                  </Pressable>
                )) : <Muted>No logbook entries yet.</Muted>}
              </GPanel>
              <GPanel kicker="Last 7 days" title="This week" icon={Clock3}>
                <StatRow items={[['Hours', formatHours(weekHours)], ['Entries', weekEntries.length], ['Active', `${weekLearners}/${summaries.length}`]]} />
                {weekHours ? <HourBars data={week} label={`Hours logged each day: ${week.map((d) => `${d.label} ${d.hours} hours, ${plural(d.learners, 'learner')}`).join('; ')}`} />
                  : <Muted>No hours logged in the last 7 days.</Muted>}
              </GPanel>
              {partial ? <T variant="small" style={s.tiny} accessibilityLiveRegion="polite">Some project or mentorship details could not be loaded, so those lists may be incomplete.</T> : null}
            </>}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
  tiny: { fontSize: 12, lineHeight: 17 },
  micro: { fontSize: 10, lineHeight: 13, color: colors.mutedForeground },
  body: { fontSize: 14, lineHeight: 20 },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quick: { flexGrow: 1, flexBasis: '45%', minWidth: 140, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.md },
  quickIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { flex: 1, fontFamily: fonts.bold, fontSize: 13, lineHeight: 16, color: colors.primary },
  quickValue: { fontFamily: fonts.black, fontSize: 20, color: colors.primary },
  focus: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden', paddingHorizontal: space.sm, paddingTop: space.lg },
  focusBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  focusHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: space.sm, paddingBottom: space.md },
  focusIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  count: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 2 },
  countText: { fontFamily: fonts.black, fontSize: 12 },
  focusFoot: { borderTopWidth: 1, borderColor: colors.border, marginTop: space.sm, paddingHorizontal: space.sm, paddingVertical: 4 },
  focusRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, borderRadius: radius.md, paddingHorizontal: space.sm, paddingVertical: 6 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  asideCol: { alignItems: 'flex-end', gap: 2 },
  tag: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: fonts.bold, fontSize: 10 },
  score: { fontFamily: fonts.black, fontSize: 18, lineHeight: 20, color: colors.primary },
  logRow: { flexDirection: 'row', gap: space.md },
  logCard: { backgroundColor: 'rgba(248,244,237,0.7)', borderRadius: radius.md, padding: space.md, gap: 2 },
});
