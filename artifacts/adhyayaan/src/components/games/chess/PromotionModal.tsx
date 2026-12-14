import type { Color, PieceSymbol } from 'chess.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PIECE_NAME } from '@/lib/chess/game';
import { Piece } from './pieces';

const CHOICES: Exclude<PieceSymbol, 'p' | 'k'>[] = ['q', 'r', 'b', 'n'];

export function PromotionModal({ color, open, onPick, onCancel }: { color: Color; open: boolean; onPick: (p: 'q' | 'r' | 'b' | 'n') => void; onCancel: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent className="max-w-sm" data-testid="dialog-promotion">
        <DialogHeader>
          <DialogTitle>Promote your pawn</DialogTitle>
          <DialogDescription>Choose the piece your pawn becomes. Most players pick the queen.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-4 gap-2">
          {CHOICES.map((p, i) => (
            <button key={p} type="button" autoFocus={i === 0} onClick={() => onPick(p)} data-testid={`button-promote-${p}`}
              className="flex min-h-11 flex-col items-center gap-1 rounded-xl border border-border bg-secondary/40 p-2 text-xs font-medium capitalize text-foreground transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
              <Piece type={p} color={color} className="h-12 w-12" />
              {PIECE_NAME[p]}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
