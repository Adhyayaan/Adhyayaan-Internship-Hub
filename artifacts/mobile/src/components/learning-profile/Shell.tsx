import { useEffect, useState, type MutableRefObject, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import { startLearningProfileSitting, type LearningProfileAttempt, type LearningProfileReport } from '@workspace/api-client-react';
import { FilterSelect } from '../explore/Filters';
import { ProfileRunner } from './Runner';
import { LANG_NAMES, errMsg, profileText as tr, type Lang } from '../../shared';
import { colors, fonts, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { T } from '../../ui/Text';

// Port of components/learning-profile/shell.tsx and the Sitting/LoadError helpers in pages/onboarding.tsx.

type StepId = 'welcome' | 'about' | 'part1' | 'firstLook' | 'part2';
const STEPS: { id: StepId; key: 'stepWelcome' | 'stepAbout' | 'stepPartOne' | 'stepFirstLook' | 'stepPartTwo' }[] = [
  { id: 'welcome', key: 'stepWelcome' },
  { id: 'about', key: 'stepAbout' },
  { id: 'part1', key: 'stepPartOne' },
  { id: 'firstLook', key: 'stepFirstLook' },
  { id: 'part2', key: 'stepPartTwo' },
];
const LANGS = (Object.keys(LANG_NAMES) as Lang[]).map((k) => ({ k, l: LANG_NAMES[k] }));

/** Focus layout: logo, language and the page's own controls on top, then the compact step label and the page. */
export function FocusShell({ lang, step, onLang, right, scrollRef, children }: {
  lang: Lang; step: StepId; onLang: (l: Lang) => void; right?: ReactNode; scrollRef?: Ref<ScrollViewInstance>; children: ReactNode;
}) {
  const at = STEPS.findIndex((st) => st.id === step);
  return (
    <Screen scrollRef={scrollRef}>
      <View style={s.bar}>
        <Image source={require('../../../assets/adhyayaan-logo-trim.png')} style={s.logo} accessibilityLabel="Adhyayaan" />
        <View style={s.flex} />
        {right}
      </View>
      <View style={s.bar}>
        <T style={s.step}>{at + 1}/{STEPS.length} · {tr(lang, STEPS[at]!.key)}</T>
        <FilterSelect value={lang} onChange={(l) => onLang(l as Lang)} options={LANGS} label={tr(lang, 'language')} prefix=" " />
      </View>
      {children}
    </Screen>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={s.center}>{children}</View>;
}

export function Spinner() {
  return <Centered><ActivityIndicator size="large" color={colors.accent} /></Centered>;
}

export function LoadError({ lang, error, onRetry }: { lang: Lang; error: unknown; onRetry: () => void }) {
  return (
    <Centered>
      <T variant="label">{tr(lang, 'loadError')}</T>
      <T variant="small" style={s.textCenter}>{errMsg(error)}</T>
      <Button variant="outline" icon={RotateCcw} onPress={onRetry}>{tr(lang, 'retry')}</Button>
    </Centered>
  );
}

/** Starts (or resumes) a sitting and runs it. Used by part 1 in onboarding and by the test screen. */
export function Sitting({ lang, sitting, pendingRef, onSubmitted, onScrollTop }: {
  lang: Lang; sitting: 1 | 2; pendingRef: MutableRefObject<boolean>; onSubmitted: (r: LearningProfileReport) => void; onScrollTop?: () => void;
}) {
  const [attempt, setAttempt] = useState<LearningProfileAttempt | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    startLearningProfileSitting(sitting).then((a) => { if (live) setAttempt(a); }, (e) => { if (live) setError(e); });
    return () => { live = false; };
  }, [sitting, lang, tries]);
  if (error) return <LoadError lang={lang} error={error} onRetry={() => setTries((n) => n + 1)} />;
  if (!attempt || attempt.language !== lang) return <Spinner />;
  return <ProfileRunner key={`${attempt.id}-${attempt.language}`} attempt={attempt} lang={lang} pendingRef={pendingRef} onSubmitted={onSubmitted} onScrollTop={onScrollTop} />;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  logo: { height: 26, width: 26 * (680 / 137) },
  step: { flex: 1, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.mutedForeground },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.md, paddingVertical: space.xxl * 2 },
  textCenter: { textAlign: 'center' },
});
