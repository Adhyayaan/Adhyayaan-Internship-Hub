import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  getGetGuideStudyBookLocaleQueryKey, getGetGuideStudyBookQueryKey, useGetGuideStudyBook, useGetGuideStudyBookLocale,
} from '@workspace/api-client-react';
import { CardSkeletons, ErrorPanel } from '../../../../src/ui/bits';
import { Screen } from '../../../../src/ui/Screen';
import { CurriculumEditor } from '../../../../src/components/guide/CurriculumEditor';

// The editor half of artifacts/adhyayaan/src/pages/guide-curriculum.tsx (/guide/curriculum/:courseId/edit).
export default function EditStudyBook() {
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();
  const [language, setLanguage] = useState('en');
  const shared = useGetGuideStudyBook(courseId, { query: { queryKey: getGetGuideStudyBookQueryKey(courseId), enabled: !!courseId && language === 'en' } });
  const local = useGetGuideStudyBookLocale(courseId, language, { query: { queryKey: getGetGuideStudyBookLocaleQueryKey(courseId, language), enabled: !!courseId && language !== 'en' } });
  const q = language === 'en' ? shared : local;
  if (q.error) return <Screen><ErrorPanel error={q.error} onRetry={() => q.refetch()} /></Screen>;
  if (!q.data) return <Screen><CardSkeletons n={3} /></Screen>;
  return <CurriculumEditor key={`${courseId}:${language}`} courseId={courseId} language={language} setLanguage={setLanguage} editor={q.data} />;
}
