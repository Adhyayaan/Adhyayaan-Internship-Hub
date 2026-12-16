import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'wouter';
import './game-layout.css';

export function GameFrame({ title, game, children }: { title: string; game: string; children: ReactNode }) {
  return (
    <section className={`game-frame game-frame-${game}`} aria-labelledby="game-title">
      <header className="game-header">
        <Link href="/games" className="game-back" data-testid="link-back-games"><ArrowLeft className="h-4 w-4" />Games</Link>
        <h1 id="game-title" className="font-display font-semibold text-primary">{title}</h1>
      </header>
      <div className="game-content" data-testid="game-content">{children}</div>
    </section>
  );
}
