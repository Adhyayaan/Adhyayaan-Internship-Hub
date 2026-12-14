import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ListOrdered } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { moveRows } from '@/lib/chess/game';

export function MoveHistorySidebar({ san, pgn }: { san: string[]; pgn: () => string }) {
  const rows = moveRows(san);
  const listRef = useRef<HTMLOListElement>(null);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [san.length]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(pgn()); setCopied('ok'); }
    catch { setCopied('fail'); }
    window.setTimeout(() => setCopied(null), 2000);
  };

  const last = san.length - 1;
  return (
    <section className="ink-card flex min-h-0 flex-col p-4" aria-labelledby="chess-moves-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="chess-moves-title" className="flex items-center gap-2 font-semibold text-primary"><ListOrdered className="h-4 w-4 text-accent" />Moves</h2>
        <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={copy} disabled={!san.length} data-testid="button-copy-pgn">
          {copied === 'ok' ? <Check /> : <Copy />}{copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy PGN'}
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No moves yet. White moves first.</p>
      ) : (
        <ol ref={listRef} className="cm-list min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-lg border border-border font-mono text-sm" data-testid="list-moves">
          {rows.map((r) => (
            <li key={r.n} className="grid grid-cols-[2.75rem_1fr_1fr] items-center odd:bg-secondary/40">
              <span className="px-2 py-1.5 text-muted-foreground">{r.n}.</span>
              <span className={`px-2 py-1.5 ${r.whitePly === last ? 'cm-current' : ''}`}>{r.white ?? '…'}</span>
              <span className={`px-2 py-1.5 ${r.blackPly === last ? 'cm-current' : ''}`}>{r.black ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
