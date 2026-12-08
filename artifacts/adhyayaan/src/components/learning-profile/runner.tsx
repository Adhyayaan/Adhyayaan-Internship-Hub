import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { ArrowLeft, ArrowRight, Check, CloudOff, Coffee, Loader2, Timer } from 'lucide-react';
import {
  saveLearningProfileResponses, submitLearningProfileAttempt,
  type LearningProfileAttempt, type LearningProfilePart, type LearningProfileReport, type LearningProfileResponse,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { tr, type Lang } from '@/lib/learning-profile-i18n';

type Answer = { value: number | null; ms: number };
type Screen =
  | { kind: 'intro'; part: number }
  | { kind: 'items'; part: number; cursor: number }
  | { kind: 'break'; part: number; timedOut: boolean }
  | { kind: 'submit' };
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

function useWide() {
  const query = '(min-width: 640px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

const isChoice = (p: LearningProfilePart) => p.responseScale === 'choice';
const isTimed = (p: LearningProfilePart) => !!p.timeLimitSec;

/** Where to resume: the first part with an unanswered item; skip its intro if it was already begun. */
function resumeScreen(parts: LearningProfilePart[], answers: Map<string, Answer>): Screen {
  for (const [i, part] of parts.entries()) {
    const first = part.items.findIndex((it) => !answers.has(it.id));
    if (first === -1) continue;
    return first === 0 ? { kind: 'intro', part: i } : { kind: 'items', part: i, cursor: first };
  }
  return { kind: 'submit' };
}

export function ProfileRunner({ attempt, lang, pendingRef, onSubmitted, onPartChange }: {
  attempt: LearningProfileAttempt;
  lang: Lang;
  pendingRef: MutableRefObject<boolean>;
  onSubmitted: (report: LearningProfileReport) => void;
  onPartChange?: (partIndex: number) => void;
}) {
  const parts = attempt.parts;
  const wide = useWide();
  const [answers, setAnswers] = useState(() => new Map<string, Answer>(attempt.responses.map((r) => [r.itemId, { value: r.value, ms: r.ms }])));
  const [screen, setScreen] = useState<Screen>(() => resumeScreen(parts, new Map(attempt.responses.map((r) => [r.itemId, { value: r.value, ms: r.ms }]))));
  const total = parts.reduce((n, p) => n + p.items.length, 0);

  /* ---------- Saving: answers queue up and are sent in small batches; failures retry. ---------- */
  const queue = useRef(new Map<string, LearningProfileResponse>());
  const inflight = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const [save, setSave] = useState<SaveState>('idle');
  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (inflight.current) return false;
    if (!queue.current.size) { pendingRef.current = false; return true; }
    const batch = [...queue.current.values()].slice(0, 60);
    inflight.current = true;
    setSave('saving');
    try {
      await saveLearningProfileResponses(attempt.id, { responses: batch });
      for (const r of batch) if (queue.current.get(r.itemId) === r) queue.current.delete(r.itemId);
      inflight.current = false;
      if (queue.current.size) return flush();
      pendingRef.current = false;
      setSave('saved');
      return true;
    } catch {
      inflight.current = false;
      setSave('error');
      timer.current = window.setTimeout(() => { void flush(); }, 4000);
      return false;
    }
  }, [attempt.id, pendingRef]);
  const enqueue = useCallback((rs: LearningProfileResponse[]) => {
    for (const r of rs) queue.current.set(r.itemId, r);
    pendingRef.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, 700);
  }, [flush, pendingRef]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pendingRef.current) { void flush(); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); window.clearTimeout(timer.current); };
  }, [flush, pendingRef]);

  /* ---------- Timing: milliseconds since the item (or the previous answer on the page) appeared. ---------- */
  const mark = useRef(performance.now());
  const resetMark = () => { mark.current = performance.now(); };
  const answer = (itemId: string, value: number | null) => {
    const now = performance.now();
    const spent = Math.min(3_600_000, Math.round(now - mark.current));
    mark.current = now;
    const ms = Math.min(3_600_000, (answers.get(itemId)?.ms ?? 0) + spent);
    setAnswers((prev) => new Map(prev).set(itemId, { value, ms }));
    enqueue([{ itemId, value, ms }]);
  };

  const partIndex = screen.kind === 'submit' ? parts.length - 1 : screen.part;
  useEffect(() => { onPartChange?.(partIndex); }, [partIndex, onPartChange]);

  /* ---------- Timed section ---------- */
  const deadline = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timedPart = screen.kind === 'items' && isTimed(parts[screen.part]!) ? parts[screen.part]! : null;
  useEffect(() => {
    if (!timedPart) { deadline.current = null; return; }
    if (deadline.current === null) {
      const used = timedPart.items.reduce((n, it) => n + (answers.get(it.id)?.ms ?? 0), 0);
      deadline.current = Date.now() + Math.max(15_000, timedPart.timeLimitSec! * 1000 - used);
    }
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
    // The deadline is set once when the section starts or resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timedPart]);
  const remaining = timedPart && deadline.current ? Math.max(0, Math.ceil((deadline.current - now) / 1000)) : null;

  const finishPart = useCallback((p: number, timedOut = false) => {
    const part = parts[p]!;
    if (isTimed(part)) {
      // Puzzles left unanswered are recorded as blank, which the scoring allows.
      const blanks = part.items.filter((it) => !answers.has(it.id)).map((it) => ({ itemId: it.id, value: null, ms: 0 }));
      if (blanks.length) {
        setAnswers((prev) => { const next = new Map(prev); for (const b of blanks) next.set(b.itemId, { value: null, ms: 0 }); return next; });
        enqueue(blanks);
      }
      deadline.current = null;
    }
    void flush();
    setScreen(p + 1 < parts.length ? { kind: 'break', part: p, timedOut } : { kind: 'submit' });
  }, [answers, enqueue, flush, parts]);

  useEffect(() => {
    if (remaining === 0 && screen.kind === 'items') finishPart(screen.part, true);
  }, [remaining, screen, finishPart]);

  /* ---------- Submit ---------- */
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitting = useRef(false);
  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    setSubmitError(null);
    try {
      let saved = await flush();
      for (let i = 0; !saved && i < 5; i++) { await new Promise((r) => setTimeout(r, 800)); saved = await flush(); }
      if (!saved) throw new Error('save');
      const report = await submitLearningProfileAttempt(attempt.id);
      pendingRef.current = false;
      onSubmitted(report);
    } catch (e) {
      const code = (e as { data?: { code?: string } } | null)?.data?.code;
      if (code === 'INCOMPLETE') {
        const back = resumeScreen(parts, answers);
        if (back.kind !== 'submit') { setScreen(back); setSubmitError(tr(lang, 'missing')); submitting.current = false; return; }
      }
      setSubmitError(tr(lang, 'submitError'));
    }
    submitting.current = false;
  }, [answers, attempt.id, flush, lang, onSubmitted, parts, pendingRef]);
  useEffect(() => { if (screen.kind === 'submit') void submit(); }, [screen.kind, submit]);

  const answered = useMemo(() => parts.reduce((n, p) => n + p.items.filter((it) => answers.has(it.id)).length, 0), [answers, parts]);

  return (
    <div className="flex grow flex-col">
      <div className="mb-4 flex items-center gap-3">
        <div className="h-1.5 grow overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered} aria-label={tr(lang, 'title')}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(answered / total) * 100}%` }} />
        </div>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{answered}/{total}</span>
        <SaveBadge lang={lang} state={save} />
      </div>
      {submitError && screen.kind !== 'submit' && <p role="alert" className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{submitError}</p>}

      {screen.kind === 'intro' && (
        <PartIntro lang={lang} part={parts[screen.part]!} index={screen.part} count={parts.length}
          onStart={() => { resetMark(); setScreen({ kind: 'items', part: screen.part, cursor: 0 }); }} />
      )}
      {screen.kind === 'items' && (
        <ItemsPage
          key={`${screen.part}`}
          lang={lang} part={parts[screen.part]!} index={screen.part} count={parts.length} cursor={screen.cursor} wide={wide}
          answers={answers} remaining={remaining}
          onAnswer={answer}
          onMove={(cursor) => { resetMark(); void flush(); setScreen({ kind: 'items', part: screen.part, cursor }); window.scrollTo({ top: 0 }); }}
          onFinish={() => finishPart(screen.part)}
        />
      )}
      {screen.kind === 'break' && (
        <BreakScreen lang={lang} timedOut={screen.timedOut} next={parts[screen.part + 1]!}
          onContinue={() => setScreen({ kind: 'intro', part: screen.part + 1 })} />
      )}
      {screen.kind === 'submit' && (
        <div className="flex grow flex-col items-center justify-center gap-4 py-16 text-center" aria-live="polite">
          {submitError ? (
            <>
              <CloudOff aria-hidden className="h-8 w-8 text-destructive" />
              <p className="max-w-sm text-sm text-muted-foreground">{submitError}</p>
              <Button onClick={() => void submit()} data-testid="button-profile-retry-submit">{tr(lang, 'retry')}</Button>
            </>
          ) : (
            <>
              <Loader2 aria-hidden className="h-8 w-8 animate-spin text-accent" />
              <p className="font-semibold text-primary">{tr(lang, 'submitting')}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function SaveBadge({ lang, state }: { lang: Lang; state: SaveState }) {
  if (state === 'idle') return null;
  return (
    <span className={`flex shrink-0 items-center gap-1 text-xs ${state === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} aria-live="polite" data-testid="status-profile-save">
      {state === 'saving' ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : state === 'saved' ? <Check aria-hidden className="h-3.5 w-3.5 text-[hsl(var(--ledger))]" /> : <CloudOff aria-hidden className="h-3.5 w-3.5" />}
      <span className="hidden sm:inline">{tr(lang, state === 'saving' ? 'saving' : state === 'saved' ? 'allSaved' : 'offline')}</span>
    </span>
  );
}

function PartIntro({ lang, part, index, count, onStart }: { lang: Lang; part: LearningProfilePart; index: number; count: number; onStart: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <section className="flex grow flex-col justify-center py-6" aria-labelledby="profile-part-title">
      <div className="rounded-2xl border border-border bg-white p-6 shadow-sm sm:p-10">
        <p className="text-xs font-bold uppercase tracking-wide text-accent">{tr(lang, 'partOf', { n: index + 1, total: count })}</p>
        <h1 id="profile-part-title" className="font-display mt-2 text-2xl font-bold text-primary sm:text-3xl">{part.title}</h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-foreground/80">{part.intro}</p>
        <ul className="mt-5 flex flex-wrap gap-2 text-sm">
          <li className="rounded-full bg-secondary px-3 py-1 font-medium text-primary">{tr(lang, 'questions', { n: part.items.length })}</li>
          <li className="rounded-full bg-secondary px-3 py-1 font-medium text-primary">{tr(lang, 'minutes', { n: part.minutes })}</li>
          {part.timeLimitSec && <li className="flex items-center gap-1 rounded-full bg-accent/10 px-3 py-1 font-medium text-accent"><Timer aria-hidden className="h-3.5 w-3.5" />{Math.round(part.timeLimitSec / 60)} min</li>}
        </ul>
        {part.responseScale !== 'choice' && (
          <div className="mt-6 hidden gap-1 sm:flex" aria-hidden>
            {part.labels.map((l, i) => (
              <span key={i} className="flex-1 rounded-md bg-background px-2 py-1.5 text-center text-xs text-muted-foreground"><b className="mr-1 text-primary">{i + 1}</b>{l}</span>
            ))}
          </div>
        )}
        {part.timeLimitSec && <p className="mt-4 text-sm text-muted-foreground">{tr(lang, 'puzzleNote')}</p>}
        <Button ref={ref} onClick={onStart} className="mt-7 min-h-11 px-6" data-testid="button-profile-start-part">
          {tr(lang, 'startSection')}<ArrowRight aria-hidden className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </section>
  );
}

function BreakScreen({ lang, timedOut, next, onContinue }: { lang: Lang; timedOut: boolean; next: LearningProfilePart; onContinue: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <section className="flex grow flex-col items-center justify-center py-10 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]"><Coffee aria-hidden className="h-7 w-7" /></span>
      <h1 className="font-display mt-4 text-2xl font-bold text-primary">{tr(lang, 'breakTitle')}</h1>
      {timedOut && <p className="mt-2 max-w-md text-sm text-muted-foreground">{tr(lang, 'timeUp')}</p>}
      <p className="mt-2 text-sm font-medium text-foreground/80">{tr(lang, 'breakNext', { title: next.title })}</p>
      <Button ref={ref} onClick={onContinue} className="mt-6 min-h-11 px-6" data-testid="button-profile-break-continue">{tr(lang, 'continue')}<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Button>
    </section>
  );
}

function ItemsPage({ lang, part, index, count, cursor, wide, answers, remaining, onAnswer, onMove, onFinish }: {
  lang: Lang; part: LearningProfilePart; index: number; count: number; cursor: number; wide: boolean;
  answers: Map<string, Answer>; remaining: number | null;
  onAnswer: (itemId: string, value: number | null) => void;
  onMove: (cursor: number) => void;
  onFinish: () => void;
}) {
  const choice = isChoice(part);
  const size = choice || !wide ? 1 : 4;
  const start = Math.floor(cursor / size) * size;
  const items = part.items.slice(start, start + size);
  const last = start + size >= part.items.length;
  const pageDone = items.every((it) => answers.has(it.id));
  const leftInPart = part.items.filter((it) => !answers.has(it.id)).length;
  const timed = isTimed(part);
  const canFinish = timed || leftInPart === 0;
  const advance = () => (last ? onFinish() : onMove(start + size));
  const firstOpen = items.find((it) => !answers.has(it.id)) ?? items[items.length - 1]!;
  const autoTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(autoTimer.current), []);

  const pick = (itemId: string, value: number) => {
    onAnswer(itemId, value);
    // On a single-question page, move on by itself so answering feels quick. The last page waits for the button.
    if (size === 1 && !last) {
      window.clearTimeout(autoTimer.current);
      autoTimer.current = window.setTimeout(() => onMove(start + 1), 280);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
      const max = choice ? firstOpen.options.length : 5;
      const n = /^[1-9]$/.test(e.key) ? Number(e.key) : choice && /^[a-e]$/i.test(e.key) ? e.key.toLowerCase().charCodeAt(0) - 96 : 0;
      if (n >= 1 && n <= max) { e.preventDefault(); pick(firstOpen.id, n - 1); return; }
      if (e.key === 'Enter' && (pageDone || (timed && size === 1)) && (!last || canFinish)) {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault(); advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const mm = remaining !== null ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` : null;

  return (
    <section className="flex grow flex-col" aria-labelledby="profile-part-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 id="profile-part-heading" className="text-sm font-bold text-primary">
          <span className="text-muted-foreground">{tr(lang, 'partOf', { n: index + 1, total: count })} · </span>{part.title}
        </h1>
        {mm && (
          <span role="timer" aria-label={tr(lang, 'timeLeft')} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold tabular-nums ${remaining! <= 60 ? 'bg-destructive/10 text-destructive' : 'bg-secondary text-primary'}`} data-testid="text-profile-timer">
            <Timer aria-hidden className="h-4 w-4" />{mm}
          </span>
        )}
      </div>

      <div className="space-y-3">
        {items.map((it) => choice
          ? <ChoiceItem key={it.id} id={it.id} text={it.text} options={it.options} value={answers.get(it.id)?.value} onPick={(v) => pick(it.id, v)} />
          : <RatingItem key={it.id} id={it.id} text={it.text} labels={part.labels} value={answers.get(it.id)?.value} onPick={(v) => pick(it.id, v)} compact={size > 1} active={it.id === firstOpen.id && !answers.has(it.id)} />)}
      </div>

      {choice && part.items.length > 1 && (
        <nav className="mt-4 flex flex-wrap gap-1.5" aria-label={part.title}>
          {part.items.map((it, i) => {
            const done = answers.get(it.id)?.value != null;
            return (
              <button key={it.id} type="button" onClick={() => onMove(i)} aria-current={i === start ? 'step' : undefined} aria-label={`${i + 1}${done ? ' ✓' : ''}`}
                className={`h-8 w-8 rounded-md text-xs font-bold tabular-nums transition ${i === start ? 'bg-primary text-primary-foreground' : done ? 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' : 'bg-secondary text-muted-foreground hover:bg-secondary/70'}`}>
                {i + 1}
              </button>
            );
          })}
        </nav>
      )}

      <div className="sticky bottom-0 -mx-4 mt-auto flex items-center gap-2 border-t border-border/60 bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:mt-6 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
        <Button variant="ghost" onClick={() => onMove(Math.max(0, start - size))} disabled={start === 0} className="min-h-11" data-testid="button-profile-back">
          <ArrowLeft aria-hidden className="mr-1.5 h-4 w-4" />{tr(lang, 'back')}
        </Button>
        <p className="hidden grow text-center text-xs text-muted-foreground lg:block">{tr(lang, choice ? 'keyboardHintChoice' : 'keyboardHint')}</p>
        <span className="grow lg:hidden" />
        {last && timed && leftInPart > 0 && <span className="text-xs text-muted-foreground">{tr(lang, 'unanswered', { n: leftInPart })}</span>}
        {timed && !last && !pageDone && (
          <Button variant="outline" onClick={() => onMove(start + 1)} className="min-h-11 bg-white" data-testid="button-profile-skip">{tr(lang, 'skipPuzzle')}</Button>
        )}
        {(pageDone || last) && (
          <Button onClick={advance} disabled={last ? !canFinish : !pageDone} className="min-h-11 px-5" data-testid={last ? 'button-profile-finish-part' : 'button-profile-next'}>
            {last ? tr(lang, 'finishSection') : tr(lang, 'next')}<ArrowRight aria-hidden className="ml-1.5 h-4 w-4" />
          </Button>
        )}
      </div>
    </section>
  );
}

function RatingItem({ id, text, labels, value, onPick, compact, active }: {
  id: string; text: string; labels: string[]; value: number | null | undefined; onPick: (v: number) => void; compact: boolean; active: boolean;
}) {
  const labelId = `q-${id}`;
  return (
    <fieldset className={`rounded-xl border bg-white transition ${compact ? 'p-4' : 'p-5 sm:p-7'} ${active ? 'border-accent/50 shadow-sm' : 'border-border'}`} data-testid={`item-${id}`}>
      <legend className="sr-only">{text}</legend>
      <p id={labelId} className={`font-semibold text-primary ${compact ? 'text-[15px]' : 'text-lg sm:text-xl'}`}>{text}</p>
      <div role="radiogroup" aria-labelledby={labelId} className={`mt-3 grid gap-1.5 ${compact ? 'grid-cols-5' : 'grid-cols-1 sm:grid-cols-5'}`}>
        {labels.map((label, i) => {
          const on = value === i;
          return (
            <button key={i} type="button" role="radio" aria-checked={on} onClick={() => onPick(i)}
              className={`flex items-center gap-2 rounded-lg border px-3 text-left text-sm transition sm:flex-col sm:justify-center sm:gap-1 sm:px-1.5 sm:text-center ${compact ? 'min-h-12 py-1.5 sm:text-xs' : 'min-h-12 py-2.5'} ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:border-primary/40 hover:bg-secondary/60'}`}
              data-testid={`option-${id}-${i}`}>
              <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${on ? 'bg-primary-foreground/20' : 'bg-white text-primary'}`}>{i + 1}</span>
              <span className="leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function ChoiceItem({ id, text, options, value, onPick }: { id: string; text: string; options: string[]; value: number | null | undefined; onPick: (v: number) => void }) {
  const labelId = `q-${id}`;
  return (
    <fieldset className="rounded-xl border border-border bg-white p-5 sm:p-7" data-testid={`item-${id}`}>
      <legend className="sr-only">{text}</legend>
      <p id={labelId} className="whitespace-pre-line text-lg font-semibold leading-relaxed text-primary">{text}</p>
      <div role="radiogroup" aria-labelledby={labelId} className="mt-4 grid gap-2 sm:grid-cols-2">
        {options.map((opt, i) => {
          const on = value === i;
          return (
            <button key={i} type="button" role="radio" aria-checked={on} onClick={() => onPick(i)}
              className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-[15px] transition ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:border-primary/40 hover:bg-secondary/60'}`}
              data-testid={`option-${id}-${i}`}>
              <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold ${on ? 'bg-primary-foreground/20' : 'bg-white text-primary'}`}>{LETTERS[i]}</span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
