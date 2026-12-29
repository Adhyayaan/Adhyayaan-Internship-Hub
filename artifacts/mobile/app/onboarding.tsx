import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ScrollView, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Clock, Eye, LogOut, ShieldCheck, Sparkles, Target, Timer } from 'lucide-react-native';
import {
  getGetDashboardQueryKey, getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey, getGetSessionQueryKey,
  saveLearningProfileConsent, saveLearningProfileContext, skipLearningProfile, useGetLearningProfile, useGetLearningProfileReport,
  type LearningProfileContext, type LearningProfileReport, type LearningProfileState,
} from '@workspace/api-client-react';
import { useAuth, useSignOut } from '../src/lib/auth';
import { AdaptList, FitQuestion } from '../src/components/learning-profile/Report';
import { FocusShell, LoadError, Sitting, Spinner } from '../src/components/learning-profile/Shell';
import { confirmLeave } from '../src/components/learning-profile/leave';
import { CONTEXT_ORDER, LANG_NAMES, contextQuestions, errMsg, fmtProfileDate as fmtDate, profileText as tr, type ContextKey, type Lang, type UiKey } from '../src/shared';
import { colors, fonts, radius, space } from '../src/theme';
import { Button } from '../src/ui/Button';
import { T } from '../src/ui/Text';

const profileKey = getGetLearningProfileQueryKey();
const reportKey = getGetLearningProfileReportQueryKey();
const TURMERIC = '#e8b04a';

/** Same rule as the web's safeNext: only an in-app path. */
const safeNext = (v: string | undefined) => (v && v.startsWith('/') && !v.startsWith('//') ? v : '/');

// Port of pages/onboarding.tsx: welcome and consent, about you, part 1, then a first look at the profile.
export default function Onboarding() {
  const { user } = useAuth();
  const next = safeNext(useLocalSearchParams<{ next?: string }>().next);
  const qc = useQueryClient();
  const q = useGetLearningProfile({ query: { queryKey: profileKey, enabled: !!user } });
  const state = q.data;
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => { if (state?.consentedAt) setLang(state.language); }, [state?.consentedAt, state?.language]);
  const [firstLook, setFirstLook] = useState<LearningProfileReport | null>(null);
  const [retaking, setRetaking] = useState(false);
  const pendingRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toTop = useCallback(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), []);
  const required = !!user && user.assessmentRequired && !user.assessmentCompletedAt;
  const { signOut, isPending: signingOut } = useSignOut();

  const sitting1 = state?.sittings.find((st) => st.sitting === 1);
  const step = firstLook && !retaking ? 'firstLook'
    : !state || !state.consentedAt ? 'welcome'
    : !state.context ? 'about'
    : retaking || sitting1?.status !== 'done' ? 'part1'
    : 'firstLook';

  const changeLang = (l: Lang) => confirmLeave(lang, pendingRef, () => void (async () => {
    if (state?.consentedAt) {
      // Save first so the test reloads in the new language.
      qc.setQueryData(profileKey, await saveLearningProfileConsent({ language: l, consentVersion: state.consentVersion }));
      void qc.invalidateQueries({ queryKey: reportKey });
    }
    setLang(l);
  })().catch(() => undefined));

  // Postpone the assessment for this sign-in only; the next sign-in brings the student back here.
  const skipNow = async () => {
    if (required) qc.setQueryData(getGetSessionQueryKey(), await skipLearningProfile());
    router.replace(next as Href);
  };
  const skip = () => confirmLeave(lang, pendingRef, () => void skipNow().catch(() => undefined));

  const right = (
    <>
      {required && step !== 'welcome' && step !== 'firstLook' ? <Button variant="ghost" size="sm" onPress={skip}>{tr(lang, 'later')}</Button> : null}
      {required ? (
        <Button variant="outline" size="sm" icon={LogOut} loading={signingOut} onPress={() => void signOut()} label={tr(lang, 'signOut')}>{tr(lang, 'signOut')}</Button>
      ) : (
        <Button variant="ghost" size="sm" onPress={() => confirmLeave(lang, pendingRef, () => router.replace(next as Href))}>{tr(lang, 'saveExit')}</Button>
      )}
    </>
  );

  const finishedPartOne = useCallback((report: LearningProfileReport) => {
    setFirstLook(report);
    setRetaking(false);
    qc.setQueryData(reportKey, report);
    void qc.invalidateQueries({ queryKey: profileKey });
    void qc.invalidateQueries({ queryKey: getGetSessionQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    toTop();
  }, [qc, toTop]);

  let body;
  if (q.isLoading || !user) body = <Spinner />;
  else if (!state) body = <LoadError lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  else if (step === 'welcome') body = <Welcome lang={lang} setLang={setLang} state={state} onDone={(st) => qc.setQueryData(profileKey, st)} onSkip={skipNow} />;
  else if (step === 'about') body = <AboutYou lang={lang} state={state} onDone={(st) => { qc.setQueryData(profileKey, st); toTop(); }} />;
  else if (step === 'part1') body = <Sitting lang={lang} sitting={1} pendingRef={pendingRef} onSubmitted={finishedPartOne} onScrollTop={toTop} />;
  else body = <FirstLook lang={lang} state={state} initial={firstLook} next={next} onRetake={() => setRetaking(true)} />;

  return <FocusShell lang={lang} step={step} onLang={changeLang} right={right} scrollRef={scrollRef}>{body}</FocusShell>;
}

/* Welcome and consent */

const PART_LABELS: Record<string, UiKey> = { work: 'howYouWork', learn: 'howYouLearn', think: 'howYouThink', enjoy: 'whatYouEnjoy', scenarios: 'workScenarios' };

function Welcome({ lang, setLang, state, onDone, onSkip }: {
  lang: Lang; setLang: (l: Lang) => void; state: LearningProfileState; onDone: (st: LearningProfileState) => void; onSkip: () => Promise<void>;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<'begin' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstName = state.prefill.name.trim().split(/\s+/)[0];
  const draft = !state.reviewedLanguages.includes(lang);
  const aboutCount = CONTEXT_ORDER.length;
  const totalQuestions = aboutCount + state.sittings.reduce((n, st) => n + st.total, 0);
  const totalMinutes = 2 + state.sittings.reduce((n, st) => n + st.minutes, 0);

  const run = async (kind: 'begin' | 'skip', action: () => Promise<void>) => {
    setBusy(kind); setError(null);
    try { await action(); } catch (e) { setError(errMsg(e)); setBusy(null); }
  };
  const begin = () => run('begin', async () => onDone(await saveLearningProfileConsent({ language: lang, consentVersion: state.consentVersion })));

  const steps = [
    { key: 'about', label: tr(lang, 'stepAbout'), when: tr(lang, 'now'), meta: [tr(lang, 'questionsN', { n: aboutCount }), tr(lang, 'aboutMin', { n: 2 })], sub: tr(lang, 'aboutYouSub', { n: aboutCount }), parts: [] as LearningProfileState['sittings'][number]['parts'] },
    ...state.sittings.map((st) => ({
      key: `part${st.sitting}`, label: tr(lang, st.sitting === 1 ? 'stepPartOne' : 'stepPartTwo'),
      when: st.sitting === 1 ? tr(lang, 'now') : tr(lang, 'withinDays', { n: 7 }),
      meta: [tr(lang, 'questionsN', { n: st.total }), tr(lang, 'aboutMin', { n: st.minutes })], sub: '', parts: st.parts,
    })),
  ];
  const facts = [
    { Icon: Target, title: tr(lang, 'noRightAnswers'), sub: tr(lang, 'noRightAnswersSub') },
    { Icon: ShieldCheck, title: tr(lang, 'saved'), sub: tr(lang, 'savedSub') },
  ];
  const sees = [tr(lang, 'whoSeesYou'), tr(lang, 'whoSeesGuide'), tr(lang, 'whoSeesAi'), tr(lang, 'whoSeesAdmin')];

  return (
    <>
      <View style={s.hero}>
        <T style={s.heroKicker}>{tr(lang, 'welcomeKicker')}{firstName ? ` · ${firstName}` : ''}</T>
        <T accessibilityRole="header" style={s.heroTitle}>{tr(lang, 'welcomeTitle')}</T>
        <T style={s.heroLead}>{tr(lang, 'welcomeLead')}</T>
        <View style={s.insideRow}>
          <T style={s.inside}>{tr(lang, 'inside')}</T>
          <View style={s.row4}><Clock size={14} color={TURMERIC} /><T style={s.totals}>{tr(lang, 'totals', { q: totalQuestions, m: totalMinutes })}</T></View>
        </View>
        {steps.map((st, i) => (
          <View key={st.key} style={s.planItem}>
            <View style={s.planHead}>
              <View style={s.planNum}><T style={s.planNumText}>{i + 1}</T></View>
              <T style={s.planLabel}>{st.label}</T>
              <T style={s.planWhen}>{st.when}</T>
            </View>
            <T style={s.planMeta}>{st.meta.join(' · ')}</T>
            {st.sub ? <T style={s.planSub}>{st.sub}</T> : null}
            {st.parts.map((p) => (
              <View key={p.id} style={s.partRow}>
                <T style={s.partTitle}>{PART_LABELS[p.id] ? tr(lang, PART_LABELS[p.id]!) : p.title}</T>
                <T style={s.planSub}>· {tr(lang, 'questionsN', { n: p.itemCount })}</T>
                {p.timeLimitSec ? <View style={s.timerChip}><Timer size={12} color={TURMERIC} /><T style={s.timerChipText}>{tr(lang, 'timer', { n: Math.round(p.timeLimitSec / 60) })}</T></View> : null}
              </View>
            ))}
          </View>
        ))}
        {facts.map((f) => (
          <View key={f.title} style={s.fact}>
            <View style={s.factIcon}><f.Icon size={16} color={colors.white} /></View>
            <View style={s.flex}><T style={s.planLabel}>{f.title}</T><T style={s.planSub}>{f.sub}</T></View>
          </View>
        ))}
      </View>

      <View style={s.panel}>
        <T style={s.panelTitle}>{tr(lang, 'chooseLanguage')}</T>
        <View style={s.langs} accessibilityRole="radiogroup" accessibilityLabel={tr(lang, 'chooseLanguage')}>
          {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
            <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: lang === l }} onPress={() => setLang(l)} style={[s.lang, lang === l && s.on]}>
              <T style={[s.langText, lang === l && { color: colors.primaryForeground }]}>{LANG_NAMES[l]}</T>
            </Pressable>
          ))}
        </View>
        {draft ? <T style={s.draft}>{tr(lang, 'draftLanguage')}</T> : null}

        <View style={[s.row4, s.mt]}><Eye size={16} color={colors.accent} /><T style={s.panelTitle}>{tr(lang, 'whoSees')}</T></View>
        {sees.map((x) => (
          <View key={x} style={s.see}><Check size={14} color={colors.ledger} strokeWidth={3} /><T style={s.seeText}>{x}</T></View>
        ))}
        <T variant="small">{tr(lang, 'notExam')}</T>

        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} onPress={() => setAgreed((a) => !a)} style={s.consent}>
          <View style={[s.box, agreed && s.on]}>{agreed ? <Check size={14} color={colors.white} strokeWidth={3} /> : null}</View>
          <T style={s.consentText}>{tr(lang, 'consentLabel')}</T>
        </Pressable>
        {error ? <T accessibilityRole="alert" style={s.error}>{error}</T> : null}
        <Button icon={ArrowRight} loading={busy === 'begin'} disabled={!agreed || busy !== null} onPress={() => void begin()}>{tr(lang, 'begin')}</Button>

        <View style={s.skipBox}>
          <Button variant="outline" loading={busy === 'skip'} disabled={busy !== null} onPress={() => void run('skip', onSkip)}>{tr(lang, 'skipNow')}</Button>
          <T variant="small">{tr(lang, 'skipNote')}</T>
        </View>
      </View>
    </>
  );
}

/* About you */

type Draft = Partial<Record<ContextKey, string | string[]>>;

function AboutYou({ lang, state, onDone }: { lang: Lang; state: LearningProfileState; onDone: (st: LearningProfileState) => void }) {
  const [draft, setDraft] = useState<Draft>(() => ({ ...(state.context ?? {}), ...(state.context ? {} : { learningLanguage: state.language }) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const complete = CONTEXT_ORDER.every((k) => { const v = draft[k]; return Array.isArray(v) ? v.length > 0 : !!v; });

  const toggle = (key: ContextKey, value: string) => setDraft((d) => {
    if (!contextQuestions[key].multi) return { ...d, [key]: value };
    const cur = (d[key] as string[] | undefined) ?? [];
    // "None yet" and "Not sure yet" cannot be combined with other choices.
    const exclusive = value === 'none' || value === 'unsure';
    const nextVals = cur.includes(value) ? cur.filter((v) => v !== value) : exclusive ? [value] : [...cur.filter((v) => v !== 'none' && v !== 'unsure'), value];
    return { ...d, [key]: nextVals };
  });

  const save = async () => {
    if (!complete) { setError(tr(lang, 'answerAll')); return; }
    setBusy(true); setError(null);
    try { onDone(await saveLearningProfileContext(draft as unknown as LearningProfileContext)); }
    catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <>
      <View>
        <T variant="title" accessibilityRole="header">{tr(lang, 'aboutTitle')}</T>
        <T style={s.lead}>{tr(lang, 'aboutLead')}</T>
      </View>
      <View style={s.prefill}>
        <T variant="kicker">{tr(lang, 'fromSignup')}</T>
        <T variant="small">{tr(lang, 'college')}: <T style={s.bold}>{state.prefill.college}</T></T>
        <T variant="small">{tr(lang, 'discipline')}: <T style={s.bold}>{state.prefill.discipline}</T></T>
        <T style={s.tiny}>{tr(lang, 'editInProfile')}</T>
      </View>
      {CONTEXT_ORDER.map((key) => {
        const cq = contextQuestions[key];
        const val = draft[key];
        return (
          <View key={key} style={s.qCard}>
            <T style={s.panelTitle}>{cq.label[lang]}{cq.multi ? <T style={s.tiny}>  ({tr(lang, 'pickAll')})</T> : null}</T>
            <View style={s.opts} accessibilityRole={cq.multi ? undefined : 'radiogroup'}>
              {cq.options.map((opt) => {
                const on = Array.isArray(val) ? val.includes(opt.value) : val === opt.value;
                return (
                  <Pressable key={opt.value} accessibilityRole={cq.multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }} onPress={() => toggle(key, opt.value)} style={[s.opt, on && s.on]}>
                    {on ? <Check size={14} color={colors.white} strokeWidth={3} /> : null}
                    <T style={[s.optText, on && { color: colors.primaryForeground }]}>{opt.label[lang]}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      {error ? <T accessibilityRole="alert" style={s.error}>{error}</T> : null}
      <Button icon={ArrowRight} loading={busy} disabled={busy} onPress={() => void save()} style={s.end}>{tr(lang, 'continue')}</Button>
    </>
  );
}

/* First look */

function FirstLook({ lang, state, initial, next, onRetake }: { lang: Lang; state: LearningProfileState; initial: LearningProfileReport | null; next: string; onRetake: () => void }) {
  const q = useGetLearningProfileReport({ query: { queryKey: reportKey, enabled: !initial || initial.language !== lang } });
  const [report, setReport] = useState<LearningProfileReport | null>(initial);
  useEffect(() => { if (q.data) setReport(q.data); }, [q.data]);
  if (!report || report.language !== lang) {
    return q.error ? <LoadError lang={lang} error={q.error} onRetry={() => q.refetch()} /> : <Spinner />;
  }
  const look = report.firstLook.map((id) => report.scales.find((sc) => sc.id === id)!).filter(Boolean);
  const part2 = state.sittings.find((st) => st.sitting === 2);
  const due = report.dueAt ? fmtDate(report.dueAt, lang) : null;

  return (
    <>
      <View>
        <View style={s.row4}><Check size={16} color={colors.ledger} strokeWidth={3} /><T style={s.ledgerKicker}>{tr(lang, 'firstLookKicker')}</T></View>
        <T variant="title" accessibilityRole="header">{tr(lang, 'firstLookTitle')}</T>
        <T style={s.lead}>{tr(lang, 'firstLookLead')}</T>
      </View>
      {report.quality.core === 'retake' ? (
        <View accessibilityLiveRegion="polite" style={s.retake}>
          <T variant="small" style={{ color: colors.foreground }}>{tr(lang, 'qualityRetake')}</T>
          <Button variant="outline" size="sm" onPress={onRetake}>{tr(lang, 'retakePart')}</Button>
        </View>
      ) : null}
      {look.map((sc) => <FitQuestion key={sc.id} lang={lang} scale={sc} options={report.fitOptions} />)}
      <AdaptList lang={lang} adapt={report.adapt} />
      {part2 && part2.status !== 'done' ? (
        <View style={s.part2}>
          <View style={s.row4}><Sparkles size={16} color={TURMERIC} /><T style={s.heroKicker}>{tr(lang, 'stepPartTwo')}</T></View>
          <T style={s.part2Title}>{tr(lang, 'partTwoNext')}</T>
          <T style={s.heroLead}>{tr(lang, 'partTwoNextSub', { n: part2.minutes, date: due ?? '' })}</T>
          <Button variant="accent" icon={ArrowRight} onPress={() => router.push('/learning-profile/test/2' as Href)}>{tr(lang, 'startPartTwo')}</Button>
          <Pressable accessibilityRole="link" onPress={() => router.replace(next as Href)} style={s.ghostOnDark}><T style={s.laterText}>{tr(lang, 'later')}</T></Pressable>
        </View>
      ) : null}
      {part2?.status === 'done' ? <Button icon={ArrowRight} onPress={() => router.replace('/learning-profile' as Href)}>{tr(lang, 'reportTitle')}</Button> : null}
    </>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  row4: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mt: { marginTop: space.md },
  bold: { fontFamily: fonts.bold, color: colors.primary, fontSize: 14 },
  tiny: { fontSize: 12, color: colors.mutedForeground, fontFamily: fonts.regular },
  lead: { marginTop: 6, fontSize: 15, lineHeight: 22, color: '#161b3bcc' },
  hero: { backgroundColor: colors.primary, borderRadius: radius.card, padding: space.xl, gap: space.md },
  heroKicker: { color: TURMERIC, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  heroTitle: { color: colors.white, fontFamily: fonts.black, fontSize: 27, lineHeight: 33 },
  heroLead: { color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 23 },
  insideRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm, marginTop: space.sm },
  inside: { color: colors.white, fontFamily: fonts.bold, fontSize: 14 },
  totals: { color: TURMERIC, fontFamily: fonts.bold, fontSize: 13 },
  planItem: { borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.1)', padding: 14, gap: 4 },
  planHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  planNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  planNumText: { color: colors.white, fontFamily: fonts.bold, fontSize: 12 },
  planLabel: { color: colors.white, fontFamily: fonts.bold, fontSize: 14 },
  planWhen: { color: colors.white, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontFamily: fonts.bold, textTransform: 'uppercase', overflow: 'hidden' },
  planMeta: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
  planSub: { color: 'rgba(255,255,255,0.75)', fontSize: 13, lineHeight: 18 },
  partRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  partTitle: { color: colors.white, fontSize: 13, fontFamily: fonts.bold },
  timerChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, backgroundColor: 'rgba(232,176,74,0.22)', paddingHorizontal: 8, paddingVertical: 2 },
  timerChipText: { color: TURMERIC, fontSize: 11, fontFamily: fonts.bold },
  fact: { flexDirection: 'row', gap: 10, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.1)', padding: space.md },
  factIcon: { width: 28, height: 28, borderRadius: radius.sm, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.card, padding: space.xl, gap: space.sm },
  panelTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  langs: { flexDirection: 'row', gap: space.sm },
  lang: { flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  langText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  on: { borderColor: colors.primary, backgroundColor: colors.primary },
  draft: { borderRadius: 6, backgroundColor: 'rgba(232,176,74,0.12)', paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 12 },
  see: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  seeText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#161b3bd9' },
  consent: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, padding: space.md, marginTop: space.sm },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  consentText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: fonts.bold, color: colors.primary },
  error: { color: colors.destructive, fontSize: 14 },
  skipBox: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.lg, marginTop: space.sm, gap: space.sm },
  prefill: { borderRadius: radius.md, backgroundColor: '#eee7dab3', paddingHorizontal: space.lg, paddingVertical: space.md, gap: 4 },
  qCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.md, padding: space.lg, gap: 10 },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  opt: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 14 },
  optText: { fontSize: 14, color: colors.primary },
  end: { alignSelf: 'flex-end' },
  ledgerKicker: { color: colors.ledger, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  retake: { borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(232,176,74,0.5)', backgroundColor: 'rgba(232,176,74,0.1)', padding: space.lg, gap: space.md },
  part2: { borderRadius: radius.md, backgroundColor: colors.primary, padding: space.xl, gap: space.sm },
  part2Title: { color: colors.white, fontFamily: fonts.bold, fontSize: 18 },
  ghostOnDark: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: space.sm },
  laterText: { color: colors.white, fontFamily: fonts.bold, fontSize: 15 },
});
