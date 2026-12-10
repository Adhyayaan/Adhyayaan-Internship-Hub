import { ArrowRight, Check, FileCheck2 } from 'lucide-react';
import type { ProjectStage } from '@/lib/project-stage';
import type { RubricCriterion } from '@/lib/project-rubric';

/* ---------- Page header: a quiet study-desk drawing ---------- */

/** Decorative: a ring binder, an open notebook, a plant and a pencil, drawn in the brand inks. */
export function ProjectsIllustration() {
  return (
    <svg aria-hidden viewBox="0 0 260 170" className="h-auto w-full max-w-[17rem]" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="140" cy="156" rx="112" ry="9" fill="hsl(var(--secondary))" />
      {/* plant */}
      <path d="M40 112h30l-4 36H44z" fill="hsl(var(--accent) / .85)" stroke="hsl(var(--primary))" strokeWidth="1.5" />
      <path d="M55 112c0-18 0-30 2-44" stroke="hsl(var(--ledger))" strokeWidth="2" />
      <path d="M56 92c-14-2-22-10-24-22 12 0 22 8 24 22zM57 80c4-14 14-20 26-20-2 12-12 20-26 20zM56 102c10-8 20-8 28-4-8 8-18 8-28 4z" fill="hsl(var(--ledger) / .75)" stroke="hsl(var(--ledger))" strokeWidth="1.2" />
      {/* ring binder */}
      <rect x="150" y="22" width="70" height="96" rx="6" fill="hsl(var(--card))" stroke="hsl(var(--primary))" strokeWidth="1.5" transform="rotate(8 185 70)" />
      <rect x="160" y="34" width="50" height="6" rx="3" fill="hsl(var(--turmeric) / .7)" transform="rotate(8 185 70)" />
      <g stroke="hsl(var(--primary) / .45)" strokeWidth="1.5" transform="rotate(8 185 70)">
        <path d="M162 52h40M162 62h34M162 72h38M162 82h26" />
        <path d="M162 96l5 5 9-10" stroke="hsl(var(--ledger))" strokeWidth="2" />
      </g>
      <g fill="hsl(var(--card))" stroke="hsl(var(--primary))" strokeWidth="1.5" transform="rotate(8 185 70)">
        <circle cx="152" cy="40" r="4" /><circle cx="152" cy="70" r="4" /><circle cx="152" cy="100" r="4" />
      </g>
      {/* open notebook */}
      <path d="M86 150l46-10 46 10V104l-46-10-46 10z" fill="hsl(var(--card))" stroke="hsl(var(--primary))" strokeWidth="1.5" />
      <path d="M132 94v46" stroke="hsl(var(--primary))" strokeWidth="1.5" />
      <g stroke="hsl(var(--primary) / .35)" strokeWidth="1.3">
        <path d="M94 112l30-6M94 121l30-6M94 130l22-4" />
      </g>
      {/* small bar chart on the right page */}
      <path d="M142 132v-10M152 134v-18M162 136v-24" stroke="hsl(var(--accent))" strokeWidth="5" strokeLinecap="butt" />
      <path d="M140 138l28 4" stroke="hsl(var(--primary) / .5)" strokeWidth="1.2" />
      {/* pencil */}
      <path d="M196 150l40-22 4 6-40 22z" fill="hsl(var(--turmeric))" stroke="hsl(var(--primary))" strokeWidth="1.3" />
      <path d="M196 150l-6 4 10-2" fill="hsl(var(--primary))" stroke="hsl(var(--primary))" strokeWidth="1.3" />
      {/* sparkle for AI feedback */}
      <path d="M232 26v14M225 33h14" stroke="hsl(var(--accent))" strokeWidth="2" />
      <path d="M118 30v8M114 34h8" stroke="hsl(var(--ledger))" strokeWidth="1.6" />
    </svg>
  );
}

/* ---------- Project progress: brief → submit → AI feedback → guide review ---------- */

const stageLabels = ['Read brief', 'Submit work', 'AI feedback', 'Guide review'];

export function ProjectStages({ title, stages }: { title: string | null; stages: ProjectStage[] }) {
  return (
    <section aria-label={title ? `Progress of ${title}` : 'Project progress'} className="mb-6" data-testid="project-stages">
      {title && <p className="mb-2 truncate text-xs text-muted-foreground">Your current project: <span className="font-semibold text-primary">{title}</span></p>}
      <ol className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] md:items-center md:gap-2">
        {stages.map((stage, i) => (
          <li key={stageLabels[i]} className="contents">
            <div
              className={`flex min-h-16 min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 ${stage.state === 'done' ? 'border-[hsl(var(--ledger))]/25 bg-[hsl(var(--ledger))]/[0.07]' : stage.state === 'active' ? 'border-accent/45 bg-accent/[0.07] shadow-sm' : 'border-border bg-card'}`}
              aria-current={stage.state === 'active' ? 'step' : undefined}
              data-testid={`project-stage-${i}`}
            >
              <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${stage.state === 'done' ? 'bg-[hsl(var(--ledger))] text-white' : stage.state === 'active' ? 'bg-accent/15' : 'border-2 border-border'}`}>
                {stage.state === 'done' ? <Check className="h-4 w-4" strokeWidth={3} /> : stage.state === 'active' ? <span className="h-2.5 w-2.5 rounded-full bg-accent" /> : null}
              </span>
              <span className="min-w-0">
                <span className={`block truncate text-sm font-semibold ${stage.state === 'active' ? 'text-accent' : 'text-primary'}`}>{stageLabels[i]}</span>
                <span className="block truncate text-xs text-muted-foreground"><span className="sr-only">{stage.state === 'done' ? 'Done: ' : stage.state === 'active' ? 'Current: ' : 'Not started: '}</span>{stage.note}</span>
              </span>
            </div>
            {i < stages.length - 1 && <ArrowRight aria-hidden className="hidden h-4 w-4 text-muted-foreground md:block" />}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- File drop area: small file-type badges ---------- */

export function FileTypeBadges() {
  return (
    <span aria-hidden className="flex items-end gap-1.5">
      {[['PDF', 'text-accent'], ['ZIP', 'text-primary'], ['DOC', 'text-[hsl(var(--ledger))]'], ['IMG', 'text-[hsl(var(--turmeric))]']].map(([type, tone]) => (
        <span key={type} className="relative flex h-9 w-7 flex-col items-center justify-end rounded-[5px] border border-border bg-card pb-1 shadow-sm [clip-path:polygon(0_0,70%_0,100%_25%,100%_100%,0_100%)]">
          <FileCheck2 className={`absolute top-1 h-3 w-3 ${tone}`} strokeWidth={2} />
          <span className={`text-[8px] font-bold leading-none ${tone}`}>{type}</span>
        </span>
      ))}
    </span>
  );
}

/* ---------- Rubric: the real mark split, drawn as a donut ---------- */

/** Checked with the data-viz palette validator against the card surface (light mode). */
const rubricColours = ['#3b4bb0', '#e5532e', '#00908a', '#c98a0c', '#8d5bb8', '#c44569'];

export function RubricDonut({ criteria }: { criteria: RubricCriterion[] }) {
  const total = criteria.reduce((sum, c) => sum + c.marks, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const gap = criteria.length > 1 ? 2.5 : 0;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3" data-testid="rubric-chart">
      <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0 -rotate-90" role="img" aria-label={`Rubric marks: ${criteria.map((c) => `${c.criterion} ${c.marks}`).join(', ')}. Total ${total}.`}>
        <circle cx="56" cy="56" r={radius} fill="none" stroke="hsl(var(--secondary))" strokeWidth="16" />
        {criteria.map((c, i) => {
          const length = (c.marks / total) * circumference;
          const arc = (
            <circle key={c.criterion + i} cx="56" cy="56" r={radius} fill="none" stroke={rubricColours[i % rubricColours.length]} strokeWidth="16"
              strokeDasharray={`${Math.max(0, length - gap)} ${circumference}`} strokeDashoffset={-offset}>
              <title>{`${c.criterion}: ${c.marks} of ${total} marks`}</title>
            </circle>
          );
          offset += length;
          return arc;
        })}
        <text x="56" y="56" transform="rotate(90 56 56)" textAnchor="middle" dominantBaseline="central" className="fill-primary text-[18px] font-semibold">{total}</text>
      </svg>
      <ul className="min-w-0 flex-1 basis-40 space-y-1.5">
        {criteria.map((c, i) => (
          <li key={c.criterion + i} className="flex min-w-0 items-start gap-2 text-sm">
            <span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-[3px]" style={{ background: rubricColours[i % rubricColours.length] }} />
            <span className="min-w-0 flex-1 break-words leading-5 text-foreground/85">{c.criterion}</span>
            <span className="shrink-0 font-semibold tabular-nums text-primary">{c.marks}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Pathway: logged hours along the pathway's target ---------- */

export function HoursTrack({ logged, target }: { logged: number; target: number }) {
  const pct = target > 0 ? Math.max(0, Math.min(100, (logged / target) * 100)) : 0;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(target * f));
  return (
    <div className="pt-6" data-testid="hours-track">
      <div className="relative h-2 rounded-full bg-secondary" role="img" aria-label={`${logged} of ${target} hours logged`}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        {ticks.slice(1, -1).map((t) => (
          <span key={t} aria-hidden className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-border" style={{ left: `${(t / target) * 100}%` }} />
        ))}
        <span aria-hidden className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-card bg-primary shadow" style={{ left: `${pct}%` }} />
        <span aria-hidden className="absolute -top-6 -translate-x-1/2 whitespace-nowrap text-xs font-semibold tabular-nums text-primary" style={{ left: `clamp(1rem, ${pct}%, calc(100% - 1rem))` }}>{logged}h</span>
      </div>
      <div aria-hidden className="mt-1.5 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        {ticks.map((t, i) => <span key={i}>{t}h</span>)}
      </div>
    </div>
  );
}

/* ---------- Pathway: how much of the submit checklist is done ---------- */

export function ReadinessRing({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0 -rotate-90" role="img" aria-label={`${done} of ${total} checks done`} data-testid="readiness-ring">
      <circle cx="32" cy="32" r={radius} fill="none" stroke="hsl(var(--border))" strokeWidth="6" />
      {pct > 0 && <circle cx="32" cy="32" r={radius} fill="none" stroke={pct === 100 ? 'hsl(var(--ledger))' : 'hsl(var(--accent))'} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * circumference} ${circumference}`} />}
      <text x="32" y="32" transform="rotate(90 32 32)" textAnchor="middle" dominantBaseline="central" className="fill-primary text-[14px] font-semibold">{pct}%</text>
    </svg>
  );
}
