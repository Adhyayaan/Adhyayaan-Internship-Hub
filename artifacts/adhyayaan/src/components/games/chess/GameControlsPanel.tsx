import { FlagTriangleRight, Handshake, Lightbulb, Loader2, Plus, Repeat2, Undo2, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { BOARD_THEMES, type ThemeId } from '@/lib/chess/game';

export function GameControlsPanel({
  canUndo, canResign, canOfferDraw, drawPending, muted, theme, showAutoFlip, autoFlip, canHint, hintLoading, onHint,
  onNew, onUndo, onFlip, onResign, onOfferDraw, onToggleMute, onTheme, onAutoFlip,
}: {
  canHint: boolean; hintLoading: boolean; onHint: () => void;
  canUndo: boolean; canResign: boolean; canOfferDraw: boolean; drawPending: boolean; muted: boolean; theme: ThemeId; showAutoFlip: boolean; autoFlip: boolean;
  onNew: () => void; onUndo: () => void; onFlip: () => void; onResign: () => void; onOfferDraw: () => void;
  onToggleMute: () => void; onTheme: (t: ThemeId) => void; onAutoFlip: (on: boolean) => void;
}) {
  const btn = 'min-h-11 justify-start';
  return (
    <section className="ink-card space-y-4 p-4" aria-label="Game controls">
      <Button variant="secondary" className="min-h-11 w-full border border-[hsl(var(--turmeric)/.5)] bg-[hsl(var(--turmeric)/.14)] hover:bg-[hsl(var(--turmeric)/.24)]" onClick={onHint} disabled={!canHint || hintLoading} data-testid="button-chess-hint">
        {hintLoading ? <Loader2 className="animate-spin" /> : <Lightbulb />}{hintLoading ? 'Finding a good move…' : 'Hint: show me a good move'}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button className={btn} onClick={onNew} data-testid="button-new-game"><Plus />New game</Button>
        <Button variant="outline" className={btn} onClick={onUndo} disabled={!canUndo} data-testid="button-undo"><Undo2 />Undo</Button>
        <Button variant="outline" className={btn} onClick={onFlip} data-testid="button-flip"><Repeat2 />Flip board</Button>
        <Button variant="outline" className={btn} onClick={onToggleMute} aria-pressed={muted} data-testid="button-mute">
          {muted ? <VolumeX /> : <Volume2 />}{muted ? 'Sound off' : 'Sound on'}
        </Button>
        <Button variant="outline" className={btn} onClick={onOfferDraw} disabled={!canOfferDraw || drawPending} data-testid="button-offer-draw"><Handshake />{drawPending ? 'Offer sent…' : 'Offer draw'}</Button>
        <Button variant="outline" className={`${btn} text-destructive hover:text-destructive`} onClick={onResign} disabled={!canResign} data-testid="button-resign"><FlagTriangleRight />Resign</Button>
      </div>
      {showAutoFlip && (
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border px-3 text-sm">
          <span><span className="font-medium text-foreground">Auto-flip</span><span className="block text-xs text-muted-foreground">Turn the board to face the player to move</span></span>
          <Switch checked={autoFlip} onCheckedChange={onAutoFlip} data-testid="switch-auto-flip" />
        </label>
      )}
      <fieldset>
        <legend className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Board</legend>
        <div role="radiogroup" aria-label="Board colours" className="grid grid-cols-3 gap-2">
          {(Object.keys(BOARD_THEMES) as ThemeId[]).map((id) => {
            const t = BOARD_THEMES[id];
            return (
              <button key={id} type="button" role="radio" aria-checked={theme === id} onClick={() => onTheme(id)} data-testid={`button-theme-${id}`}
                className={`flex min-h-11 flex-col items-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${theme === id ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground hover:border-primary/40'}`}>
                <span className="grid h-6 w-6 grid-cols-2 overflow-hidden rounded" aria-hidden="true">
                  <span style={{ background: t.light }} /><span style={{ background: t.dark }} /><span style={{ background: t.dark }} /><span style={{ background: t.light }} />
                </span>
                {t.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
