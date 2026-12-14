import { Eraser, Lightbulb, PencilLine, Redo2, Undo2 } from 'lucide-react';

type Action = { id: string; label: string; icon: typeof Eraser; onClick: () => void; disabled?: boolean; pressed?: boolean; badge?: string };

export function NumberPadControls({
  remaining, notesMode, canUndo, canRedo, canErase, hintsLeft, disabled,
  onDigit, onUndo, onRedo, onErase, onToggleNotes, onHint,
}: {
  remaining: number[]; notesMode: boolean; canUndo: boolean; canRedo: boolean; canErase: boolean; hintsLeft: number; disabled: boolean;
  onDigit: (d: number) => void; onUndo: () => void; onRedo: () => void; onErase: () => void; onToggleNotes: () => void; onHint: () => void;
}) {
  const actions: Action[] = [
    { id: 'undo', label: 'Undo', icon: Undo2, onClick: onUndo, disabled: !canUndo },
    { id: 'redo', label: 'Redo', icon: Redo2, onClick: onRedo, disabled: !canRedo },
    { id: 'erase', label: 'Erase', icon: Eraser, onClick: onErase, disabled: !canErase },
    { id: 'notes', label: 'Notes', icon: PencilLine, onClick: onToggleNotes, pressed: notesMode, badge: notesMode ? 'On' : 'Off' },
    { id: 'hint', label: 'Hint', icon: Lightbulb, onClick: onHint, disabled: hintsLeft === 0, badge: String(hintsLeft) },
  ];
  return (
    <>
      <div className="sd-actions" role="toolbar" aria-label="Sudoku tools">
        {actions.map((a) => (
          <button key={a.id} type="button" onClick={a.onClick} disabled={disabled || a.disabled} aria-pressed={a.pressed}
            aria-label={a.id === 'hint' ? `Hint, ${hintsLeft} left` : a.id === 'notes' ? `Notes mode ${notesMode ? 'on' : 'off'} (N)` : a.label}
            data-testid={`button-sudoku-${a.id}`} className={`sd-action ${a.pressed ? 'sd-action-on' : ''}`}>
            <span className="relative">
              <a.icon className="h-5 w-5" aria-hidden="true" />
              {a.badge && <span className="sd-action-badge" aria-hidden="true">{a.badge}</span>}
            </span>
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <div className={`sd-pad ${notesMode ? 'sd-pad-notes' : ''}`} role="group" aria-label={notesMode ? 'Write a note' : 'Place a number'}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
          const done = remaining[d] === 0;
          return (
            <button key={d} type="button" onClick={() => onDigit(d)} disabled={disabled || done} data-testid={`button-digit-${d}`}
              aria-label={done ? `${d}, all placed` : `${notesMode ? 'Note' : 'Place'} ${d}, ${remaining[d]} left`} className="sd-digit">
              <span className="sd-digit-n">{d}</span>
              <span className="sd-digit-left" aria-hidden="true">{done ? '✓' : remaining[d]}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
