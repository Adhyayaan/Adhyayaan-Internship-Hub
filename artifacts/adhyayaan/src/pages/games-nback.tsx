import { GameFrame } from '@/components/games/GameFrame';
import { DualNBackContainer } from '@/components/games/nback/DualNBackContainer';
import { useTitle } from '@/lib/app';

export default function NBackPage() {
  useTitle('Dual N-Back');
  return <GameFrame title="Dual N-Back" game="nback"><DualNBackContainer /></GameFrame>;
}
