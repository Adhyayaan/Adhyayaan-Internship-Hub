import { DIFFICULTIES, type Difficulty } from '@/lib/games/difficulty';

export function DifficultyPicker({ value, onChange, details }: { value: Difficulty; onChange: (d: Difficulty) => void; details: Record<Difficulty, string> }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-3">
      <legend className="mb-2 text-sm font-semibold text-primary">Difficulty</legend>
      {DIFFICULTIES.map(({ id, label }) => (
        <label key={id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-secondary">
          <input type="radio" name="game-difficulty" value={id} checked={value === id} onChange={() => onChange(id)} className="accent-primary" />
          <span><strong className="block text-sm text-primary">{label}</strong><span className="block text-xs text-muted-foreground">{details[id]}</span></span>
        </label>
      ))}
    </fieldset>
  );
}
