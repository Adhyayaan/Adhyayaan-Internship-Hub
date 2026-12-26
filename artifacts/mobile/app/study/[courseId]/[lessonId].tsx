import { useLocalSearchParams } from 'expo-router';
import { StudyScreen } from '../../../src/components/study/Reader';

export default function StudyLesson() {
  const { courseId, lessonId } = useLocalSearchParams<{ courseId: string; lessonId: string }>();
  return <StudyScreen courseId={courseId} lessonId={lessonId} />;
}
