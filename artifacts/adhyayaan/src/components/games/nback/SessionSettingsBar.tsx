import { MAX_MANUAL_N, SPEEDS, type FeedbackMode, type PlayMode, type Prefs, type SpeedId } from '@/lib/nback/engine';

export function Segmented<T extends string | number>({ label, value, options, onChange, name }: { label: string; name: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</legend>
      <div role="radiogroup" aria-label={label} className="nb-seg">
        {options.map((o) => (
          <button key={String(o.id)} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)} data-testid={`nback-${name}-${o.id}`}
            className={value === o.id ? 'nb-seg-on' : ''}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

export function SessionSettingsBar({ prefs, speechOk, onChange }: { prefs: Prefs; speechOk: boolean; onChange: (patch: Partial<Prefs>) => void }) {
  const levels = Array.from({ length: MAX_MANUAL_N }, (_, i) => ({ id: i + 1, label: String(i + 1) }));
  return (
    <section className="nb-settings ink-card" aria-label="Session settings">
      <Segmented label="Channels" name="mode" value={prefs.mode} onChange={(mode: PlayMode) => onChange({ mode })}
        options={[{ id: 'dual', label: 'Dual' }, { id: 'position', label: 'Position only' }, { id: 'audio', label: 'Audio only' }].filter((o) => speechOk || o.id === 'position') as { id: PlayMode; label: string }[]} />
      <Segmented label={prefs.adaptive ? 'Starting N (adaptive)' : 'N level'} name="n" value={prefs.n} onChange={(n: number) => onChange({ n })}
        options={prefs.n > MAX_MANUAL_N ? [...levels, { id: prefs.n, label: String(prefs.n) }] : levels} />
      <Segmented label="Level" name="adaptive" value={prefs.adaptive ? 'adaptive' : 'fixed'} onChange={(v: string) => onChange({ adaptive: v === 'adaptive' })}
        options={[{ id: 'adaptive', label: 'Adaptive' }, { id: 'fixed', label: 'Fixed' }]} />
      <Segmented label="Speed" name="speed" value={prefs.speed} onChange={(speed: SpeedId) => onChange({ speed })}
        options={SPEEDS.map((s) => ({ id: s.id, label: `${s.label} ${s.ms / 1000}s` }))} />
      <Segmented label="Feedback" name="feedback" value={prefs.feedback} onChange={(feedback: FeedbackMode) => onChange({ feedback })}
        options={[{ id: 'training', label: 'Training' }, { id: 'exam', label: 'Exam' }]} />
    </section>
  );
}
