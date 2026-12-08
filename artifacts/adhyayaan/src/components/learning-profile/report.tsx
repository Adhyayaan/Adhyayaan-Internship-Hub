import { useState } from 'react';
import { Brain, Check, Compass, Puzzle, Sparkles } from 'lucide-react';
import { saveLearningProfileFeedback, type LearningProfileReport, type LearningProfileScale } from '@workspace/api-client-react';
import { tr, type Lang } from '@/lib/learning-profile-i18n';

type Band = LearningProfileScale['band'];
// Bands describe tendencies, not good or bad results, so the chips stay neutral.
const BAND_CHIP: Record<Band, string> = {
  lower: 'bg-secondary text-primary',
  typical: 'border border-border bg-background text-muted-foreground',
  higher: 'bg-primary/10 text-primary',
};
const bandKey = (b: Band) => (b === 'lower' ? 'lower' : b === 'higher' ? 'higher' : 'typical') as 'lower' | 'typical' | 'higher';

export function Card({ title, icon, aside, children, id, className = '' }: { title: string; icon?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; id?: string; className?: string }) {
  return (
    <section aria-labelledby={id} className={`rounded-xl border border-border bg-white p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-center gap-2">
        {icon && <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/10 text-accent">{icon}</span>}
        <h2 id={id} className="text-base font-bold text-primary">{title}</h2>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** One scale: a 0–100 track with the middle band shaded, the student's mark, and the plain-language reading. */
export function ScaleRow({ lang, scale, showText = true }: { lang: Lang; scale: LearningProfileScale; showText?: boolean }) {
  return (
    <li className="py-2.5" data-testid={`scale-${scale.id}`}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 grow text-sm font-semibold text-primary">{scale.title}</span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${BAND_CHIP[scale.band]}`}>{tr(lang, bandKey(scale.band))}</span>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-secondary" role="img" aria-label={`${scale.title}: ${tr(lang, bandKey(scale.band))}`}>
        <span aria-hidden className="absolute inset-y-0 left-[37.5%] w-1/4 bg-border/70" />
        <span aria-hidden className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary shadow" style={{ left: `${Math.min(97, Math.max(3, scale.score))}%` }} />
      </div>
      {showText && <p className="mt-1.5 text-[13px] leading-snug text-foreground/75">{scale.text}</p>}
    </li>
  );
}

export function ScaleGroup({ lang, title, scales, icon, id }: { lang: Lang; title: string; scales: LearningProfileScale[]; icon: React.ReactNode; id: string }) {
  return (
    <Card id={id} title={title} icon={icon}>
      <ul className="-my-2.5 divide-y divide-border/60">{scales.map((s) => <ScaleRow key={s.id} lang={lang} scale={s} />)}</ul>
      <p className="mt-3 text-[11px] text-muted-foreground">{tr(lang, 'scaleNote')}</p>
    </Card>
  );
}

/** RIASEC interests as one-colour horizontal bars; the top three are solid, the rest muted. */
export function InterestChart({ lang, interests }: { lang: Lang; interests: NonNullable<LearningProfileReport['interests']> }) {
  const [hover, setHover] = useState<string | null>(null);
  const topThree = new Set(interests.types.slice(0, 3).map((t) => t.type));
  return (
    <Card id="profile-interests" title={tr(lang, 'interests')} icon={<Compass className="h-4 w-4" />}
      aside={interests.differentiated ? <span className="rounded-md bg-primary px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-primary-foreground">{interests.code}</span> : undefined}>
      {!interests.differentiated && <p className="mb-3 text-[13px] text-foreground/75">{tr(lang, 'interestsBroad')}</p>}
      <ul className="space-y-2.5">
        {interests.types.map((t) => {
          const top = interests.differentiated && topThree.has(t.type);
          return (
            <li key={t.type} onMouseEnter={() => setHover(t.type)} onMouseLeave={() => setHover(null)} data-testid={`interest-${t.type}`}>
              <div className="flex items-baseline gap-2 text-sm">
                <span className={`font-semibold ${top ? 'text-primary' : 'text-foreground/70'}`}>{t.title}</span>
                <span className="ml-auto tabular-nums text-xs text-muted-foreground">{t.score}</span>
              </div>
              <div className="mt-1 h-2.5 rounded-full bg-secondary">
                <div className={`h-full rounded-full ${top ? 'bg-accent' : 'bg-primary/25'}`} style={{ width: `${Math.max(3, t.score)}%` }} />
              </div>
              {(top || hover === t.type) && <p className="mt-1 text-[12.5px] leading-snug text-foreground/70">{t.text}</p>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function ReasoningCard({ lang, reasoning }: { lang: Lang; reasoning: NonNullable<LearningProfileReport['reasoning']> }) {
  return (
    <Card id="profile-reasoning" title={tr(lang, 'reasoning')} icon={<Puzzle className="h-4 w-4" />}
      aside={<span className="text-sm font-bold tabular-nums text-primary">{tr(lang, 'solved', { c: reasoning.correct, t: reasoning.total })}</span>}>
      <p className="text-[13px] leading-snug text-foreground/75">{reasoning.text}</p>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {reasoning.skills.map((s) => (
          <li key={s.skill} className="rounded-lg bg-background px-3 py-2">
            <p className="text-xs font-semibold text-primary">{s.title}</p>
            <div className="mt-1.5 flex gap-1" aria-label={`${s.correct}/${s.total}`} role="img">
              {Array.from({ length: s.total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < s.correct ? 'bg-[hsl(var(--ledger))]' : 'bg-border'}`} />)}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AdaptList({ lang, adapt }: { lang: Lang; adapt: LearningProfileReport['adapt'] }) {
  if (!adapt.length) return null;
  return (
    <Card id="profile-adapt" title={tr(lang, 'howWeAdapt')} icon={<Sparkles className="h-4 w-4" />} className="bg-[hsl(var(--ledger-soft)/0.45)]">
      <ul className="space-y-2">
        {adapt.map((a) => (
          <li key={a.key} className="flex gap-2.5 text-sm">
            <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--ledger))] text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>
            <span>{a.text}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** "Does this sound like you?" for one insight. Saves straight away and shows the choice. */
export function FitQuestion({ lang, scale, options, onSaved }: { lang: Lang; scale: LearningProfileScale; options: string[]; onSaved?: (r: LearningProfileReport) => void }) {
  const [fit, setFit] = useState<number | null>(scale.fit);
  const [busy, setBusy] = useState(false);
  const choose = async (v: number) => {
    setFit(v); setBusy(true);
    try { onSaved?.(await saveLearningProfileFeedback({ insight: scale.id, fit: v })); } catch { setFit(scale.fit); } finally { setBusy(false); }
  };
  return (
    <li className="rounded-xl border border-border bg-white p-4" data-testid={`fit-${scale.id}`}>
      <div className="flex items-center gap-2">
        <Brain aria-hidden className="h-4 w-4 shrink-0 text-accent" />
        <h3 className="grow text-sm font-bold text-primary">{scale.title}</h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${BAND_CHIP[scale.band]}`}>{tr(lang, bandKey(scale.band))}</span>
      </div>
      <p className="mt-2 text-sm leading-snug text-foreground/85">{scale.text}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={tr(lang, 'soundsLikeYou')}>
        <span className="w-full text-xs font-medium text-muted-foreground">{tr(lang, 'soundsLikeYou')}</span>
        {options.map((o, i) => (
          <button key={i} type="button" role="radio" aria-checked={fit === i} disabled={busy} onClick={() => void choose(i)}
            className={`min-h-9 rounded-full border px-2.5 text-xs font-semibold transition ${fit === i ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-primary hover:border-primary/40'}`}
            data-testid={`fit-${scale.id}-${i}`}>{o}</button>
        ))}
      </div>
    </li>
  );
}
