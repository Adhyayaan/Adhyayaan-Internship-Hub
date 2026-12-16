import { COLORS, RULE_LABELS, type Trial } from '@/lib/stroop/engine';

export function StimulusWordCard({ trial, feedback }: { trial: Trial; feedback: 'correct' | 'wrong' | null }) {
  const ink = COLORS.find((color) => color.id === trial.ink)!;
  return (
    <div className="game-stroop-word space-y-3">
      <p aria-live="polite" data-testid="stroop-rule"
        className={`mx-auto w-fit rounded-full border px-4 py-1.5 text-center text-xs font-bold uppercase tracking-wider ${trial.rule === 'word' ? 'border-accent/40 bg-accent/10 text-accent' : 'border-border bg-secondary text-primary'}`}>
        {RULE_LABELS[trial.rule]}
      </p>
      <div className={`stroop-stimulus grid min-h-36 place-items-center rounded-2xl border-2 border-slate-200 bg-white px-4 py-6 text-center sm:min-h-48 ${feedback ? `stroop-${feedback}` : ''}`}
        data-testid="stroop-stimulus" data-ink={trial.ink}>
        <span className="text-5xl font-black uppercase leading-none tracking-tight sm:text-7xl" style={{ color: ink.ink }}>{trial.word}</span>
      </div>
    </div>
  );
}
