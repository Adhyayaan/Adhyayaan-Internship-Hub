import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { DualNBackContainer } from '@/components/games/nback/DualNBackContainer';
import { useTitle } from '@/lib/app';

export default function NBackPage() {
  useTitle('Dual N-Back');
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4">
        <Link href="/games" className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-primary" data-testid="link-back-games">
          <ArrowLeft className="h-4 w-4" />Games
        </Link>
        <h1 className="font-display text-3xl font-semibold text-primary md:text-4xl">Dual N-Back</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">A working-memory exercise: keep the last few squares and letters in mind and spot when one repeats.</p>
      </div>
      <DualNBackContainer />
    </div>
  );
}
