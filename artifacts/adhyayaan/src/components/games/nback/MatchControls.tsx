import { Ear, Grid3x3 } from 'lucide-react';
import type { Channel } from '@/lib/nback/engine';

/** idle, pressed (exam mode), hit, falseAlarm, or miss (shown just after the trial ends). */
export type ButtonState = 'idle' | 'pressed' | 'hit' | 'falseAlarm' | 'miss';

const TEXT: Record<ButtonState, string> = { idle: '', pressed: 'Answer locked in', hit: 'Correct', falseAlarm: 'Not a match', miss: 'Missed match' };

export function MatchControls({ channels, state, enabled, onPress }: { channels: Channel[]; state: Record<Channel, ButtonState>; enabled: boolean; onPress: (c: Channel) => void }) {
  const buttons: { c: Channel; label: string; keys: string; icon: typeof Ear }[] = [
    { c: 'position', label: 'Position', keys: 'A', icon: Grid3x3 },
    { c: 'audio', label: 'Audio', keys: 'L', icon: Ear },
  ];
  return (
    <div className={`nb-controls ${channels.length === 1 ? 'nb-controls-single' : ''}`}>
      {buttons.filter((b) => channels.includes(b.c)).map((b) => (
        <button key={b.c} type="button" disabled={!enabled} onClick={() => onPress(b.c)} data-testid={`button-match-${b.c}`} data-state={state[b.c]}
          aria-label={`${b.label} match, key ${b.keys}${state[b.c] !== 'idle' ? `. ${TEXT[state[b.c]]}` : ''}`} className={`nb-match nb-${state[b.c]}`}>
          <b.icon className="h-6 w-6" aria-hidden="true" />
          <span className="nb-match-label">{b.label} match</span>
          <kbd className="nb-kbd" aria-hidden="true">{b.keys}</kbd>
          <span className="nb-match-note" aria-hidden="true">{TEXT[state[b.c]]}</span>
        </button>
      ))}
    </div>
  );
}
