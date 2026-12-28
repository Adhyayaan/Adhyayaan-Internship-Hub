import { Redirect, useLocalSearchParams } from 'expo-router';

// /guide/curriculum/:courseId on the web reads the book as a learner; the app's reader is /study (read-only for guides).
export default function ReadStudyBook() {
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();
  return <Redirect href={`/study/${courseId}`} />;
}
