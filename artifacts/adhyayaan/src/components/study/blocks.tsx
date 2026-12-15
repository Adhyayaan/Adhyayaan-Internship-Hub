import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, CheckCircle2, ClipboardCheck, Copy, ListChecks, X, XCircle } from 'lucide-react';
import type { StudyBookBlock } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useStudyText } from '@/lib/study-i18n';
import { LessonPlayer } from './lesson-player';

/** Labels a design can change, so a lab manual says "Procedure" where a notebook says "In [ ]". */
export type BlockLabels = { quiz: string; glossary: string; checklist: string; video: string; code: string };
export const defaultBlockLabels: BlockLabels = { quiz: 'Check your understanding', glossary: 'Key terms', checklist: 'Checklist', video: 'Lesson video', code: 'Example' };

/** Five questions with instant feedback. Answers stay on this device only; nothing is graded. */
export function QuizBlock({ block, heading, label }: { block: StudyBookBlock; heading: ReactNode; label: string }) {
  const t = useStudyText();
  const questions = block.questions ?? [];
  const [chosen, setChosen] = useState<(number | null)[]>(() => questions.map(() => null));
  useEffect(() => setChosen((block.questions ?? []).map(() => null)), [block.questions]);
  const answered = chosen.filter((value) => value !== null).length;
  const correct = chosen.filter((value, i) => value !== null && value === questions[i]?.answer).length;
  return <section data-content-type="quiz" className="study-content-block study-quiz not-prose rounded-xl border bg-card p-5">
    <p className="study-block-kicker flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"><ListChecks className="h-4 w-4" aria-hidden />{label}</p>
    {heading}
    <ol className="mt-4 space-y-5">
      {questions.map((question, qi) => {
        const pick = chosen[qi];
        const done = pick !== null && pick !== undefined;
        return <li key={qi} className="study-quiz-question">
          <fieldset>
            <legend className="font-semibold leading-snug text-primary"><span className="study-quiz-number mr-2">{qi + 1}.</span>{question.prompt}</legend>
            <div className="mt-2.5 grid gap-2">
              {question.options.map((option, oi) => {
                const isAnswer = oi === question.answer;
                const state = !done ? 'idle' : isAnswer ? 'right' : oi === pick ? 'wrong' : 'idle';
                return <button key={oi} type="button" disabled={done} onClick={() => setChosen((all) => all.map((value, i) => i === qi ? oi : value))}
                  className="study-quiz-option flex min-h-11 items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-sm leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
                  data-state={state} aria-pressed={pick === oi}>
                  <span className="study-quiz-box mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border" aria-hidden>
                    {state === 'right' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : state === 'wrong' ? <X className="h-3.5 w-3.5" strokeWidth={3} /> : String.fromCharCode(65 + oi)}
                  </span>
                  <span className="[overflow-wrap:anywhere]">{option}</span>
                </button>;
              })}
            </div>
            {done && <p className="mt-2.5 flex gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-sm leading-relaxed" role="status">
              {pick === question.answer ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" aria-hidden /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />}
              <span><strong>{pick === question.answer ? t.correct : t.notQuite(String.fromCharCode(65 + question.answer))}</strong> {question.explanation}</span>
            </p>}
          </fieldset>
        </li>;
      })}
    </ol>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
      <p aria-live="polite">{answered === questions.length ? <strong>{t.correctOf(correct, questions.length)}</strong> : t.answeredOf(answered, questions.length)}{answered === questions.length && correct < questions.length && t.reread}</p>
      {answered > 0 && <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setChosen(questions.map(() => null))}>{t.tryAgain}</Button>}
    </div>
  </section>;
}

export function GlossaryBlock({ block, label }: { block: StudyBookBlock; label: string }) {
  return <section data-content-type="glossary" className="study-content-block study-glossary not-prose rounded-xl border bg-card p-5">
    <p className="study-block-kicker text-xs font-bold uppercase tracking-wider">{label}</p>
    {block.heading && block.heading !== label && <h2 className="font-display text-xl font-bold text-primary">{block.heading}</h2>}
    <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {(block.terms ?? []).map((term) => <div key={term.term} className="study-glossary-item min-w-0 border-l-2 pl-3">
        <dt className="font-semibold text-primary">{term.term}</dt>
        <dd className="mt-0.5 text-sm leading-relaxed text-foreground/85">{term.definition}</dd>
      </div>)}
    </dl>
  </section>;
}

/** Tick-off list. Ticks are remembered on this device for this lesson. */
export function ChecklistBlock({ block, heading, label, storageKey }: { block: StudyBookBlock; heading: ReactNode; label: string; storageKey: string }) {
  const items = block.items ?? [];
  const [ticked, setTicked] = useState<boolean[]>(() => {
    try { const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); return items.map((_, i) => !!saved[i]); } catch { return items.map(() => false); }
  });
  const toggle = (index: number) => setTicked((all) => {
    const next = all.map((value, i) => i === index ? !value : value);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* keep ticks for this visit */ }
    return next;
  });
  const id = useId();
  const count = ticked.filter(Boolean).length;
  return <section data-content-type="checklist" className="study-content-block study-checklist not-prose rounded-xl border bg-card p-5">
    <p className="study-block-kicker flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"><ClipboardCheck className="h-4 w-4" aria-hidden />{label} · {count}/{items.length}</p>
    {heading}
    <ul className="mt-3 space-y-1.5">
      {items.map((item, i) => <li key={i}>
        <label htmlFor={`${id}-${i}`} className="study-checklist-item flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-2 py-2 text-[15px] leading-snug hover:bg-secondary/50" data-checked={ticked[i] ? 'true' : 'false'}>
          <input id={`${id}-${i}`} type="checkbox" checked={!!ticked[i]} onChange={() => toggle(i)} className="study-checkbox mt-0.5 h-5 w-5 shrink-0 rounded border accent-[var(--book-accent)]" />
          <span>{item}</span>
        </label>
      </li>)}
    </ul>
  </section>;
}

export function VideoBlock({ block, label }: { block: StudyBookBlock; label: string }) {
  const container = useRef<HTMLElement>(null);
  const [nearby, setNearby] = useState(false);
  useEffect(() => {
    if (!container.current || !block.videoUrl) return;
    if (!('IntersectionObserver' in window)) { setNearby(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setNearby(true);
      observer.disconnect();
    }, { rootMargin: '600px' });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [block.videoUrl]);
  if (!block.videoUrl) return null;
  return <section ref={container} data-content-type="video" className="study-content-block study-video not-prose overflow-hidden rounded-2xl bg-primary shadow-sm">
    {nearby ? <LessonPlayer key={block.videoUrl} src={block.videoUrl} captionsUrl={block.captionsUrl} title={block.heading || label} />
      : <div className="aspect-video" aria-label={block.heading || label} />}
  </section>;
}

export function CodeBlock({ block, label }: { block: StudyBookBlock; label: string }) {
  const t = useStudyText();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(block.code ?? ''); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked: the code is still selectable */ }
  };
  return <section data-content-type="code" className="study-content-block study-code not-prose overflow-hidden rounded-xl border">
    <div className="study-code-bar flex items-center justify-between gap-3 px-4 py-2">
      <p className="min-w-0 truncate text-xs font-semibold"><span className="study-code-label">{label}</span>{block.heading && <span className="ml-2 opacity-80">{block.heading}</span>}</p>
      <div className="flex items-center gap-2"><span className="font-mono text-[11px] uppercase opacity-70">{block.language}</span>
        <button type="button" onClick={copy} className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t.copyCode}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? t.copied : t.copy}</button>
      </div>
    </div>
    <pre className="study-code-body overflow-x-auto px-4 py-3 text-[13.5px] leading-relaxed"><code>{block.code}</code></pre>
    {block.output && <div className="study-code-output border-t px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wider opacity-70">{t.output}</p><pre className="mt-1 overflow-x-auto text-[13px] leading-relaxed"><code>{block.output}</code></pre></div>}
    {block.explanation && <p className="study-code-explain border-t px-4 py-3 text-sm leading-relaxed">{block.explanation}</p>}
  </section>;
}
