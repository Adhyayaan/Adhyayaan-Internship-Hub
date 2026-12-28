import { Redirect, useLocalSearchParams } from 'expo-router';

export default function ReadStudyBook() {
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();
  return <Redirect href={`/study/${courseId}`} />;
}
