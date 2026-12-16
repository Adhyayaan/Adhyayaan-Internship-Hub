import { GameFrame } from '@/components/games/GameFrame';
import { StroopGameContainer } from '@/components/games/stroop/StroopGameContainer';
import { useTitle } from '@/lib/app';

export default function StroopPage() {
  useTitle('Stroop Color-Word');
  return <GameFrame title="Stroop Color-Word" game="stroop"><StroopGameContainer /></GameFrame>;
}
