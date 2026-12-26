import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Svg, { Circle } from 'react-native-svg';
import {
  AlertCircle, ArrowRight, BookOpenText, CalendarDays, Check, ClipboardPen, Clock3, Compass, Dumbbell, Flag, Lock, MessagesSquare, NotebookPen, TrendingUp, UserRound, Users,
} from 'lucide-react-native';
import { getListEnrollmentsQueryKey, useListEnrollments, useUpdateEnrollment, type Enrollment } from '@workspace/api-client-react';
import { Screen } from '../../src/ui/Screen';
import { Coach, CoachToggle } from '../../src/components/app/Coach';
import { T } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { CardSkeletons, Empty, ErrorPanel, PageHeader } from '../../src/ui/bits';
import { colors, fonts } from '../../src/theme';
import { useAuth } from '../../src/lib/auth';
import { errMsg, formatHours, formatIndiaDate, MODULE_MOVES, moduleContext, ordinal, outlineOptions, pacingLabel, progressOf, readerOptions, savedLanguage, statusLabel } from '../../src/shared';

// Port of pages/my-learning.tsx.

/* Each pathway gets one brand colour. Turmeric is only a fill; text beside it stays navy. */
type Tone = 'ledger' | 'accent' | 'primary' | 'turmeric';
const TONES: Tone[] = ['ledger', 'accent', 'primary', 'turmeric'];
const TONE: Record<Tone, { fill: string; soft: string; text: string; onFill: string }> = {
  ledger: { fill: colors.ledger, soft: colors.ledgerSoft, text: colors.ledger, onFill: '#fff' },
  accent: { fill: colors.accent, soft: 'rgba(229,83,46,0.1)', text: colors.accent, onFill: '#fff' },
  primary: { fill: colors.primary, soft: 'rgba(32,43,111,0.07)', text: colors.primary, onFill: '#fff' },
  turmeric: { fill: colors.turmeric, soft: 'rgba(240,169,25,0.2)', text: colors.primary, onFill: colors.primary },
};
const toneOf = (i: number) => TONES[i % TONES.length]!;
const clampPct = (n: number) => Math.max(0, Math.min(100, n));

function ProgressRing({ value, tone, size = 64, label }: { value: number; tone: Tone; size?: number; label: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={size} height={size} viewBox="0 0 64 64" style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx="32" cy="32" r={r} fill="none" stroke={colors.secondary} strokeWidth="7" />
        <Circle cx="32" cy="32" r={r} fill="none" stroke={TONE[tone].fill} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c}`} strokeDashoffset={c * (1 - clampPct(value) / 100)} />
      </Svg>
      <T style={[s.ringText, size < 56 && { fontSize: 12 }]}>{Math.round(value)}%</T>
    </View>
  );
}

function PathwaySwitcher({ items, selected, onSelect }: { items: Enrollment[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <View style={{ gap: 10 }} accessibilityLabel="Choose a pathway">
      {items.map((e, i) => {
        const p = progressOf(e);
        const active = e.id === selected;
        return (
          <Pressable key={e.id} onPress={() => onSelect(e.id)} accessibilityRole="button" accessibilityState={{ selected: active }} style={[s.switch, active && s.switchOn]}>
            <ProgressRing value={p.modulePct} tone={toneOf(i)} size={48} label={`${p.modulePct}% of modules complete`} />
            <View style={{ flex: 1 }}>
              <T numberOfLines={1} style={s.switchTitle}>{e.course.title}</T>
              <T variant="small" numberOfLines={1}>{e.hours}-hour pathway · {pacingLabel(e.pacing.status, e.pacing.deltaDays)}</T>
            </View>
            {active && <Check size={16} color={colors.primary} />}
          </Pressable>
        );
      })}
    </View>
  );
}

function Pathway({ e, tone, userId }: { e: Enrollment; tone: Tone; userId: string }) {
  const upd = useUpdateEnrollment();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [coachFor, setCoachFor] = useState<string | null>(null);
  const p = progressOf(e);
  const t = TONE[tone];
  const locked = statusLabel(e.status) === 'Awaiting mentor review';
  const moduleSchedule = new Map(e.pacing.moduleSchedule.map((item) => [item.moduleId, item]));
  const nextId = p.mods.find((m) => !e.completedModules.includes(m.id))?.id;
  const reader = useQuery({ ...readerOptions(e.course.id, userId, e.assignedGuide?.id), enabled: !!e.assignedGuide });
  const book = useQuery({
    ...outlineOptions(reader.data ?? { courseId: e.course.id, editionId: '' }, userId, savedLanguage(e.course.id, reader.data?.availableLanguages ?? [])),
    enabled: !!reader.data && !!e.assignedGuide,
  });
  const bookLessons = book.data?.modules.flatMap((m) => m.lessons) ?? [];
  const readIds = new Set(reader.data?.progress.filter((x) => x.read).map((x) => x.lessonId) ?? []);
  const bookRead = bookLessons.filter((l) => readIds.has(l.id)).length;
  const nextLesson = bookLessons.find((l) => !readIds.has(l.id));
  const studyHref = nextLesson && bookRead > 0 ? `/study/${e.course.id}/${nextLesson.id}` : `/study/${e.course.id}`;

  const toggle = async (id: string) => {
    const next = e.completedModules.includes(id) ? e.completedModules.filter((x) => x !== id) : [...e.completedModules, id];
    setBusy(id);
    try {
      await upd.mutateAsync({ id: e.id, data: { completedModules: next } });
      await qc.invalidateQueries();
    } catch (err) {
      Alert.alert('Could not update module', errMsg(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ height: 6, backgroundColor: t.fill }} />
        <View style={{ padding: 18, gap: 10 }}>
          <View style={s.metaRow}>
            <T style={[s.catPill, { backgroundColor: t.soft, color: t.text }]}>{e.course.category}</T>
            <T variant="small">{e.hours}-hour pathway</T>
            <T style={s.status}>{statusLabel(e.status)}</T>
          </View>
          <Pressable onPress={() => router.push(`/courses/${e.course.id}`)} accessibilityRole="link">
            <T style={s.pathTitle}>{e.course.title}</T>
          </Pressable>
          <View style={s.metaRow}>
            <View style={s.iconText}><CalendarDays size={16} color={colors.mutedForeground} /><T variant="small">Started {formatIndiaDate(e.pacing.startDate, true)}</T></View>
            <View style={s.iconText}><Flag size={16} color={colors.mutedForeground} /><T variant="small">Target {formatIndiaDate(e.pacing.targetDate, true)}</T></View>
          </View>
          <View style={s.guide}>
            <View style={s.iconText}>
              <View style={s.guideIcon}><UserRound size={20} color={colors.primary} /></View>
              {e.assignedGuide ? (
                <View style={{ flex: 1 }}>
                  <T variant="small">Your Internship Guide</T>
                  <T style={s.guideName}>{e.assignedGuide.name}</T>
                  <T variant="small">{e.assignedGuide.email}</T>
                </View>
              ) : <T variant="small" style={{ flex: 1 }}>A guide has not been assigned yet. The programme team can match one when available.</T>}
            </View>
            <Button variant="outline" size="sm" icon={MessagesSquare} onPress={() => router.push(`/mentorship/${e.id}`)}>{e.assignedGuide ? 'Message your guide' : 'Open guide conversation'}</Button>
          </View>
          <View style={s.rings}>
            <View style={s.ringBox}>
              <ProgressRing value={p.modulePct} tone={tone} label={`${p.modulePct}% of modules complete`} />
              <T variant="small">Modules</T>
              <T style={s.ringValue}>{p.done} of {p.mods.length}</T>
            </View>
            <View style={s.ringBox}>
              <ProgressRing value={p.hourPct} tone="accent" label={`${p.hourPct}% of internship hours logged`} />
              <T variant="small">Hours logged</T>
              <T style={s.ringValue}>{formatHours(e.loggedHours)} of {e.hours}</T>
            </View>
          </View>
        </View>
      </Card>

      <View style={s.study}>
        <View style={s.iconText}>
          <View style={s.studyIcon}><BookOpenText size={24} color={colors.ledger} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={s.studyKicker}>{bookLessons.length ? `Study book · ${bookRead} of ${bookLessons.length} lessons read` : 'Your study book is ready'}</T>
            <T style={s.studyTitle}>{nextLesson && bookRead > 0 ? `Up next: ${nextLesson.title}` : 'Read with Adhya, chapter by chapter'}</T>
            {bookLessons.length > 0 ? (
              <View style={s.studyTrack} accessibilityLabel={`${bookRead} of ${bookLessons.length} lessons read`}>
                <View style={[s.studyFill, { width: `${(bookRead / bookLessons.length) * 100}%` }]} />
              </View>
            ) : <T style={s.studySub}>Reading is your personal study record, separate from internship hours.</T>}
          </View>
        </View>
        <Pressable onPress={() => router.push(studyHref)} accessibilityRole="button" style={s.studyBtn}>
          <T style={s.studyBtnText}>{bookRead > 0 ? 'Continue reading' : 'Open study book'}</T><ArrowRight size={16} color={colors.ledger} />
        </Pressable>
      </View>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={s.modHead}>
          <View style={{ flex: 1 }}>
            <T variant="h3">Modules</T>
            <T variant="small">Tick a module once you could explain it to a classmate.</T>
          </View>
          <T style={s.ringValue}>{p.done} of {p.mods.length} done</T>
        </View>
        {locked && (
          <View style={s.locked} accessibilityRole="alert">
            <Lock size={16} color={colors.primary} /><T variant="small" style={{ flex: 1 }}>Modules are locked while your guide reviews your project.</T>
          </View>
        )}
        <View style={{ paddingVertical: 6 }}>
          {p.mods.map((m, i) => {
            const done = e.completedModules.includes(m.id);
            const isNext = m.id === nextId;
            const sch = moduleSchedule.get(m.id);
            return (
              <View key={m.id}>
              <Pressable onPress={() => toggle(m.id)} disabled={!!busy || locked} accessibilityRole="checkbox" accessibilityState={{ checked: done, disabled: !!busy || locked }}
                style={[s.mod, isNext && { backgroundColor: t.soft }]}>
                <View style={[s.modDot, done ? { backgroundColor: t.fill, borderColor: 'transparent' } : isNext && { borderColor: colors.primary }]}>
                  {busy === m.id ? <ActivityIndicator size="small" color={done ? t.onFill : colors.primary} />
                    : done ? <Check size={16} color={t.onFill} strokeWidth={3} /> : <T style={s.modNum}>{i + 1}</T>}
                </View>
                <View style={{ flex: 1 }}>
                  {isNext && <T style={s.upNext}>Up next</T>}
                  <T style={[s.modTitle, done && { color: colors.mutedForeground }]}>{m.title}</T>
                  <T variant="small">
                    {m.type} · {formatHours(sch?.estimatedHours ?? 0)} planned hrs · Week {sch?.startWeek ?? 1}{sch && sch.endWeek !== sch.startWeek ? `–${sch.endWeek}` : ''}
                    {sch ? ` · ${formatIndiaDate(sch.startDate)}–${formatIndiaDate(sch.endDate)}` : ''}
                  </T>
                </View>
              </Pressable>
              <View style={s.modCoach}>
                <View style={s.modCoachToggle}><CoachToggle size="sm" open={coachFor === m.id} onPress={() => setCoachFor((x) => (x === m.id ? null : m.id))} label="Coach" /></View>
                {coachFor === m.id ? (
                  <Coach contextKey={`learn:${e.id}:${m.id}`} contextLabel={m.title} courseId={e.course.id} moves={MODULE_MOVES}
                    getContext={() => moduleContext(e.course, m, e.hours, `Student marked this module as ${done ? 'done' : 'not yet done'}. Modules done: ${p.done}/${p.mods.length}. Hours logged: ${e.loggedHours}/${e.hours}.`)}
                    intro="Use this before you tick the module: can you explain it back?" onClose={() => setCoachFor(null)} />
                ) : null}
              </View>
              </View>
            );
          })}
        </View>
      </Card>

      <PacePanel e={e} tone={tone} />

      <Card style={{ gap: 10 }}>
        <T variant="h3">Keep going</T>
        <ActionLink href="/logbook" icon={<NotebookPen size={20} color={TONE.ledger.text} />} tone="ledger" title="Log hours" sub="Record today's practical work" />
        <ActionLink href={`/practice?course=${e.course.id}`} icon={<Dumbbell size={20} color={TONE.turmeric.text} />} tone="turmeric" title="Adaptive practice" sub="Questions matched to your level" />
        <ActionLink href="/projects" icon={<ClipboardPen size={20} color={TONE.accent.text} />} tone="accent" title="Project & reflection" sub="Work on your final deliverable" />
      </Card>
    </View>
  );
}

function ActionLink({ href, icon, tone, title, sub }: { href: string; icon: ReactNode; tone: Tone; title: string; sub: string }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="link" style={({ pressed }) => [s.action, pressed && { opacity: 0.85 }]}>
      <View style={[s.actionIcon, { backgroundColor: TONE[tone].soft }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <T style={s.guideName}>{title}</T>
        <T variant="small">{sub}</T>
      </View>
      <ArrowRight size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

function PacePanel({ e, tone }: { e: Enrollment; tone: Tone }) {
  const behind = e.pacing.status === 'behind';
  const done = clampPct(e.pacing.completedPercent);
  const expected = clampPct(e.pacing.expectedPercent);
  const Icon = behind ? AlertCircle : TrendingUp;
  const fg = behind ? colors.accent : colors.ledger;
  return (
    <Card style={{ gap: 12 }}>
      <T variant="h3">Your {e.pacing.durationWeeks}-week plan</T>
      <View style={[s.pacePill, { backgroundColor: behind ? 'rgba(229,83,46,0.1)' : colors.ledgerSoft }]}>
        <Icon size={16} color={fg} /><T style={[s.paceText, { color: fg }]}>{pacingLabel(e.pacing.status, e.pacing.deltaDays)}</T>
      </View>
      <View style={s.paceRow}>
        <T style={s.ringValue}>{e.pacing.completedPercent}% complete</T>
        <T variant="small">{e.pacing.expectedPercent}% expected by today</T>
      </View>
      <View style={s.paceTrack} accessibilityLabel={`${e.pacing.completedPercent}% complete, ${e.pacing.expectedPercent}% expected by today`}>
        <View style={[s.paceFill, { width: `${done}%`, backgroundColor: TONE[tone].fill }]} />
        <View style={[s.paceMarker, { left: `${expected}%` }]} />
      </View>
      <View style={s.iconText}><View style={s.legendBar} /><T variant="small">Expected by today</T></View>
      <View style={s.paceDl}>
        <View style={s.paceRow}><View style={s.iconText}><Clock3 size={16} color={colors.mutedForeground} /><T variant="small">Module hours</T></View><T style={s.ringValue}>{formatHours(e.pacing.completedHours)} of {e.pacing.totalHours}</T></View>
        <View style={s.paceRow}><View style={s.iconText}><CalendarDays size={16} color={colors.mutedForeground} /><T variant="small">Target date</T></View><T style={s.ringValue}>{formatIndiaDate(e.pacing.targetDate, true)}</T></View>
      </View>
      <T variant="small">The estimate is based on modules you have marked complete. It is not the same as practical hours in your logbook.</T>
      <View style={s.cohort}>
        <Users size={16} color={colors.primary} style={{ marginTop: 2 }} />
        {e.pacing.cohortPercentile !== null
          ? <T variant="small" style={{ flex: 1 }}>Your completion is around the <T style={s.cohortStrong}>{ordinal(e.pacing.cohortPercentile)} percentile</T> among learners in this course and pathway who enrolled on the same day.</T>
          : <T variant="small" style={{ flex: 1 }}>A peer comparison appears when at least five learners match this course, pathway and enrolment date.</T>}
      </View>
    </Card>
  );
}

export default function MyLearning() {
  const { user } = useAuth();
  const q = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const [selected, setSelected] = useState<string | null>(null);
  const items = q.data ?? [];
  const current = items.find((e) => e.id === selected) ?? items[0];

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <PageHeader kicker="My learning" title="Your pathways" sub="Tick a module once you could teach it back to a classmate: understand, apply, analyse.">
        <Button variant="outline" size="sm" icon={Compass} onPress={() => router.push('/explore')}>Explore internships</Button>
      </PageHeader>
      {!user || q.isLoading ? <CardSkeletons n={2} height={256} /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : !items.length || !current ? (
        <Empty title="No pathways yet" body="Pick an internship blueprint and a 60 or 120 hour track to begin." action={<Button onPress={() => router.push('/explore')}>Explore internships</Button>} />
      ) : (
        <>
          {items.length > 1 && <PathwaySwitcher items={items} selected={current.id} onSelect={setSelected} />}
          <Pathway key={current.id} userId={user.id} e={current} tone={toneOf(items.indexOf(current))} />
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  modCoach: { gap: 10, paddingHorizontal: 12, paddingBottom: 10 },
  modCoachToggle: { paddingLeft: 48 },
  ringText: { position: 'absolute', fontFamily: fonts.black, fontSize: 14, color: colors.primary },
  switch: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  switchOn: { borderColor: colors.primary },
  switchTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  catPill: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  status: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  pathTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 29, color: colors.primary },
  iconText: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  guide: { gap: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(248,244,237,0.6)', padding: 12 },
  guideIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(240,169,25,0.3)', alignItems: 'center', justifyContent: 'center' },
  guideName: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  rings: { flexDirection: 'row', gap: 12 },
  ringBox: { flex: 1, alignItems: 'center', gap: 2, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(248,244,237,0.6)', padding: 12 },
  ringValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  study: { backgroundColor: colors.ledger, borderRadius: 16, padding: 18, gap: 14 },
  studyIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.primaryForeground, alignItems: 'center', justifyContent: 'center' },
  studyKicker: { fontFamily: fonts.bold, fontSize: 12, color: 'rgba(252,249,243,0.8)' },
  studyTitle: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 24, color: colors.primaryForeground },
  studySub: { fontSize: 13, lineHeight: 18, color: 'rgba(252,249,243,0.8)' },
  studyTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(252,249,243,0.2)', overflow: 'hidden', marginTop: 6 },
  studyFill: { height: '100%', borderRadius: 3, backgroundColor: colors.primaryForeground },
  studyBtn: { minHeight: 44, borderRadius: 10, backgroundColor: colors.primaryForeground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  studyBtnText: { fontFamily: fonts.bold, fontSize: 15, color: colors.ledger },
  modHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  locked: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: 'rgba(238,231,216,0.6)', borderBottomWidth: 1, borderBottomColor: colors.border },
  mod: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginHorizontal: 8, paddingHorizontal: 10, paddingVertical: 12, borderRadius: 12 },
  modDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  modNum: { fontFamily: fonts.bold, fontSize: 12, color: colors.mutedForeground },
  upNext: { fontFamily: fonts.bold, fontSize: 12, color: colors.accent },
  modTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(248,244,237,0.6)', padding: 12 },
  actionIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pacePill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  paceText: { fontFamily: fonts.bold, fontSize: 14 },
  paceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  paceTrack: { height: 12, borderRadius: 6, backgroundColor: colors.secondary, marginTop: 2 },
  paceFill: { height: '100%', borderRadius: 6 },
  paceMarker: { position: 'absolute', top: -4, width: 4, height: 20, marginLeft: -2, borderRadius: 2, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.card },
  legendBar: { width: 4, height: 12, borderRadius: 2, backgroundColor: colors.primary },
  paceDl: { gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  cohort: { flexDirection: 'row', gap: 8, borderRadius: 8, backgroundColor: 'rgba(238,231,216,0.6)', padding: 12 },
  cohortStrong: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
});
