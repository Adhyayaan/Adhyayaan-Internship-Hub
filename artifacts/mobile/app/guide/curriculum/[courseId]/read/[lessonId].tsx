import { Redirect, useLocalSearchParams } from 'expo-router';

export default function ReadStudyLesson() {
  const { courseId = '', lessonId = '' } = useLocalSearchParams<{ courseId: string; lessonId: string }>();
  return <Redirect href={`/study/${courseId}/${encodeURIComponent(lessonId)}`} />;
}
