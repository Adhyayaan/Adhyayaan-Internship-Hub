import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { ChessGameContainer } from '@/components/games/chess/ChessGameContainer';
import { useTitle } from '@/lib/app';

export default function ChessPage() {
  useTitle('Chess');
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/games" className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-primary" data-testid="link-back-games">
            <ArrowLeft className="h-4 w-4" />Games
          </Link>
          <h1 className="font-display text-3xl font-semibold text-primary md:text-4xl">Chess</h1>
        </div>
      </div>
      <ChessGameContainer />
    </div>
  );
}
