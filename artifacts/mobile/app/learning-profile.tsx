import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CheckCircle2, Clock, UserRound } from 'lucide-react-native';
import {
  getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey, saveLearningProfileConsent, useGetLearningProfile, useGetLearningProfileReport,
} from '@workspace/api-client-react';
import { Screen } from '../src/ui/Screen';
import { Button } from '../src/ui/Button';
import { T } from '../src/ui/Text';
import { BackLink, CardSkeletons, ErrorPanel } from '../src/ui/bits';
import { FilterSelect } from '../src/components/explore/Filters';
import { AdaptList, InterestChart, Locked, ReasoningCard, ScaleGroup } from '../src/components/learning-profile/Report';
import { LANG_NAMES, fmtProfileDate as fmtDate, profileNextStep, profileText as tr, type Lang } from '../src/shared';
import { colors, fonts, radius, space } from '../src/theme';

const profileKey = getGetLearningProfileQueryKey();
const reportKey = getGetLearningProfileReportQueryKey();
const LANGS = (Object.keys(LANG_NAMES) as Lang[]).map((k) => ({ k, l: LANG_NAMES[k] }));

// Port of pages/learning-profile.tsx.
export default function LearningProfile() {
  const qc = useQueryClient();
  const justDone = useLocalSearchParams<{ done?: string }>().done === '1';
  const state = useGetLearningProfile({ query: { queryKey: profileKey } });
  const hasCore = !!state.data?.coreCompletedAt;
  const report = useGetLearningProfileReport({ query: { queryKey: reportKey, enabled: hasCore } });
  const [switching, setSwitching] = useState(false);
  const lang: Lang = report.data?.language ?? state.data?.language ?? 'en';

  const changeLang = async (l: Lang) => {
    if (!state.data || l === lang) return;
    setSwitching(true);
    try {
      qc.setQueryData(profileKey, await saveLearningProfileConsent({ language: l, consentVersion: state.data.consentVersion }));
      await qc.invalidateQueries({ queryKey: reportKey });
    } finally { setSwitching(false); }
  };

  const body = () => {
    if (state.isLoading || (hasCore && report.isLoading)) return <CardSkeletons n={2} height={200} />;
    if (!state.data) return <ErrorPanel error={state.error} onRetry={() => state.refetch()} />;
    if (!hasCore) {
      return (
        <View style={s.start}>
          <View style={s.startIcon}><UserRound size={24} color={colors.accent} /></View>
          <T variant="h2" style={s.center}>{tr(lang, 'reportTitle')}</T>
          <T variant="small" style={s.center}>{tr(lang, 'welcomeLead')}</T>
          <Button icon={ArrowRight} onPress={() => router.push('/onboarding' as Href)}>{tr(lang, 'startPart', { n: 1 })}</Button>
        </View>
      );
    }
    if (!report.data) return <ErrorPanel error={report.error} onRetry={() => report.refetch()} />;
    const r = report.data;
    const next = profileNextStep(state.data);
    const overdue = r.dueAt ? Date.parse(r.dueAt) < Date.now() : false;
    return (
      <>
        <View style={s.hero}>
          <T accessibilityRole="header" style={s.heroTitle}>{tr(lang, 'reportTitle')}</T>
          <T style={s.heroLead}>{tr(lang, 'reportLead')}</T>
          {r.coreCompletedAt ? <T style={s.heroMeta}>{tr(lang, 'stepPartOne')} · {tr(lang, 'completedOn', { date: fmtDate(r.coreCompletedAt, lang) })}</T> : null}
          {r.fullCompletedAt ? <T style={s.heroMeta}>{tr(lang, 'stepPartTwo')} · {tr(lang, 'completedOn', { date: fmtDate(r.fullCompletedAt, lang) })}</T> : null}
          <FilterSelect value={lang} onChange={(l) => { if (!switching) void changeLang(l as Lang); }} options={LANGS} label={tr(lang, 'language')} prefix=" " style={s.lang} />
        </View>
        {justDone && r.fullCompletedAt ? (
          <View accessibilityLiveRegion="polite" style={s.done}>
            <CheckCircle2 size={20} color={colors.ledger} />
            <T style={s.doneText}>{tr(lang, 'stepPartTwo')} · {tr(lang, 'completedOn', { date: fmtDate(r.fullCompletedAt, lang) })}</T>
          </View>
        ) : null}
        {r.quality.core === 'retake' || r.quality.full === 'retake' ? (
          <View style={s.retake}>
            <T variant="small" style={{ color: colors.foreground }}>{tr(lang, r.quality.core === 'retake' ? 'qualityRetake' : 'qualityRetakeTwo')}</T>
            <Button variant="outline" size="sm" style={s.white} onPress={() => router.push(`/learning-profile/test/${r.quality.core === 'retake' ? 1 : 2}` as Href)}>{tr(lang, 'retakePart')}</Button>
          </View>
        ) : null}
        {next?.kind === 'full' ? (
          <View style={s.part2}>
            <View style={s.row}>
              <Clock size={20} color={colors.accent} />
              <View style={s.flex}>
                <T style={s.bold}>{tr(lang, 'partTwoPending')}</T>
                {r.dueAt ? <T variant="small" style={overdue && { color: colors.destructive }}>{tr(lang, overdue ? 'overdue' : 'dueBy', { date: fmtDate(r.dueAt, lang) })} · {tr(lang, 'minutes', { n: next.minutes })}</T> : null}
              </View>
            </View>
            <Button size="sm" icon={ArrowRight} onPress={() => router.push(next.href as Href)}>{tr(lang, next.inProgress ? 'continuePart' : 'startPart', { n: 2 })}</Button>
          </View>
        ) : null}
        <ScaleGroup lang={lang} title={tr(lang, 'howYouWork')} scales={r.scales.filter((x) => x.group === 'personality')} Icon={UserRound} />
        <ScaleGroup lang={lang} title={tr(lang, 'howYouLearn')} scales={r.scales.filter((x) => x.group === 'learning')} Icon={BookOpen} />
        <AdaptList lang={lang} adapt={r.adapt} />
        {r.interests ? <InterestChart lang={lang} interests={r.interests} /> : <Locked lang={lang} />}
        {r.reasoning ? <ReasoningCard lang={lang} reasoning={r.reasoning} /> : null}
        <T variant="small" style={s.tiny}>{tr(lang, 'privacyNote')}</T>
      </>
    );
  };

  return (
    <Screen onRefresh={() => { state.refetch(); if (hasCore) report.refetch(); }} refreshing={state.isRefetching}>
      <BackLink label="Back" fallback="/profile" />
      {body()}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  bold: { fontFamily: fonts.bold, color: colors.primary, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  tiny: { fontSize: 12 },
  white: { backgroundColor: colors.white, alignSelf: 'flex-start' },
  start: { alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.card, padding: space.xl },
  startIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#e5532e1a', alignItems: 'center', justifyContent: 'center' },
  hero: { gap: 4, borderRadius: radius.card, backgroundColor: colors.primary, padding: space.lg + 4, overflow: 'hidden' },
  heroTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.primaryForeground },
  heroLead: { fontSize: 14, lineHeight: 21, color: '#fcf9f3cc' },
  heroMeta: { fontSize: 12, lineHeight: 17, color: '#fcf9f3b3' },
  lang: { alignSelf: 'flex-start', marginTop: space.md, backgroundColor: colors.white },
  done: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: '#2c6d6a59', backgroundColor: colors.ledgerSoft, borderRadius: radius.lg, padding: space.md },
  doneText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  retake: { gap: space.md, borderWidth: 1, borderColor: '#f0a91980', backgroundColor: '#f0a9191a', borderRadius: radius.lg, padding: space.lg },
  part2: { gap: space.md, borderWidth: 1, borderColor: '#e5532e4d', backgroundColor: colors.white, borderRadius: radius.lg, padding: space.lg },
});
