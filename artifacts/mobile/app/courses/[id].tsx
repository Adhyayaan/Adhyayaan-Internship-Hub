import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight, BadgeCheck, BookOpenText, CalendarDays, Check, ChevronDown, Clapperboard, Clock3, Dumbbell, FileWarning, GraduationCap, Layers, MapPin, Target,
} from 'lucide-react-native';
import type { Course, Module } from '@workspace/api-client-react';
import { Coach, CoachToggle } from '../../src/components/app/Coach';
import {
  getGetCourseStudyBookPreviewQueryKey, getListEnrollmentsQueryKey, useEnroll, useGetCourse, useGetCourseStudyBookPreview, useListEnrollments,
} from '@workspace/api-client-react';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { BackLink, ErrorPanel, Skeleton } from '../../src/ui/bits';
import { colors, fonts, radius } from '../../src/theme';
import { useAuth } from '../../src/lib/auth';
import { errMsg, estimateIndiaTargetDate, fmtINR, formatHours, formatIndiaDate, MODULE_MOVES, moduleContext, pathwayModulePlan } from '../../src/shared';

// Port of pages/course.tsx.

// The web's toneFor (components/app/course-card.tsx): same hash, same four tones, as hex.
const TONES = [
  { bg: colors.primary, fg: colors.primaryForeground },
  { bg: colors.accent, fg: colors.accentForeground },
  { bg: '#F0A919', fg: colors.primary },
  { bg: '#378172', fg: colors.primaryForeground },
];
function toneFor(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

export default function CoursePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useGetCourse(id);
  const { user } = useAuth();
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const enroll = useEnroll();
  const qc = useQueryClient();
  const [hours, setHours] = useState<60 | 120>(60);

  if (q.isLoading) return <Screen><Skeleton height={280} /><Skeleton height={360} /></Screen>;
  if (q.error || !q.data) return <Screen><BackLink label="Explore" fallback="/explore" /><ErrorPanel error={q.error} onRetry={() => q.refetch()} /></Screen>;

  const c = q.data;
  const existing = enr.data?.find((e) => e.course.id === c.id);
  const track = existing ? (existing.hours as 60 | 120) : hours;
  const mods = pathwayModulePlan(c, track);
  const weeks = existing?.pacing.durationWeeks ?? (track === 60 ? 8 : 16);
  const deadline = existing?.pacing.targetDate ?? estimateIndiaTargetDate(hours);
  const tone = toneFor(c.category);

  const doEnroll = async () => {
    if (!user) return router.push('/login');
    try {
      await enroll.mutateAsync({ data: { courseId: c.id, hours } });
      await qc.invalidateQueries();
      Alert.alert('Pathway started', `${c.title} · ${hours} hours. Free learning preview.`);
      router.replace('/my-learning');
    } catch (e) {
      Alert.alert('Could not enroll', errMsg(e));
    }
  };

  return (
    <Screen onRefresh={() => { q.refetch(); enr.refetch(); }} refreshing={q.isRefetching}>
      <BackLink label="Explore" fallback="/explore" />

      <View style={[s.hero, { backgroundColor: tone.bg }]}>
        <View style={s.pills}>
          <T style={[s.pill, s.pillDark, s.mono, { color: tone.fg }]}>Course {c.id}</T>
          <T style={[s.pill, { color: tone.fg }]}>{c.category}</T>
          <View style={[s.pill, s.pillRow]}><MapPin size={12} color={tone.fg} /><T style={[s.pillText, { color: tone.fg }]}>{c.mode}</T></View>
        </View>
        <T style={[s.heroTitle, { color: tone.fg }]}>{c.title}</T>
        <T style={[s.heroDesc, { color: tone.fg }]}>{c.description}</T>
        {c.disciplines.length > 0 && (
          <View style={s.pills}>
            <T style={[s.pillText, { color: tone.fg, opacity: 0.75 }]}>Suits</T>
            {c.disciplines.map((d) => <T key={d} style={[s.suit, { color: tone.fg, borderColor: tone.fg }]}>{d}</T>)}
          </View>
        )}
        <View style={s.stats}>
          <Stat fg={tone.fg} icon={Layers} label="Modules" value={String(mods.length)} />
          <Stat fg={tone.fg} icon={Clock3} label="Pathway" value={`${track} hrs`} />
          <Stat fg={tone.fg} icon={CalendarDays} label="Duration" value={`${weeks} weeks`} />
          <Stat fg={tone.fg} icon={Target} label="Recommended" value={`${c.hours} hrs`} />
        </View>
      </View>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={s.pathHead}>
          <T variant="h3">{existing ? 'Your pathway' : 'Choose your pathway'}</T>
          <T variant="small">{existing ? `You joined the ${existing.hours}-hour track.` : 'Both tracks lead to the same deliverable.'}</T>
        </View>
        <View style={{ padding: 16, gap: 14 }}>
          <View style={s.tracks} accessibilityRole="radiogroup" accessibilityLabel="Pathway length">
            {([60, 120] as const).map((h) => {
              const on = track === h;
              return (
                <Pressable key={h} onPress={() => setHours(h)} disabled={!!existing} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!existing }}
                  style={[s.track, on ? s.trackOn : existing && { opacity: 0.5 }]}>
                  {on && <View style={s.trackCheck}><Check size={12} color="#fff" strokeWidth={3} /></View>}
                  <T><T style={s.trackNum}>{h}</T><T variant="small"> hrs</T></T>
                  <T variant="small">{h === 60 ? 8 : 16} weeks · {fmtINR(h === 60 ? 500 : 1000)}</T>
                </Pressable>
              );
            })}
          </View>
          <View style={s.deadline}>
            <View style={s.deadlineIcon}><CalendarDays size={20} color={colors.accent} /></View>
            <View style={{ flex: 1 }}>
              <T variant="small">{existing ? 'Your target date' : 'Finish by, if you start today'}</T>
              <T style={s.deadlineDate}>{formatIndiaDate(deadline, true)}</T>
            </View>
          </View>
          {existing ? (
            <View style={{ gap: 8 }}>
              <Button variant="accent" size="lg" icon={BookOpenText} onPress={() => router.push(`/study/${c.id}`)}>Continue the study book</Button>
              <Button variant="outline" onPress={() => router.push('/my-learning')}>Track progress in My learning</Button>
            </View>
          ) : (
            <Button variant="accent" size="lg" loading={enroll.isPending} onPress={doEnroll}>{user ? `Start free ${hours}-hour preview` : 'Sign in to enroll'}</Button>
          )}
          <T style={s.fine}>Fees are indicative programme fees only. Nothing is charged here, and enrolling is not institutional approval.</T>
        </View>
      </Card>

      <QuickLink onPress={() => router.push(`/study/${c.id}`)} icon={<BookOpenText size={20} color={colors.ledger} />} tint={colors.ledgerSoft}
        kicker={existing?.assignedGuide ? 'Your course book' : 'Opens after enrolment'} title="Read the study book"
        sub={existing?.assignedGuide ? 'Chapters, activities and teach-backs with Adhya. Reading is separate from internship hours.' : 'Chapters, activities and teach-backs open once you enroll and a guide is assigned to you.'} />
      <QuickLink onPress={() => router.push(`/practice?course=${c.id}`)} icon={<Dumbbell size={20} color={colors.primary} />} tint="rgba(240,169,25,0.3)"
        kicker="Adaptive practice" title="Test yourself" sub="Choose your level and question count. Sign-in required." />

      {(c.draft || c.extendedDraft) && <DraftNote extended={!!c.extendedDraft} />}

      <Card style={s.deliverable}>
        <View style={[s.iconBox, { backgroundColor: 'rgba(240,169,25,0.3)' }]}><Target size={20} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <T style={s.kicker}>What you will make</T>
          <T style={{ marginTop: 6 }}>{c.deliverable}</T>
        </View>
      </Card>

      <Readiness courseId={c.id} />

      <View style={{ gap: 10 }}>
        <View>
          <T variant="h2">Module plan</T>
          <T variant="small">{mods.length} modules across {weeks} weeks on the {track}-hour pathway{existing ? ' you joined' : ''}. Open one to see what it covers.</T>
        </View>
        {mods.map(({ module: m, estimatedHours, startWeek, endWeek }, i) => (
          <ModuleRow key={m.id} course={c} hours={track} coachable={!!user} m={m} index={i} estimatedHours={estimatedHours} startWeek={startWeek} endWeek={endWeek} />
        ))}
      </View>
    </Screen>
  );
}

function Stat({ icon: Icon, label, value, fg }: { icon: typeof Layers; label: string; value: string; fg: string }) {
  return (
    <View style={s.stat}>
      <View style={s.statLabel}><Icon size={14} color={fg} style={{ opacity: 0.75 }} /><T style={[s.pillText, { color: fg, opacity: 0.75 }]}>{label}</T></View>
      <T style={[s.statValue, { color: fg }]}>{value}</T>
    </View>
  );
}

function QuickLink({ onPress, icon, tint, kicker, title, sub }: { onPress: () => void; icon: ReactNode; tint: string; kicker: string; title: string; sub: string }) {
  return (
    <Card onPress={onPress} label={title} style={s.quick}>
      <View style={[s.iconBox, { backgroundColor: tint }]}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={[s.kicker, { color: colors.mutedForeground }]}>{kicker}</T>
        <View style={s.quickTitle}><T style={s.quickTitleText}>{title}</T><ArrowRight size={16} color={colors.primary} /></View>
        <T variant="small">{sub}</T>
      </View>
    </Card>
  );
}

function DraftNote({ extended }: { extended: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.draft}>
      <View style={s.draftHead}>
        <FileWarning size={16} color={colors.accent} />
        <T style={s.draftTitle}>Draft blueprint: module notes are still being written</T>
        <ChevronDown size={16} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </View>
      {open && <T variant="small" style={{ paddingLeft: 26, marginTop: 6 }}>These modules come from planning workbooks, not finished teaching material.{extended ? ' The extended 120-hour track is also a draft.' : ''}</T>}
    </Pressable>
  );
}

/** Port of CourseReadiness: "Before you start", from the course book's front matter. Renders nothing without it. */
function Readiness({ courseId }: { courseId: string }) {
  const preview = useGetCourseStudyBookPreview(courseId, { query: { queryKey: getGetCourseStudyBookPreviewQueryKey(courseId), enabled: !!courseId, retry: false } });
  const fm = preview.data?.frontMatter;
  if (!preview.data || !fm) return null;
  const fromScratch = fm.level === 'from_scratch';
  return (
    <Card style={{ gap: 10 }}>
      <T style={s.kicker}>Before you start</T>
      <View style={s.quickTitle}><GraduationCap size={20} color={colors.ledger} /><T variant="h3">{fromScratch ? 'Starts from scratch' : 'Some background needed'}</T></View>
      <T variant="small">{fm.audience}</T>
      <View style={s.readyMeta}>
        <View style={s.quickTitle}><Layers size={16} color={colors.mutedForeground} /><T variant="small">{preview.data.lessonCount} lessons</T></View>
        <View style={s.quickTitle}><Clapperboard size={16} color={colors.mutedForeground} /><T variant="small">{preview.data.videoCount} videos</T></View>
      </View>
      {fm.prerequisites.map((p) => (
        <View key={p.title} style={s.prereq}>
          <BadgeCheck size={16} color={colors.ledger} style={{ marginTop: 2 }} />
          <T variant="small" style={{ flex: 1 }}><T style={s.prereqTitle}>{p.title}.</T> {p.howToPrepare}</T>
        </View>
      ))}
    </Card>
  );
}

function ModuleRow({ course, hours, coachable, m, index, estimatedHours, startWeek, endWeek }: { course: Course; hours: number; coachable: boolean; m: Module; index: number; estimatedHours: number; startWeek: number; endWeek: number }) {
  const [open, setOpen] = useState(false);
  const [coach, setCoach] = useState(false);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.modHead}>
        <View style={[s.modNum, open && s.modNumOn]}><T style={[s.modNumText, open && { color: '#fff' }]}>{String(index + 1).padStart(2, '0')}</T></View>
        <View style={{ flex: 1, gap: 4 }}>
          <T style={s.modTitle}>{m.title}</T>
          <View style={s.modMeta}>
            <T style={s.modType}>{m.type}</T>
            <View style={s.quickTitle}><Clock3 size={12} color={colors.mutedForeground} /><T variant="small">{formatHours(estimatedHours)} hrs</T></View>
            <T variant="small">Week {startWeek}{endWeek === startWeek ? '' : `–${endWeek}`}</T>
          </View>
        </View>
        <ChevronDown size={16} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open && (
        <View style={[s.modBody, { gap: 12 }]}>
          <T variant="small">{m.content || 'No draft notes for this module yet.'}</T>
          {coachable ? <CoachToggle open={coach} onPress={() => setCoach((o) => !o)} label="Think this module through" /> : null}
          {coachable && coach ? (
            <Coach contextKey={`course:${course.id}:${m.id}:${hours}`} contextLabel={m.title} courseId={course.id} moves={MODULE_MOVES}
              getContext={() => moduleContext(course, m, hours)} intro="Pick a way in. The coach asks before it tells, so expect a question back."
              onClose={() => setCoach(false)} />
          ) : null}
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: 28, padding: 22, gap: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pill: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold, backgroundColor: 'rgba(0,0,0,0.1)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  pillDark: { backgroundColor: 'rgba(0,0,0,0.15)' },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pillText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold },
  mono: { fontFamily: fonts.mono, letterSpacing: 1 },
  heroTitle: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 34 },
  heroDesc: { fontSize: 16, lineHeight: 24, opacity: 0.85 },
  suit: { fontSize: 12, lineHeight: 16, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, fontFamily: fonts.bold, opacity: 0.9 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 16, overflow: 'hidden', marginTop: 8, gap: 1, backgroundColor: 'rgba(0,0,0,0.1)' },
  stat: { width: '49.8%', backgroundColor: 'rgba(0,0,0,0.06)', paddingHorizontal: 14, paddingVertical: 10 },
  statLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statValue: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, marginTop: 2 },
  pathHead: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: 'rgba(238,231,216,0.4)' },
  tracks: { flexDirection: 'row', gap: 8 },
  track: { flex: 1, borderWidth: 2, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 4 },
  trackOn: { borderColor: colors.accent, backgroundColor: 'rgba(229,83,46,0.05)' },
  trackCheck: { position: 'absolute', right: 10, top: 10, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  trackNum: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 34, color: colors.primary },
  deadline: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, backgroundColor: 'rgba(238,231,216,0.6)', padding: 14 },
  deadlineIcon: { width: 40, height: 40, borderRadius: 8, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  deadlineDate: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 22, color: colors.primary },
  fine: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  quick: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontFamily: fonts.mono, fontSize: 10, lineHeight: 14, letterSpacing: 1.8, textTransform: 'uppercase', color: colors.accent },
  quickTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quickTitleText: { fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  draft: { borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(229,83,46,0.5)', backgroundColor: 'rgba(229,83,46,0.05)', borderRadius: 16, padding: 14 },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  draftTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.primary },
  deliverable: { flexDirection: 'row', gap: 14 },
  readyMeta: { flexDirection: 'row', gap: 16 },
  prereq: { flexDirection: 'row', gap: 8, backgroundColor: 'rgba(238,231,216,0.5)', borderRadius: radius.sm, padding: 10 },
  prereqTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  modHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  modNum: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  modNumOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  modNumText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: '700', color: colors.primary },
  modTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  modMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  modType: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold, backgroundColor: colors.secondary, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  modBody: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: 'rgba(238,231,216,0.2)', padding: 14 },
});
