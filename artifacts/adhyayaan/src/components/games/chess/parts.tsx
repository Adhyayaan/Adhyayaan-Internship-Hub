import type { ReactNode } from 'react';
import type { Color, PieceSymbol } from 'chess.js';
import { Copy, Plus, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatClock, LEVELS, PIECE_NAME, TIME_CONTROLS, type Result, type Setup } from '@/lib/chess/game';
import { Piece } from './pieces';

/** One side of the game: name, the pieces it has taken, its material lead and its clock. */
export function PlayerCard({
  color, name, active, thinking, captured, lead, clockMs, lowTime,
}: { color: Color; name: string; active: boolean; thinking: boolean; captured: PieceSymbol[]; lead: number; clockMs: number | null; lowTime: boolean }) {
  const opp: Color = color === 'w' ? 'b' : 'w';
  return (
    <div className={`cp-card ${active ? 'cp-active' : ''}`} data-testid={`player-${color}`}>
      <span className={`cp-swatch ${color === 'w' ? 'bg-[#FBFAF6]' : 'bg-[#2A2E3B]'}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">
          {name}
          {thinking && <span className="cp-thinking ml-2 text-xs font-normal text-muted-foreground" data-testid="status-thinking">thinking…</span>}
        </p>
        <p className="flex min-h-5 flex-wrap items-center gap-x-0.5 text-xs text-muted-foreground"
          aria-label={captured.length ? `Captured: ${captured.map((p) => PIECE_NAME[p]).join(', ')}${lead > 0 ? `. Ahead by ${lead}` : ''}` : 'No captures yet'}>
          {captured.map((p, i) => <Piece key={i} type={p} color={opp} className="-mr-1 h-4 w-4" />)}
          {lead > 0 && <span className="ml-2 font-semibold text-foreground" data-testid={`lead-${color}`}>+{lead}</span>}
        </p>
      </div>
      {clockMs !== null && (
        <span className={`cp-clock ${active ? 'cp-clock-on' : ''} ${lowTime ? 'cp-clock-low' : ''}`} role="timer" aria-label={`${name} clock ${formatClock(clockMs)}`} data-testid={`clock-${color}`}>
          {formatClock(clockMs)}
        </span>
      )}
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onChange, name }: { label: string; name: string; value: T; options: { id: T; label: string; detail?: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as T)} data-testid={`setup-${name}`}
        className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-card px-2 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}{o.detail ? ` · ${o.detail}` : ''}</option>
        ))}
      </select>
    </label>
  );
}

export function GameSetupForm({ setup, onChange, onStart, startLabel = 'Start game' }: { setup: Setup; onChange: (s: Setup) => void; onStart: () => void; startLabel?: string }) {
  const set = (patch: Partial<Setup>) => onChange({ ...setup, ...patch });
  return (
    <div className="game-chess-setup-form grid grid-cols-2 gap-3">
      <Choice label="Opponent" name="mode" value={setup.mode} onChange={(mode) => set({ mode })}
        options={[{ id: 'ai', label: 'Computer', detail: 'Play against the computer' }, { id: 'local', label: 'Pass and play', detail: 'Two players, one device' }]} />
      {setup.mode === 'ai' && (
        <>
          <Choice label="Difficulty" name="level" value={setup.level} onChange={(level) => set({ level })} options={LEVELS} />
          <Choice label="You play" name="color" value={setup.playerColor} onChange={(playerColor) => set({ playerColor })}
            options={[{ id: 'w', label: 'White' }, { id: 'b', label: 'Black' }, { id: 'random', label: 'Random' }]} />
        </>
      )}
      <Choice label="Clock (each player)" name="time" value={setup.time} onChange={(time) => set({ time })} options={TIME_CONTROLS.map((t) => ({ id: t.id, label: t.label, detail: t.detail }))} />
      <Button className="col-span-2 min-h-11 w-full" onClick={onStart} data-testid="button-start-game"><Timer />{startLabel}</Button>
    </div>
  );
}

export function EndGameModal({ result, open, onOpenChange, onNew, onCopy, subtitle }: { result: Result | null; open: boolean; onOpenChange: (o: boolean) => void; onNew: () => void; onCopy: () => void; subtitle: ReactNode }) {
  return (
    <Dialog open={open && !!result} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm text-center" data-testid="dialog-game-over">
        <DialogHeader className="items-center text-center sm:text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Game over · {result?.result.replace('1/2-1/2', '½–½')}</p>
          <DialogTitle className="font-display text-3xl text-primary">{subtitle}</DialogTitle>
          <DialogDescription className="first-letter:uppercase">{result?.reason}.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button className="min-h-11 w-full" onClick={onNew} data-testid="button-end-new"><Plus />New game</Button>
          <Button variant="outline" className="min-h-11 w-full" onClick={onCopy}><Copy />Copy PGN</Button>
          <Button variant="ghost" className="min-h-11 w-full" onClick={() => onOpenChange(false)}>Look at the board</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
