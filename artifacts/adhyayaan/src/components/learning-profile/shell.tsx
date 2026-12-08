import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { Check, Languages } from 'lucide-react';
import { logoSrc } from '@/components/assessment/parts';
import { LANG_NAMES, LANG_TAGS, tr, type Lang } from '@/lib/learning-profile-i18n';

export type StepId = 'welcome' | 'about' | 'part1' | 'firstLook' | 'part2';
const STEPS: { id: StepId; key: 'stepWelcome' | 'stepAbout' | 'stepPartOne' | 'stepFirstLook' | 'stepPartTwo' }[] = [
  { id: 'welcome', key: 'stepWelcome' },
  { id: 'about', key: 'stepAbout' },
  { id: 'part1', key: 'stepPartOne' },
  { id: 'firstLook', key: 'stepFirstLook' },
  { id: 'part2', key: 'stepPartTwo' },
];

/** Full-screen focus layout: logo, step bar, and whatever controls the page needs on the right. */
export function FocusShell({ lang, step, right, children, wide = false }: { lang: Lang; step?: StepId; right?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div lang={LANG_TAGS[lang]} className="flex min-h-[100dvh] flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center" data-testid="link-logo">
            <img src={logoSrc} alt="Adhyayaan home" className="h-9 w-auto object-contain sm:h-10" />
          </Link>
          {step && <StepBar lang={lang} step={step} />}
          <div className="ml-auto flex shrink-0 items-center gap-2">{right}</div>
        </div>
      </header>
      <main className={`mx-auto flex w-full grow flex-col px-4 py-5 sm:px-6 sm:py-8 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>{children}</main>
    </div>
  );
}

function StepBar({ lang, step }: { lang: Lang; step: StepId }) {
  const at = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="hidden min-w-0 items-center gap-1 md:flex" aria-label={tr(lang, 'title')}>
      {STEPS.map((s, i) => {
        const done = i < at, current = i === at;
        return (
          <li key={s.id} className="flex items-center gap-1" aria-current={current ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className={`h-px w-4 lg:w-6 ${done || current ? 'bg-accent' : 'bg-border'}`} />}
            <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${current ? 'bg-primary text-primary-foreground' : done ? 'text-primary' : 'text-muted-foreground'}`}>
              <span aria-hidden className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${current ? 'bg-primary-foreground/20' : done ? 'bg-[hsl(var(--ledger))] text-white' : 'border border-border'}`}>
                {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : i + 1}
              </span>
              {tr(lang, s.key)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Compact step label for phones, where the full bar does not fit. */
export function MobileStep({ lang, step }: { lang: Lang; step: StepId }) {
  const at = STEPS.findIndex((s) => s.id === step);
  return (
    <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:hidden">
      {at + 1}/{STEPS.length} · {tr(lang, STEPS[at]!.key)}
    </p>
  );
}

export function LanguagePicker({ lang, onChange, disabled }: { lang: Lang; onChange: (l: Lang) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <Languages aria-hidden className="h-4 w-4 text-muted-foreground" />
      <span className="sr-only">{tr(lang, 'language')}</span>
      <select
        value={lang}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as Lang)}
        className="h-9 rounded-md border border-input bg-white px-2 text-sm font-medium text-primary"
        data-testid="select-profile-language"
      >
        {(Object.keys(LANG_NAMES) as Lang[]).map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
