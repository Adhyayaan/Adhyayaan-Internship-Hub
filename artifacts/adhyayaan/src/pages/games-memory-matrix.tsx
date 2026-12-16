import { GameFrame } from '@/components/games/GameFrame';
import { MemoryMatrixContainer } from '@/components/games/memory-matrix/MemoryMatrixContainer';
import { useTitle } from '@/lib/app';

export default function MemoryMatrixPage() {
  useTitle('Memory Matrix');
  return <GameFrame title="Memory Matrix" game="memory-matrix"><MemoryMatrixContainer /></GameFrame>;
}
