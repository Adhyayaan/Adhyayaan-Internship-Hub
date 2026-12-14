import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { SudokuGameContainer } from '@/components/games/sudoku/SudokuGameContainer';
import { useTitle } from '@/lib/app';

export default function SudokuPage() {
  useTitle('Sudoku');
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4">
        <Link href="/games" className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-primary" data-testid="link-back-games">
          <ArrowLeft className="h-4 w-4" />Games
        </Link>
        <h1 className="font-display text-3xl font-semibold text-primary md:text-4xl">Sudoku</h1>
      </div>
      <SudokuGameContainer />
    </div>
  );
}
