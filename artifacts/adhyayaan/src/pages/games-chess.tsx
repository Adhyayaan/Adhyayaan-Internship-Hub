import { GameFrame } from '@/components/games/GameFrame';
import { ChessGameContainer } from '@/components/games/chess/ChessGameContainer';
import { useTitle } from '@/lib/app';

export default function ChessPage() {
  useTitle('Chess');
  return <GameFrame title="Chess" game="chess"><ChessGameContainer /></GameFrame>;
}
