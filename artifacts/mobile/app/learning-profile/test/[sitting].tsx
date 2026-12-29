import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScrollView, ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey, saveLearningProfileConsent, useGetLearningProfile, type LearningProfileReport,
} from '@workspace/api-client-react';
import { Centered, FocusShell, LoadError, Sitting, Spinner } from '../../../src/components/learning-profile/Shell';
import { confirmLeave } from '../../../src/components/learning-profile/leave';
import { profileText as tr, type Lang } from '../../../src/shared';
import { Button } from '../../../src/ui/Button';

const profileKey = getGetLearningProfileQueryKey();
const reportKey = getGetLearningProfileReportQueryKey();

// Port of ProfileTestPage in pages/onboarding.tsx: part 2, and retakes of either part.
export default function ProfileTest() {
  const sitting: 1 | 2 = useLocalSearchParams<{ sitting: string }>().sitting === '2' ? 2 : 1;
  const qc = useQueryClient();
  const q = useGetLearningProfile({ query: { queryKey: profileKey } });
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => { if (q.data) setLang(q.data.language); }, [q.data]);
  const pendingRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toTop = useCallback(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), []);

  const changeLang = (l: Lang) => confirmLeave(lang, pendingRef, () => void (async () => {
    if (!q.data) return;
    qc.setQueryData(profileKey, await saveLearningProfileConsent({ language: l, consentVersion: q.data.consentVersion }));
    setLang(l);
  })().catch(() => undefined));
  const done = (report: LearningProfileReport) => {
    qc.setQueryData(reportKey, report);
    void qc.invalidateQueries({ queryKey: profileKey });
    router.replace('/learning-profile?done=1' as Href);
  };

  let body;
  if (q.isLoading) body = <Spinner />;
  else if (!q.data) body = <LoadError lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  else if (!q.data.consentedAt || !q.data.context || (sitting === 2 && !q.data.coreCompletedAt)) {
    body = <Centered><Button onPress={() => router.replace('/onboarding' as Href)}>{tr(lang, 'continue')}</Button></Centered>;
  } else body = <Sitting lang={lang} sitting={sitting} pendingRef={pendingRef} onSubmitted={done} onScrollTop={toTop} />;

  return (
    <FocusShell lang={lang} step={sitting === 2 ? 'part2' : 'part1'} onLang={changeLang} scrollRef={scrollRef}
      right={<Button variant="ghost" size="sm" onPress={() => confirmLeave(lang, pendingRef, () => router.replace('/learning-profile' as Href))}>{tr(lang, 'saveExit')}</Button>}>
      {body}
    </FocusShell>
  );
}
