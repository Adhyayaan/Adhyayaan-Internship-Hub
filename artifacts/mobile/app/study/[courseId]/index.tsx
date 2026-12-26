import { useLocalSearchParams } from 'expo-router';
import { StudyScreen } from '../../../src/components/study/Reader';

export default function StudyCover() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  return <StudyScreen courseId={courseId} />;
}
