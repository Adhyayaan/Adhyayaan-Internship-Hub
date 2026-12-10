import { Mountain, Sprout, Workflow } from 'lucide-react';

/** Visual pieces for the Practice page. Every shape is drawn from the learner's own practice data. */

export type ConceptStat = { name: string; correct: number; total: number };

const INK = { navy: 'hsl(var(--primary))', teal: 'hsl(var(--ledger))', coral: 'hsl(var(--accent))', turmeric: 'hsl(var(--turmeric))', rule: 'hsl(var(--border))' };

export const conceptState = (c: ConceptStat) => {
  const r = c.correct / Math.max(1, c.total);
  return r >= 0.67 ? 'secure' : r < 0.5 ? 'review' : 'building';
};
const STATE_COLOUR = { secure: INK.teal, building: INK.turmeric, review: INK.coral } as const;

/**
 * Concept map: the learner sits in the middle; each concept they have practised is a node
 * coloured by how often they answered it correctly. Nodes link to their nearest neighbours.
 */
export function ConceptNetwork({ concepts }: { concepts: ConceptStat[] }) {
  const W = 420, H = 230, cx = W / 2, cy = H / 2;
  const placeholder = concepts.length === 0;
  const items = placeholder ? Array.from({ length: 9 }, (_, i) => ({ name: `concept ${i + 1}`, correct: 0, total: 0 })) : concepts.slice(0, 14);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const nodes = items.map((c, i) => {
    const t = (i + 1) / (items.length + 1);
    const radius = 0.35 + 0.65 * Math.sqrt(t);
    const angle = i * golden - Math.PI / 2;
    return { c, x: cx + Math.cos(angle) * radius * (W / 2 - 34), y: cy + Math.sin(angle) * radius * (H / 2 - 22), r: placeholder ? 4 : 4 + Math.min(4, c.total) };
  });
  const links = new Set<string>();
  nodes.forEach((n, i) => {
    nodes.map((m, j) => ({ j, d: (m.x - n.x) ** 2 + (m.y - n.y) ** 2 })).filter((o) => o.j !== i).sort((p, q) => p.d - q.d).slice(0, 2)
      .forEach(({ j }) => links.add([Math.min(i, j), Math.max(i, j)].join('-')));
  });
  const label = placeholder
    ? 'Concept map. It fills in as you answer practice questions.'
    : `Concept map of ${items.length} concepts: ${items.map((c) => `${c.name}, ${c.correct} of ${c.total} correct`).join('; ')}.`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img" aria-label={label} data-testid="practice-concept-map">
      {/* faint circuit rules behind the map */}
      <g stroke={INK.rule} strokeWidth={1} fill="none" opacity={0.9}>
        <path d={`M8 ${H - 40} H70 L92 ${H - 62} H140`} /><path d={`M${W - 8} 34 H${W - 76} L${W - 96} 54 H${W - 150}`} />
        <path d={`M18 40 H60 L74 26 H118`} /><path d={`M${W - 20} ${H - 26} H${W - 90} L${W - 104} ${H - 40}`} />
        <circle cx={140} cy={H - 62} r={2.5} fill={INK.rule} /><circle cx={W - 150} cy={54} r={2.5} fill={INK.rule} />
      </g>
      <circle cx={cx} cy={cy} r={Math.min(W, H) / 2 - 10} fill="none" stroke={INK.rule} strokeDasharray="2 6" />
      <circle cx={cx} cy={cy} r={Math.min(W, H) / 4} fill="none" stroke={INK.rule} strokeDasharray="2 6" />
      <g stroke={INK.navy} strokeOpacity={placeholder ? 0.12 : 0.22} strokeWidth={1.25}>
        {[...links].map((k) => { const [i, j] = k.split('-').map(Number); return <line key={k} x1={nodes[i!]!.x} y1={nodes[i!]!.y} x2={nodes[j!]!.x} y2={nodes[j!]!.y} />; })}
        {nodes.map((n, i) => i % 3 === 0 && <line key={`c${i}`} x1={cx} y1={cy} x2={n.x} y2={n.y} strokeDasharray="3 4" />)}
      </g>
      {nodes.map((n, i) => {
        const colour = placeholder ? INK.navy : STATE_COLOUR[conceptState(n.c)];
        return (
          <g key={i} className="practice-node" style={{ animationDelay: `${i * 70}ms` }}>
            <circle cx={n.x} cy={n.y} r={n.r + 7} fill={colour} opacity={placeholder ? 0.05 : 0.14} />
            <circle cx={n.x} cy={n.y} r={n.r} fill={colour} fillOpacity={placeholder ? 0.22 : 1} stroke="hsl(var(--card))" strokeWidth={2}>
              {!placeholder && <title>{`${n.c.name}: ${n.c.correct} of ${n.c.total} correct`}</title>}
            </circle>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r={20} fill={INK.navy} opacity={0.08} />
      <circle cx={cx} cy={cy} r={11} fill={INK.navy} stroke="hsl(var(--card))" strokeWidth={3} />
      <text x={cx} y={cy + 34} textAnchor="middle" className="fill-muted-foreground text-[10px] font-bold uppercase tracking-[.14em]">You</text>
    </svg>
  );
}

export function ConceptLegend() {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--ledger))]" aria-hidden /><span title="2 in 3 or better">Secure</span></li>
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--turmeric))]" aria-hidden />Building</li>
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />Review next</li>
    </ul>
  );
}

const LEVELS = [
  { n: 1, name: 'Foundation', what: 'Short examples with guided reasoning', icon: Sprout },
  { n: 2, name: 'Intermediate', what: 'Use ideas in new situations', icon: Workflow },
  { n: 3, name: 'Advanced', what: 'Analyse evidence and trade-offs', icon: Mountain },
];

/** The three practice levels, the learner's next level and the rule for moving between them. */
export function LevelPath({ value, suggested, disabled, onChange }: {
  value: number | null;
  suggested: number | undefined;
  disabled: boolean;
  onChange: (level: number) => void;
}) {
  return (
    <fieldset disabled={disabled} className="grid gap-3 md:grid-cols-3" aria-labelledby="level-heading" data-testid="practice-level-path">
      {LEVELS.map((level) => {
        const selected = value === level.n;
        return (
          <label key={level.name} className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors focus-within:ring-2 focus-within:ring-ring ${selected ? 'border-primary bg-primary/[.04]' : 'border-border hover:border-primary/40'}`}>
            <input type="radio" name="practice-level" value={level.n} checked={selected} onChange={() => onChange(level.n)} className="sr-only" />
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'}`} aria-hidden>
              <level.icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight text-primary">{level.name}</span>
              <span className="block text-xs text-muted-foreground">{level.what}</span>
              {suggested === level.n && <span className="text-xs font-semibold text-accent">Suggested</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** A ring gauge for a 0–100 value, with the number in the middle. */
export function ScoreRing({ value, label, size = 112 }: { value: number | null; label: string; size?: number }) {
  const r = 42, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={value === null ? `${label}: no score yet` : `${label}: ${Math.round(v)}%`}>
        <circle cx={50} cy={50} r={r} fill="none" stroke="hsl(var(--secondary))" strokeWidth={8} />
        {value !== null && <circle cx={50} cy={50} r={r} fill="none" stroke={INK.navy} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} className="transition-[stroke-dasharray] duration-700 motion-reduce:transition-none" />}
      </svg>
      <span className="absolute inset-0 grid place-content-center text-center">
        <span className="font-display text-[1.6rem] font-black leading-none tabular-nums text-primary">{value === null ? '—' : `${Math.round(v)}%`}</span>
        <span className="mt-1 text-[10px] font-semibold text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}

export const SKILLS = [
  { key: 'understand', label: 'Understand' },
  { key: 'apply', label: 'Apply' },
  { key: 'analyze', label: 'Analyse' },
] as const;

/** A three-axis radar of accuracy by question type. With no data it shows a dashed outline. */
export function SkillRadar({ stats }: { stats: Record<string, { c: number; t: number }> }) {
  const S = 220, cx = S / 2, cy = S / 2 + 8, R = 78;
  const point = (i: number, f: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f] as const; };
  const has = SKILLS.some((s) => stats[s.key]?.t);
  const values = SKILLS.map((s) => (stats[s.key]?.t ? stats[s.key]!.c / stats[s.key]!.t : 0));
  const poly = (f: (i: number) => number) => SKILLS.map((_, i) => point(i, f(i)).join(',')).join(' ');
  const desc = has ? SKILLS.map((s, i) => `${s.label} ${Math.round(values[i]! * 100)}%`).join(', ') : 'No answers yet';
  return (
    <svg viewBox={`-28 0 ${S + 56} ${S}`} width="100%" style={{ maxWidth: 260 }} className="mx-auto block h-auto" role="img" aria-label={`Accuracy by question type: ${desc}`} data-testid="practice-skill-radar">
      {[1 / 3, 2 / 3, 1].map((f) => <polygon key={f} points={poly(() => f)} fill="none" stroke={INK.rule} strokeWidth={1} />)}
      {SKILLS.map((_, i) => { const [x, y] = point(i, 1); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={INK.rule} strokeWidth={1} />; })}
      {has
        ? <><polygon points={poly((i) => Math.max(0.06, values[i]!))} fill={INK.navy} fillOpacity={0.12} stroke={INK.navy} strokeWidth={2} strokeLinejoin="round" />
          {SKILLS.map((_, i) => { const [x, y] = point(i, Math.max(0.06, values[i]!)); return <circle key={i} cx={x} cy={y} r={4} fill={INK.navy} stroke="hsl(var(--card))" strokeWidth={2} />; })}</>
        : <polygon points={poly(() => 0.55)} fill={INK.navy} fillOpacity={0.04} stroke={INK.navy} strokeOpacity={0.35} strokeWidth={1.5} strokeDasharray="4 4" />}
      {SKILLS.map((s, i) => {
        const [x, y] = point(i, 1.22);
        return <text key={s.key} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-primary text-[11px] font-bold">
          {s.label}{has && <tspan className="fill-muted-foreground font-semibold"> {Math.round(values[i]! * 100)}%</tspan>}
        </text>;
      })}
    </svg>
  );
}

/** Scores of the last sets, oldest to newest, out of the number of questions. */
export function ScoreTrend({ percentages }: { percentages: number[] }) {
  if (percentages.length < 2) return null;
  const W = 260, H = 80, pad = 8, step = (W - pad * 2) / (percentages.length - 1);
  const pts = percentages.map((percent, i) => [pad + i * step, H - pad - (percent / 100) * (H - pad * 2)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-20 w-full" preserveAspectRatio="none" role="img" aria-label={`Scores of your last ${percentages.length} sets, oldest first: ${percentages.map((percent) => `${Math.round(percent)}%`).join(', ')}`}>
      {[0, 0.5, 1].map((f) => <line key={f} x1={0} x2={W} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)} stroke={INK.rule} strokeDasharray={f === 1 ? undefined : '3 5'} vectorEffect="non-scaling-stroke" />)}
      <path d={`${d}L${pts[pts.length - 1]![0]},${H - pad}L${pad},${H - pad}Z`} fill={INK.teal} opacity={0.1} />
      <path d={d} fill="none" stroke={INK.teal} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
