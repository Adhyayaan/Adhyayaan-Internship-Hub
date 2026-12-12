import { useEffect, useId, useState, type ReactNode } from 'react';
import { Check, CheckCircle2, ClipboardCheck, Clapperboard, Copy, Film, ListChecks, X, XCircle } from 'lucide-react';
import type { StudyBookBlock } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useStudyText } from '@/lib/study-i18n';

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
                  <span>{option}</span>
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

/**
 * A planned lesson video. Until the team uploads it, learners see the storyboard and full script, so the
 * lesson still teaches; the slot id is what the upload page matches on.
 */
export function VideoBlock({ block, heading, label, compactScript = false }: { block: StudyBookBlock; heading: ReactNode; label: string; compactScript?: boolean }) {
  const t = useStudyText();
  const ready = !!block.videoUrl;
  const showScriptCard = !ready && compactScript;
  return <section data-content-type="video" className={`study-content-block study-video not-prose overflow-hidden rounded-xl border bg-card${showScriptCard ? ' fieldbook-script' : ''}`} data-video-slot={block.slotId}>
    {ready ? <video className="aspect-video w-full bg-primary" controls preload="metadata" src={block.videoUrl}>{block.captionsUrl && <track kind="captions" src={block.captionsUrl} srcLang="en" label={t.captions} default />}</video> : (
      !showScriptCard && <div className="study-video-screen relative grid aspect-video w-full place-items-center overflow-hidden">
        <div className="relative z-10 max-w-md px-6 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white/15 ring-1 ring-white/30"><Film className="h-6 w-6" aria-hidden /></span>
          <p className="mt-3 text-xs font-bold uppercase tracking-[.18em] opacity-80">{t.videoSoon(Math.round(block.durationMinutes ?? 0))}</p>
          <p className="mt-1 font-display text-lg font-bold leading-snug">{block.heading}</p>
          <p className="mt-2 text-sm opacity-80">{t.untilRecorded}</p>
        </div>
      </div>
    )}
    <div className="p-4 sm:p-5">
      {showScriptCard ? <header className="fieldbook-script-heading">
        <span className="fieldbook-script-icon"><Clapperboard aria-hidden size={21} /></span>
        <div>
          <p className="study-block-kicker text-xs font-bold uppercase tracking-wider">{t.videoScript}{block.durationMinutes ? ` · ${t.minutes(Math.round(block.durationMinutes))}` : ''}</p>
          {heading}
        </div>
      </header> : <>
        <p className="study-block-kicker flex flex-wrap items-center gap-x-2 text-xs font-bold uppercase tracking-wider"><Clapperboard className="h-4 w-4" aria-hidden />{label}{block.slotId && <span className="font-mono normal-case tracking-normal text-muted-foreground">#{block.slotId}</span>}</p>
        {ready && heading}
      </>}
      {block.onScreenText && block.onScreenText.length > 0 && <div className="mt-3"><p className="text-xs font-semibold text-muted-foreground">{t.onScreen}</p><ul className="mt-1.5 flex flex-wrap gap-1.5">{block.onScreenText.map((text, i) => <li key={i} className="rounded-md bg-secondary px-2 py-1 text-xs font-semibold text-primary">{text}</li>)}</ul></div>}
      {block.storyboard && block.storyboard.length > 0 && <details className="mt-3 group"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">{t.storyboard(block.storyboard.length)}</summary><ol className="mt-1 grid gap-2 sm:grid-cols-2">{block.storyboard.map((shot, i) => <li key={i} className="study-storyboard-shot rounded-lg border bg-background p-3 text-sm leading-relaxed"><span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{t.shot(i + 1)}</span>{shot.replace(/^shot\s*\d+\s*[:.-]\s*/i, '')}</li>)}</ol></details>}
      {block.transcript && <details className="mt-1"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">{ready ? t.readTranscript : t.readScript}</summary><div className="mt-1 space-y-2 text-sm leading-relaxed">{block.transcript.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div></details>}
    </div>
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
