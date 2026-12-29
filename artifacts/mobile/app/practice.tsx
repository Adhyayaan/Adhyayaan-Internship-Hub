import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ScrollView, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, RotateCcw, Sparkles } from 'lucide-react-native';
import {
  getListEnrollmentsQueryKey, getListPracticeQueryKey, useListEnrollments, useListPractice, useStartPractice, type PracticeAttempt,
} from '@workspace/api-client-react';
import { Screen } from '../src/ui/Screen';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { Field } from '../src/ui/Input';
import { T } from '../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel, Meter, PageHeader, Skeleton } from '../src/ui/bits';
import { useAuth } from '../src/lib/auth';
import { DIFF, MAX_QUESTION_COUNT, MIN_QUESTION_COUNT, SKILLS, conceptState, conceptStats, errMsg, levelStats } from '../src/shared';
import { colors, fonts, radius, space } from '../src/theme';
import { FilterSelect } from '../src/components/explore/Filters';
import { AttemptRing, DiffDots, LevelPath, ScoreRing, ScoreTrend, SkillRadar } from '../src/components/practice/Visuals';
import { Runner } from '../src/components/practice/Runner';
import { Result } from '../src/components/practice/Result';

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

// Port of pages/practice.tsx.
export default function Practice() {
  const { user } = useAuth();
  const { course } = useLocalSearchParams<{ course?: string }>();
  const enrollments = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const hist = useListPractice({ query: { enabled: !!user, queryKey: getListPracticeQueryKey() } });
  const start = useStartPractice();
  const qc = useQueryClient();
  const scroll = useRef<ScrollViewInstance>(null);
  const [courseId, setCourseId] = useState('');
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [countInput, setCountInput] = useState('5');
  const count = Number(countInput);
  const validCount = Number.isInteger(count) && count >= MIN_QUESTION_COUNT && count <= MAX_QUESTION_COUNT;
  const [openId, setOpenId] = useState<string | null>(null);
  const [startErr, setStartErr] = useState<string | null>(null);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [openId]);

  const enrolled = useMemo(() => enrollments.data ?? [], [enrollments.data]);
  const enrolledIds = useMemo(() => new Set(enrolled.map((e) => e.course.id)), [enrolled]);
  const titles = useMemo(() => Object.fromEntries(enrolled.map((e) => [e.course.id, e.course.title])), [enrolled]);

  useEffect(() => {
    if (enrollments.isLoading || enrollments.error) return;
    setCourseId((current) => {
      if (course && enrolledIds.has(course)) return course;
      if (current && enrolledIds.has(current)) return current;
      return enrolled[0]?.course.id ?? '';
    });
  }, [course, enrollments.isLoading, enrollments.error, enrolledIds, enrolled]);

  const attempts = useMemo(() => (hist.data ?? []).filter((a) => enrolledIds.has(a.courseId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [hist.data, enrolledIds]);
  const scoped = attempts.filter((a) => courseId && a.courseId === courseId);
  const finished = useMemo(() => scoped.filter((a) => a.score !== null), [scoped]);
  const avg = finished.length ? finished.reduce((sum, a) => sum + (a.score ?? 0) / a.questions.length, 0) / finished.length : null;
  const latest = finished[0];
  const levels = useMemo(() => levelStats(finished), [finished]);
  const reviewNext = useMemo(() => conceptStats(finished).filter((c) => conceptState(c) === 'review').slice(0, 3), [finished]);
  const trend = finished.slice(0, 10).reverse().map((a) => ((a.score ?? 0) / a.questions.length) * 100);
  const open = attempts.find((a) => a.id === openId);

  const begin = async () => {
    if (!courseId || !enrolledIds.has(courseId)) return setStartErr('Choose one of your enrolled internships first.');
    if (!difficulty) return setStartErr('Choose a practice level first.');
    if (!validCount) return setStartErr(`Enter a whole number from ${MIN_QUESTION_COUNT} to ${MAX_QUESTION_COUNT}.`);
    setStartErr(null);
    try {
      const a = await start.mutateAsync({ data: { courseId, language: lang, difficulty, questionCount: count } });
      qc.setQueryData<PracticeAttempt[]>(getListPracticeQueryKey(), (old) => [a, ...(old ?? []).filter((o) => o.id !== a.id)]);
      setOpenId(a.id);
    } catch (e) {
      setStartErr(errMsg(e));
    }
  };

  return (
    <Screen scrollRef={scroll} onRefresh={open ? undefined : () => { enrollments.refetch(); hist.refetch(); }} refreshing={enrollments.isRefetching || hist.isRefetching}>
      <BackLink label="Back" fallback="/" />
      <PageHeader kicker="Adaptive practice" title="Practice at your level"
        sub="Choose a level and question count for each practice set. Your results suggest a level for your next set." />
      {reviewNext.length > 0 && !open ? (
        <View style={s.review}>
          <T variant="label" style={{ color: colors.primary }}>Review next:</T>
          {reviewNext.map((c) => <View key={c.name} style={s.reviewChip}><T style={s.reviewText}>{c.name}</T></View>)}
        </View>
      ) : null}

      {!user || enrollments.isLoading ? <CardSkeletons n={1} height={320} />
        : enrollments.error ? <ErrorPanel error={enrollments.error} onRetry={() => enrollments.refetch()} />
        : enrolled.length === 0 ? (
          <Empty title="Choose an internship to begin" body="Enrol in an internship to get practice questions for that course."
            action={<Button variant="outline" onPress={() => router.push('/explore')}>Browse internships</Button>} />
        ) : open ? (
          open.score === null
            ? <Runner key={open.id} a={open} title={titles[open.courseId] ?? 'Practice set'} onDone={() => setOpenId(null)} />
            : <Result key={open.id} a={open} title={titles[open.courseId] ?? 'Practice set'} onClose={() => setOpenId(null)} scrollTo={(y) => scroll.current?.scrollTo({ y })} />
        ) : (
          <>
            <Card style={s.gap}>
              <T style={s.kicker}>CHOOSE A PRACTICE LEVEL</T>
              <LevelPath value={difficulty} suggested={latest?.nextDifficulty} disabled={start.isPending} onChange={setDifficulty} />
            </Card>

            <Card style={s.gap}>
              <View style={s.between}>
                <View style={s.titleRow}>
                  <View style={s.iconBox}><Sparkles size={18} color={colors.primary} /></View>
                  <T variant="h3">New question set</T>
                </View>
                {difficulty ? <DiffDots n={difficulty} /> : null}
              </View>
              <FilterSelect label="Enrolled internship" prefix=" " value={courseId} onChange={setCourseId} style={s.select}
                options={enrolled.map((e) => ({ k: e.course.id, l: `${e.course.title} · ${e.hours}-hour pathway` }))} />
              <View accessibilityRole="radiogroup" accessibilityLabel="Question language" style={s.seg}>
                {(['en', 'bn'] as const).map((l) => (
                  <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: lang === l }} onPress={() => setLang(l)} style={[s.segBtn, lang === l && s.segOn]}>
                    <T style={[s.segText, lang === l && { color: colors.primaryForeground }]}>{l === 'bn' ? 'বাংলা' : 'English'}</T>
                  </Pressable>
                ))}
              </View>
              <Field label="Number of questions" keyboardType="number-pad" value={countInput} onChangeText={setCountInput} editable={!start.isPending}
                error={validCount ? null : `Enter a whole number from ${MIN_QUESTION_COUNT} to ${MAX_QUESTION_COUNT}.`}
                hint={`Enter a whole number from ${MIN_QUESTION_COUNT} to ${MAX_QUESTION_COUNT}.`} />
              <Button variant="accent" size="lg" icon={Sparkles} onPress={begin} loading={start.isPending} disabled={!courseId || !difficulty || !validCount}>
                {start.isPending ? 'Writing your questions…' : 'Generate question set'}
              </Button>
              {start.isPending ? <T variant="small" style={s.tiny}>Building questions around your level and the concepts you missed. This can take a little while.</T> : null}
              {startErr && !start.isPending ? <T role="alert" variant="small" style={s.err}>{startErr}</T> : null}
              <T variant="small" style={s.tiny}>Formative practice only. AI answer keys can be wrong, so check anything doubtful with your mentor.</T>
            </Card>

            <Card>
              <T style={s.kicker}>THIS INTERNSHIP · YOUR STANDING</T>
              <View style={s.standing}>
                <ScoreRing value={avg === null ? null : avg * 100} label="average" />
                <View style={[s.flex, { gap: 10 }]}>
                  {SKILLS.map((k) => {
                    const st = levels[k.key];
                    return (
                      <View key={k.key} style={{ gap: 4 }}>
                        <View style={s.between}><T style={s.skill}>{k.label}</T><T variant="small" style={s.tiny}>{st ? `${st.c}/${st.t}` : '—'}</T></View>
                        <Meter value={st ? (st.c / st.t) * 100 : 0} label={k.label} />
                      </View>
                    );
                  })}
                </View>
              </View>
              <View style={[s.between, s.standingFoot]}>
                <T style={s.skill}>{finished.length ? `Last set: ${DIFF[latest?.difficulty ?? 1]}` : 'Not started'}</T>
                {latest ? <T variant="small" style={s.tiny}>Suggested level: {DIFF[latest.nextDifficulty ?? 1]}</T> : null}
              </View>
            </Card>

            <Card style={s.history}>
              <View style={[s.between, s.historyHead]}>
                <T variant="h3">History</T>
                <View style={s.countPill}><T style={s.countText}>{plural(finished.length, 'set')} scored{avg !== null ? ` · ${Math.round(avg * 100)}% average` : ''}</T></View>
              </View>
              {hist.isLoading ? <View style={s.pad}><Skeleton height={80} /><Skeleton height={80} /></View>
                : hist.error ? <View style={s.pad}><ErrorPanel error={hist.error} onRetry={() => hist.refetch()} /></View>
                : scoped.length === 0 ? (
                  <View style={s.empty}>
                    <SkillRadar stats={{}} />
                    <T variant="h2">No sets yet</T>
                    <T variant="small" style={s.center}>Generate your first set. Your results and explanations will be saved here.</T>
                    <Button variant="outline" onPress={() => router.push('/explore')}>Browse internships</Button>
                  </View>
                ) : (
                  <>
                    {finished.length > 0 ? (
                      <View style={[s.pad, s.divider]}>
                        <SkillRadar stats={levels} />
                        <T style={s.kicker}>SCORE TREND</T>
                        {trend.length > 1
                          ? <><ScoreTrend percentages={trend} /><T variant="small" style={s.tiny}>Percentage scores for the last {trend.length} sets, oldest on the left.</T></>
                          : <T variant="small">Finish one more set to see your trend.</T>}
                        {latest ? <View style={s.adapt}><T variant="small" style={{ color: colors.foreground }}>{latest.adaptationReason}</T></View> : null}
                      </View>
                    ) : null}
                    {scoped.map((a, i) => (
                      <Pressable key={a.id} onPress={() => setOpenId(a.id)} accessibilityRole="button" style={({ pressed }) => [s.attempt, i > 0 && s.divider, pressed && { backgroundColor: colors.background }]}>
                        {a.score === null
                          ? <View style={s.resumeRing}><RotateCcw size={20} color={colors.mutedForeground} /></View>
                          : <AttemptRing score={a.score} total={a.questions.length} />}
                        <View style={[s.flex, { gap: 4 }]}>
                          <T style={s.attemptTitle}>{titles[a.courseId] ?? 'Internship'}</T>
                          <View style={s.attemptMeta}>
                            <DiffDots n={a.difficulty} />
                            <T variant="small" style={s.tiny}>{a.language === 'bn' ? 'বাংলা' : 'English'}</T>
                            <T variant="small" style={s.tiny}>{new Date(a.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</T>
                          </View>
                        </View>
                        <View style={s.titleRow}><T style={s.attemptTitle}>{a.score === null ? 'Resume' : 'Review'}</T><ChevronRight size={16} color={colors.primary} /></View>
                      </Pressable>
                    ))}
                  </>
                )}
            </Card>
          </>
        )}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.lg },
  tiny: { fontSize: 12, lineHeight: 17 },
  center: { textAlign: 'center' },
  kicker: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 2, color: colors.mutedForeground },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBox: { width: 36, height: 36, borderRadius: radius.lg, backgroundColor: 'rgba(32,43,111,0.06)', alignItems: 'center', justifyContent: 'center' },
  review: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: -space.sm },
  reviewChip: { borderWidth: 1, borderColor: 'rgba(229,83,46,0.25)', backgroundColor: 'rgba(229,83,46,0.06)', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 2 },
  reviewText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: colors.primary },
  select: { alignSelf: 'stretch', minHeight: 48, borderRadius: radius.lg },
  seg: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.background, padding: 4 },
  segBtn: { flex: 1, minHeight: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.primary },
  segText: { fontFamily: fonts.bold, fontSize: 14, color: colors.mutedForeground },
  err: { padding: space.md, borderRadius: radius.lg, backgroundColor: 'rgba(199,35,46,0.1)', color: colors.destructive },
  standing: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: space.lg },
  skill: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 17, color: colors.primary },
  standingFoot: { marginTop: space.lg, paddingTop: space.md, borderTopWidth: 1, borderColor: colors.border },
  history: { padding: 0, overflow: 'hidden' },
  historyHead: { flexWrap: 'wrap', paddingHorizontal: space.lg, paddingVertical: space.lg, borderBottomWidth: 1, borderColor: colors.border },
  countPill: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  countText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.mutedForeground },
  pad: { padding: space.lg, gap: space.md },
  divider: { borderTopWidth: 1, borderColor: colors.border },
  empty: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.xl, paddingVertical: space.xxl },
  adapt: { borderRadius: radius.lg, backgroundColor: colors.background, paddingHorizontal: space.md, paddingVertical: 10 },
  attempt: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.lg },
  resumeRing: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  attemptTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.primary },
  attemptMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 },
});
