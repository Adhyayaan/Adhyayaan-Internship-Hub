import { GameFrame } from '@/components/games/GameFrame';
import { MathSprintContainer } from '@/components/games/math-sprint/MathSprintContainer';
import { useTitle } from '@/lib/app';

export default function MathSprintPage() {
  useTitle('Mental Math Sprint');
  return <GameFrame title="Mental Math Sprint" game="math-sprint"><MathSprintContainer /></GameFrame>;
}
