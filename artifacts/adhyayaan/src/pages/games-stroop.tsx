import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { StroopGameContainer } from '@/components/games/stroop/StroopGameContainer';
import { useTitle } from '@/lib/app';

export default function StroopPage() {
  useTitle('Stroop Color-Word');
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <Link href="/games" className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft className="h-4 w-4" />Games
        </Link>
        <h1 className="font-display text-3xl font-semibold text-primary md:text-4xl">Stroop Color-Word</h1>
        <p className="mt-1 text-sm text-muted-foreground">Choose the ink color, even when the word names a different color.</p>
      </div>
      <StroopGameContainer />
    </div>
  );
}
