import { GameFrame } from '@/components/games/GameFrame';
import { SudokuGameContainer } from '@/components/games/sudoku/SudokuGameContainer';
import { useTitle } from '@/lib/app';

export default function SudokuPage() {
  useTitle('Sudoku');
  return <GameFrame title="Sudoku" game="sudoku"><SudokuGameContainer /></GameFrame>;
}
