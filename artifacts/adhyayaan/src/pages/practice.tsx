import { useEffect, useMemo, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { BackToReel } from '@/components/reels/back-to-reel';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Brain, Check, Layers, Loader2, RotateCcw, Sparkles, Workflow, X } from 'lucide-react';
import {
  useListEnrollments,
  useListPractice,
  useStartPractice,
  useSubmitPractice,
  getListPracticeQueryKey,
  getListEnrollmentsQueryKey,
  type PracticeAttempt,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Coach, CoachToggle } from '@/components/app/coach';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Empty, ErrorPanel, SignInWall } from '@/components/app/bits';
import { ConceptLegend, ConceptNetwork, LevelPath, SKILLS, ScoreRing, ScoreTrend, SkillRadar, conceptState, type ConceptStat } from '@/components/practice/visuals';
import { errMsg, useAuth, useInvalidateAll, useTitle } from '@/lib/app';

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

const LEVEL: Record<string, { l: string; bn: string; icon: typeof Brain; cls: string }> = {
  understand: { l: 'Understand', bn: 'বোঝা', icon: Brain, cls: 'bg-primary/10 text-primary' },
  apply: { l: 'Apply', bn: 'প্রয়োগ', icon: Workflow, cls: 'bg-accent/10 text-accent' },
  analyze: { l: 'Analyse', bn: 'বিশ্লেষণ', icon: Layers, cls: 'bg-[hsl(168_40%_36%/.12)] text-[hsl(168_40%_30%)]' },
};
const DIFF = ['', 'Foundation', 'Intermediate', 'Advanced'];
const MIN_QUESTION_COUNT = 2;
const MAX_QUESTION_COUNT = 50;

function LevelTag({ level }: { level: string }) {
  const L = LEVEL[level] ?? { l: level, bn: '', icon: Brain, cls: 'bg-secondary' };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${L.cls}`}>
      <L.icon className="h-3.5 w-3.5 shrink-0" /> {L.l} {L.bn && <span className="opacity-70">· {L.bn}</span>}
    </span>
  );
}

function DiffDots({ n }: { n: number }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap" aria-label={`Difficulty ${n} of 3`}>
      {[1, 2, 3].map((i) => <span key={i} className={`h-2 w-2 rounded-full ${i <= n ? 'bg-accent' : 'bg-border'}`} />)}
      <span className="ml-1.5 text-xs text-muted-foreground">{DIFF[n] ?? n}</span>
    </span>
  );
}

const OPTION_NO = (i: number) => String(i + 1);

/** The explanation as a worked solution: "- " lines become a list; a closing line after the list is the conclusion. */
function Solution({ text }: { text: string }) {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const blocks: ({ kind: 'list'; items: string[] } | { kind: 'text'; text: string })[] = [];
  for (const line of lines) {
    const m = line.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (m) { if (last?.kind === 'list') last.items.push(m[1]!); else blocks.push({ kind: 'list', items: [m[1]!] }); }
    else blocks.push({ kind: 'text', text: line });
  }
  const hasList = blocks.some((b) => b.kind === 'list');
  return (
    <div className="space-y-2.5 text-[0.9375rem] leading-[1.7] text-foreground/90" data-testid="text-solution">
      {blocks.map((b, i) => b.kind === 'list'
        ? <ul key={i} className="list-disc space-y-1.5 pl-6 marker:text-primary/60">{b.items.map((item, j) => <li key={j} className="pl-1">{item}</li>)}</ul>
        : <p key={i} className={hasList && i === blocks.length - 1 ? 'font-bold text-primary' : ''}>{b.text}</p>)}
    </div>
  );
}

function QuestionMeta({ n, level, difficulty, concept, tone = 'navy' }: { n: number; level: string; difficulty: number; concept: string; tone?: 'navy' | 'correct' | 'wrong' }) {
  const badge = { navy: 'bg-primary text-primary-foreground', correct: 'bg-[hsl(var(--ledger))] text-primary-foreground', wrong: 'bg-destructive text-destructive-foreground' }[tone];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`grid h-8 min-w-8 place-items-center rounded-md px-2 text-sm font-bold tabular-nums ${badge}`}>{n}</span>
      <span className="mx-1 h-7 w-px bg-border" aria-hidden />
      <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs"><span className="font-semibold">Level:</span> {DIFF[difficulty] ?? difficulty}</span>
      <LevelTag level={level} />
      <span className="min-w-0 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs [overflow-wrap:anywhere]">{concept}</span>
    </div>
  );
}

function Runner({ a, title, onDone }: { a: PracticeAttempt; title: string; onDone: () => void }) {
  const submit = useSubmitPractice();
  const qc = useQueryClient();
  const inval = useInvalidateAll();
  const { toast } = useToast();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const q = a.questions[step];
  const answered = a.questions.filter((x) => answers[x.id] !== undefined).length;
  const all = answered === a.questions.length;

  const send = async () => {
    if (!all) return setErr('Answer all questions before submitting.');
    setErr(null);
    try {
      const res = await submit.mutateAsync({ id: a.id, data: { answers: a.questions.map((x) => ({ questionId: x.id, selectedIndex: answers[x.id] })) } });
      qc.setQueryData<PracticeAttempt[]>(getListPracticeQueryKey(), (old) => (old ? old.map((o) => (o.id === res.id ? res : o)) : old));
      await qc.invalidateQueries({ queryKey: getListPracticeQueryKey() });
      await inval();
      toast({ title: `Scored ${res.score ?? 0} / ${res.questions.length}` });
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  return (
    <section className="rise min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_hsl(232_55%_28%/.04),0_12px_32px_-20px_hsl(232_55%_28%/.25)]" data-testid={`runner-${a.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-7">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[.16em] text-accent">In progress · {a.language === 'bn' ? 'বাংলা' : 'English'}</p>
          <h2 className="break-words font-display text-lg font-bold text-primary">{title}</h2>
        </div>
        <div className="flex items-center gap-3"><DiffDots n={a.difficulty} /><Button variant="outline" size="sm" className="min-h-10" onClick={onDone} data-testid="button-close-runner">Close set</Button></div>
      </div>

      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div key={q.id} className="exam-type rise min-w-0 p-5 sm:p-7">
          <QuestionMeta n={step + 1} level={q.cognitiveLevel} difficulty={a.difficulty} concept={q.concept} />
          <p className="mt-4 break-words text-[1.0625rem] leading-[1.6] text-foreground sm:text-[1.125rem]" data-testid="text-question">{q.question}</p>
          <div className="mt-5 space-y-2.5" role="radiogroup" aria-label={`Answer options for question ${step + 1}`}>
            {q.options.map((o, i) => {
              const sel = answers[q.id] === i;
              return (
                <button key={i} type="button" role="radio" aria-checked={sel} onClick={() => setAnswers({ ...answers, [q.id]: i })} data-testid={`button-option-${i}`}
                  className={`flex min-h-[3.25rem] w-full min-w-0 items-center rounded-lg border px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5 ${sel ? 'border-primary bg-primary/[.05]' : 'border-border hover:border-primary/40 hover:bg-background/60'}`}>
                  <span className="w-4 shrink-0 text-sm font-semibold tabular-nums text-foreground/80">{OPTION_NO(i)}</span>
                  <span className="mx-3.5 h-6 w-px shrink-0 bg-border" aria-hidden />
                  <span className="min-w-0 flex-1 break-words text-[0.9375rem] leading-snug [overflow-wrap:anywhere] sm:text-base">{o}</span>
                  <span className={`ml-3 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${sel ? 'border-primary' : 'border-border'}`} aria-hidden>{sel && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}</span>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="border-t border-border bg-background/40 p-5 lg:border-l lg:border-t-0" aria-label="Question palette">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-primary">Questions</p>
            <p className="text-xs tabular-nums text-muted-foreground">{answered} of {a.questions.length} answered</p>
          </div>
          <div className="exam-type mt-4 grid grid-cols-5 gap-2">
            {a.questions.map((x, i) => {
              const done = answers[x.id] !== undefined;
              const here = i === step;
              return <button key={x.id} type="button" onClick={() => setStep(i)} aria-label={`Question ${i + 1}${done ? ', answered' : ''}`} aria-current={here ? 'step' : undefined} data-testid={`button-step-${i}`}
                className={`relative grid h-11 place-items-center rounded-lg border text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${here ? 'border-primary bg-card text-primary ring-1 ring-primary' : done ? 'border-primary/25 bg-primary/[.08] text-primary' : 'border-border bg-card text-foreground/70 hover:border-primary/40'}`}>
                {i + 1}<span className={`absolute bottom-1.5 h-1.5 w-1.5 rounded-full ${done ? 'bg-primary' : 'bg-border'}`} aria-hidden />
              </button>;
            })}
          </div>
          <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
            <li className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-primary" aria-hidden />Answered</li>
            <li className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-border" aria-hidden />Not answered yet</li>
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">The question set is saved. Your answers are saved only when you submit all {a.questions.length}.</p>
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-7">
        <Button variant="outline" className="min-h-11 min-w-28" onClick={() => setStep(step - 1)} disabled={step === 0} data-testid="button-prev"><ArrowLeft className="mr-1 h-4 w-4" />Back</Button>
        {step < a.questions.length - 1 ? (
          <Button className="min-h-11 min-w-28" onClick={() => setStep(step + 1)} data-testid="button-next">Next<ArrowRight className="ml-1 h-4 w-4" /></Button>
        ) : (
          <Button onClick={send} disabled={!all || submit.isPending} className="h-auto min-h-11 min-w-0 whitespace-normal bg-accent px-5 py-2 hover:bg-accent/90" data-testid="button-submit-practice">
            {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Submit for scoring
          </Button>
        )}
      </div>
      {err && <p className="mx-5 mb-4 break-words rounded-lg bg-destructive/10 p-3 text-sm text-destructive sm:mx-7" data-testid="text-practice-error">{err}</p>}
    </section>
  );
}

function Result({ a, title, onClose }: { a: PracticeAttempt; title: string; onClose: () => void }) {
  const fb = useMemo(() => Object.fromEntries(a.feedback.map((f) => [f.questionId, f])), [a.feedback]);
  const total = a.questions.length;
  const score = a.score ?? 0;
  const dir = a.nextDifficulty > a.difficulty ? 'up' : a.nextDifficulty < a.difficulty ? 'down' : 'same';
  const [coach, setCoach] = useState(false);
  const submitted = a.score !== null;
  // From the bottom of a long result, land at the top of the practice page, not deep in the history.
  const back = () => { onClose(); window.scrollTo({ top: 0 }); };
  const resultContext = () => [
    `Practice set result for: ${title}. Score ${score}/${total}. Difficulty ${DIFF[a.difficulty] ?? a.difficulty}; next ${DIFF[a.nextDifficulty] ?? a.nextDifficulty}.`,
    `Adaptation: ${a.adaptationReason}`,
    ...a.questions.map((q, i) => {
      const f = fb[q.id];
      return [
        `Q${i + 1} [${q.cognitiveLevel}; concept: ${q.concept}] ${q.question}`,
        `Options: ${q.options.map((o, oi) => `${OPTION_NO(oi)}) ${o}`).join(' | ')}`,
        f ? `My answer: ${OPTION_NO(f.selectedIndex)}. Key: ${OPTION_NO(f.correctIndex)}. ${f.correct ? 'Correct' : 'Incorrect'}. Shown explanation: ${f.explanation}` : 'No feedback recorded.',
      ].join('\n');
    }),
  ].join('\n\n');
  return (
    <section className="rise min-w-0 space-y-5" data-testid={`result-${a.id}`}>
      <Button variant="outline" onClick={back} className="min-h-10 gap-2 rounded-xl" data-testid="button-back-to-practice">
        <ArrowLeft className="h-4 w-4" aria-hidden />Back to practice
      </Button>
      <div className="relative overflow-hidden rounded-2xl bg-primary px-4 py-3.5 text-primary-foreground sm:px-6">
        <div className="relative flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex min-w-0 items-baseline gap-3">
            <p className="font-display text-4xl font-black leading-none tabular-nums" data-testid="text-score">{score}<span className="text-lg font-semibold text-primary-foreground/55"> / {total}</span></p>
            <p className="hidden min-w-0 truncate text-[11px] font-bold uppercase tracking-[.14em] text-primary-foreground/65 sm:block">Result · {title}</p>
          </div>
          <nav aria-label="Jump to a question" className="exam-type flex flex-wrap gap-1.5">
            {a.questions.map((q, i) => {
              const ok = fb[q.id]?.correct;
              return <a key={q.id} href={`#solution-${q.id}`} className={`inline-flex h-9 min-w-9 items-center justify-center gap-0.5 rounded-lg border px-2 text-sm font-semibold tabular-nums transition-colors hover:bg-primary-foreground/15 ${ok ? 'border-[hsl(var(--ledger))] bg-[hsl(var(--ledger)/.35)]' : 'border-[hsl(0_80%_70%)] bg-[hsl(0_70%_55%/.3)]'}`} aria-label={`Question ${i + 1}, ${ok ? 'correct' : 'incorrect'}`}>
                {i + 1}<span className="text-[10px]" aria-hidden>{ok ? '✓' : '✕'}</span>
              </a>;
            })}
          </nav>
          <p className="w-full min-w-0 text-sm text-primary-foreground/80 sm:w-auto sm:flex-1 sm:text-right [overflow-wrap:anywhere]">
            <span className="font-bold text-primary-foreground">Suggested level: {DIFF[a.nextDifficulty]}</span> <span className="text-[hsl(40_88%_62%)]">({dir === 'up' ? 'stepping up' : dir === 'down' ? 'easing back' : 'holding steady'})</span>
            <span className="hidden text-xs text-primary-foreground/65 sm:block" data-testid="text-adaptation">{a.adaptationReason}</span>
          </p>
        </div>
      </div>
      <p className="rounded-xl border border-dashed border-accent/60 bg-accent/5 p-3 text-sm">Formative practice only, not official grading. Answer keys are AI-generated and can be mistaken; check anything doubtful with your mentor.</p>

      {a.questions.map((q, i) => {
        const f = fb[q.id];
        const ok = !!f?.correct;
        return (
          <article key={q.id} id={`solution-${q.id}`} className="exam-type min-w-0 scroll-mt-6 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_hsl(232_55%_28%/.04)]" data-testid={`feedback-${q.id}`}>
            <div className="p-5 sm:p-7">
              <QuestionMeta n={i + 1} level={q.cognitiveLevel} difficulty={a.difficulty} concept={q.concept} tone={ok ? 'correct' : 'wrong'} />
              <p className="mt-4 break-words text-[1.0625rem] leading-[1.6] text-foreground sm:text-[1.125rem]">{q.question}</p>

              {f && <dl className="mx-auto mt-6 grid max-w-xl grid-cols-2 gap-2 rounded-xl border border-border bg-background/60 p-2 text-sm shadow-sm">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5"><dt className="font-semibold">Status</dt><dd className={`inline-flex items-center gap-1 font-semibold ${ok ? 'text-[hsl(var(--ledger))]' : 'text-destructive'}`}>{ok ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}{ok ? 'Correct' : 'Incorrect'}</dd></div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5"><dt className="font-semibold">Your answer</dt><dd className="tabular-nums">{f.selectedIndex >= 0 ? OPTION_NO(f.selectedIndex) : '—'}</dd></div>
                <div className="col-span-2 rounded-lg bg-secondary/60 px-3 py-2 text-center"><dt className="inline">Correct answer: </dt><dd className="inline font-bold tabular-nums">{OPTION_NO(f.correctIndex)}</dd></div>
              </dl>}

              <ul className="mt-5 space-y-2.5">
                {q.options.map((o, oi) => {
                  const isCorrect = f?.correctIndex === oi;
                  const isMine = f?.selectedIndex === oi;
                  const tone = isCorrect ? 'border-[hsl(var(--ledger)/.6)] bg-[hsl(var(--ledger-soft))]' : isMine ? 'border-destructive/50 bg-destructive/[.07]' : 'border-border';
                  return (
                    <li key={oi} className={`flex min-h-[3.25rem] min-w-0 items-center rounded-lg border px-4 py-2.5 sm:px-5 ${tone}`}>
                      <span className="w-4 shrink-0 text-sm font-semibold tabular-nums text-foreground/80">{OPTION_NO(oi)}</span>
                      <span className="mx-3.5 h-6 w-px shrink-0 bg-border" aria-hidden />
                      <span className="min-w-0 flex-1 break-words text-[0.9375rem] leading-snug [overflow-wrap:anywhere] sm:text-base">{o}</span>
                      {(isMine || isCorrect) && <span className="ml-3 flex shrink-0 flex-col items-end gap-1 text-xs font-semibold sm:flex-row sm:items-center sm:gap-2">
                        {isCorrect && <span className="inline-flex items-center gap-1 text-[hsl(var(--ledger))]"><Check className="h-3.5 w-3.5" aria-hidden />Correct answer</span>}
                        {isMine && !isCorrect && <span className="inline-flex items-center gap-1 text-destructive"><X className="h-3.5 w-3.5" aria-hidden />Your answer</span>}
                        {isMine && isCorrect && <span className="text-muted-foreground">Your answer</span>}
                      </span>}
                    </li>
                  );
                })}
              </ul>
            </div>
            {f?.explanation && <section className="border-t border-border bg-background/40 px-5 py-6 sm:px-7" aria-label={`Solution to question ${i + 1}`}>
              <h3 className="mb-2.5 text-lg font-bold text-primary">Solution</h3>
              <Solution text={f.explanation} />
            </section>}
          </article>
        );
      })}
      {submitted && (
        <div className="space-y-3">
          <CoachToggle open={coach} onClick={() => setCoach((o) => !o)} label="Work through my mistakes" testId="button-coach-practice" />
          {coach && (
            <Coach
              contextKey={`practice:${a.id}`}
              contextLabel={`Practice result · ${title} · ${score}/${total}`}
              courseId={a.courseId}
              moves={[
                { id: 'misconceptions', level: 'Understand', label: 'Explain my misconceptions', request: 'Looking only at the questions I got wrong, explain the likely misconception behind each chosen answer and the reasoning that leads to the key. If I got everything right, explain what distinguishes the strongest distractor.' },
                { id: 'transfer', level: 'Apply', label: 'Give me a transfer problem', request: 'Write one new practice question on my weakest concept from this set, set in a different practical context. Do not reveal the answer; wait for my attempt.' },
                { id: 'why', level: 'Analyse', label: 'Why did the set adapt this way?', request: 'Explain, from my result and the adaptation reason, what my next set will likely emphasise and how I should prepare in 20 minutes.' },
              ]}
              getContext={resultContext}
              intro="Uses only this submitted set and the feedback you can already see."
              onClose={() => setCoach(false)}
              testId="coach-practice"
            />
          )}
        </div>
      )}
      <Button variant="outline" onClick={back} className="min-h-10 gap-2 rounded-xl" data-testid="button-close-result">
        <ArrowLeft className="h-4 w-4" aria-hidden />Back to practice
      </Button>
    </section>
  );
}

export default function Practice() {
  useTitle('Adaptive practice');
  const { user, isLoading } = useAuth();
  const search = useSearch();
  const enrollments = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const hist = useListPractice({ query: { enabled: !!user, queryKey: getListPracticeQueryKey() } });
  const start = useStartPractice();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [courseId, setCourseId] = useState('');
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [questionCountInput, setQuestionCountInput] = useState('5');
  const questionCount = Number(questionCountInput);
  const validQuestionCount = Number.isInteger(questionCount) && questionCount >= MIN_QUESTION_COUNT && questionCount <= MAX_QUESTION_COUNT;
  const [openId, setOpenId] = useState<string | null>(null);
  // A set opened from low in the history list starts at its top, where the Back to practice button is.
  useEffect(() => { if (openId) window.scrollTo({ top: 0 }); }, [openId]);
  const [startErr, setStartErr] = useState<string | null>(null);

  const enrolledCourses = enrollments.data ?? [];
  const enrolledIds = useMemo(() => new Set(enrolledCourses.map((e) => e.course.id)), [enrolledCourses]);
  const titles = useMemo(() => Object.fromEntries(enrolledCourses.map((e) => [e.course.id, e.course.title])), [enrolledCourses]);
  const enrolledAttempts = useMemo(() => (hist.data ?? []).filter((a) => enrolledIds.has(a.courseId)), [hist.data, enrolledIds]);

  useEffect(() => {
    const c = new URLSearchParams(search).get('course');
    if (enrollments.isLoading || enrollments.error) return;
    setCourseId((current) => {
      if (c && enrolledIds.has(c)) return c;
      if (current && enrolledIds.has(current)) return current;
      return enrolledCourses[0]?.course.id ?? '';
    });
  }, [search, enrollments.isLoading, enrollments.error, enrolledIds, enrolledCourses]);

  const attempts = useMemo(() => [...enrolledAttempts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [enrolledAttempts]);
  const scoped = attempts.filter((a) => courseId && a.courseId === courseId);
  const finished = scoped.filter((a) => a.score !== null);
  const avg = finished.length ? finished.reduce((s, a) => s + (a.score ?? 0) / a.questions.length, 0) / finished.length : null;
  const latest = finished[0];
  const levelStats = useMemo(() => {
    const m: Record<string, { c: number; t: number }> = {};
    finished.forEach((a) => a.feedback.forEach((f) => { const k = f.cognitiveLevel; m[k] ??= { c: 0, t: 0 }; m[k].t++; if (f.correct) m[k].c++; }));
    return m;
  }, [finished]);
  const open = attempts.find((a) => a.id === openId);

  const begin = async () => {
    if (!courseId || !enrolledIds.has(courseId)) return setStartErr('Choose one of your enrolled internships first.');
    if (!difficulty) return setStartErr('Choose a practice level first.');
    if (!validQuestionCount) return setStartErr(`Enter a whole number from ${MIN_QUESTION_COUNT} to ${MAX_QUESTION_COUNT}.`);
    setStartErr(null);
    try {
      const a = await start.mutateAsync({ data: { courseId, language: lang, difficulty, questionCount } });
      qc.setQueryData<PracticeAttempt[]>(getListPracticeQueryKey(), (old) => [a, ...(old ?? []).filter((o) => o.id !== a.id)]);
      setOpenId(a.id);
    } catch (e) {
      setStartErr(errMsg(e));
      toast({ title: 'Could not create a question set', description: errMsg(e), variant: 'destructive' });
    }
  };

  const conceptStats = useMemo(() => {
    const m = new Map<string, ConceptStat>();
    finished.forEach((a) => a.feedback.forEach((f) => {
      const key = f.concept.trim();
      const s = m.get(key.toLowerCase()) ?? { name: key, correct: 0, total: 0 };
      s.total++; if (f.correct) s.correct++;
      m.set(key.toLowerCase(), s);
    }));
    return [...m.values()].sort((p, q) => q.total - p.total);
  }, [finished]);
  const reviewNext = conceptStats.filter((c) => conceptState(c) === 'review').slice(0, 3);
  const nextLevel = latest?.nextDifficulty ?? 1;
  const trend = finished.slice(0, 10).reverse().map((a) => ((a.score ?? 0) / a.questions.length) * 100);

  const card = 'min-w-0 rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_hsl(232_55%_28%/.04),0_12px_32px_-20px_hsl(232_55%_28%/.25)]';

  return (
    <div className="space-y-6">
      <BackToReel className="-mb-3" />
      {/* Hero: plain title on the left, the learner's own concept map on the right */}
      <header className="rise -mt-2 grid min-w-0 items-start gap-4 xl:-mt-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground"><span className="h-px w-6 bg-accent" aria-hidden />Adaptive practice</p>
          <h1 className="mt-2 font-display text-[1.625rem] font-black leading-tight tracking-tight text-primary sm:text-[2rem]">Practice at your level</h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">Choose a level and question count for each practice set. Your results suggest a level for your next set.</p>
          {user && reviewNext.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-2 text-sm" data-testid="text-review-next">
            <span className="font-semibold text-primary">Review next:</span>
            {reviewNext.map((c) => <span key={c.name} className="rounded-full border border-accent/25 bg-accent/[.06] px-2.5 py-0.5 text-xs font-semibold text-primary">{c.name}</span>)}
          </p>}
        </div>
        {user && enrolledCourses.length > 0 && <figure className="relative hidden min-w-0 sm:block">
          <ConceptNetwork concepts={conceptStats} />
          <figcaption className="mt-1 flex justify-center">
            {conceptStats.length ? <ConceptLegend /> : <span className="text-xs text-muted-foreground">Your concept map fills in as you answer questions.</span>}
          </figcaption>
        </figure>}
      </header>

      {isLoading ? <Skeleton className="h-80 rounded-3xl bg-secondary" /> : !user ? <SignInWall what="practise adaptively" /> : enrollments.isLoading ? <Skeleton className="h-80 rounded-3xl bg-secondary" /> : enrollments.error ? <ErrorPanel error={enrollments.error} onRetry={() => enrollments.refetch()} /> : enrolledCourses.length === 0 ? (
        <Empty title="Choose an internship to begin" body="Enrol in an internship to get practice questions for that course."
          action={<Button asChild variant="outline" data-testid="link-practice-explore"><Link href="/explore">Browse internships</Link></Button>} />
      ) : open ? (
        open.score === null
          ? <Runner key={open.id} a={open} title={titles[open.courseId] ?? 'Practice set'} onDone={() => setOpenId(null)} />
          : <Result key={open.id} a={open} title={titles[open.courseId] ?? 'Practice set'} onClose={() => setOpenId(null)} />
      ) : (
        <>
          {/* Level path */}
          <section className={`${card} p-4 sm:p-5`} aria-labelledby="level-heading">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="level-heading" className="text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground">Choose a practice level</h2>
            </div>
            <LevelPath value={difficulty} suggested={latest?.nextDifficulty} disabled={start.isPending} onChange={setDifficulty} />
          </section>

          <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
            <div className="grid min-w-0 gap-6 self-start lg:grid-cols-2 xl:sticky xl:top-8 xl:grid-cols-1">
              {/* New set */}
              <section className={`${card} space-y-4 self-start p-5`} aria-labelledby="new-set-heading">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="new-set-heading" className="flex items-center gap-2.5 font-display text-lg font-bold text-primary">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/[.06] text-primary" aria-hidden><Sparkles className="h-[18px] w-[18px]" /></span>New question set
                  </h2>
                  {difficulty && <DiffDots n={difficulty} />}
                </div>
                <Select value={courseId} onValueChange={setCourseId}>
                  <SelectTrigger aria-label="Enrolled internship" className="h-auto min-h-12 min-w-0 gap-2 whitespace-normal rounded-xl bg-background py-2.5 [&>span]:min-w-0 [&>span]:flex-1 [&>span]:line-clamp-none [&>span]:break-words [&>span]:text-left [&>svg]:shrink-0" data-testid="select-practice-course"><SelectValue placeholder="Choose an enrolled internship" /></SelectTrigger>
                  <SelectContent className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)]">{enrolledCourses.map((e) => <SelectItem className="whitespace-normal break-words" key={e.course.id} value={e.course.id}>{e.course.title} · {e.hours}-hour pathway</SelectItem>)}</SelectContent>
                </Select>
                <div className="grid grid-cols-2 rounded-xl border border-border bg-background p-1 text-sm" role="radiogroup" aria-label="Question language">
                  {(['en', 'bn'] as const).map((l) => (
                    <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)} data-testid={`button-practice-lang-${l}`}
                      className={`min-h-10 rounded-lg font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${lang === l ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-primary'}`}>{l === 'bn' ? 'বাংলা' : 'English'}</button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="practice-question-count" className="text-sm font-semibold text-primary">Number of questions</label>
                  <Input id="practice-question-count" type="number" inputMode="numeric" min={MIN_QUESTION_COUNT} max={MAX_QUESTION_COUNT} step={1}
                    value={questionCountInput} onChange={(event) => setQuestionCountInput(event.target.value)} disabled={start.isPending}
                    aria-invalid={!validQuestionCount} aria-describedby="practice-question-count-hint" className="min-h-11 rounded-xl bg-background" data-testid="input-practice-question-count" />
                  <p id="practice-question-count-hint" className={`text-xs ${validQuestionCount ? 'text-muted-foreground' : 'text-destructive'}`}>
                    Enter a whole number from {MIN_QUESTION_COUNT} to {MAX_QUESTION_COUNT}.
                  </p>
                </div>
                <Button onClick={begin} disabled={start.isPending || !courseId || !difficulty || !validQuestionCount} className="h-auto min-h-12 w-full min-w-0 justify-between gap-3 whitespace-normal rounded-xl bg-accent px-4 py-2.5 text-[15px] font-bold shadow-[0_10px_24px_-14px_hsl(var(--accent))] hover:bg-accent/90" data-testid="button-start-practice">
                  <span className="flex items-center">{start.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{start.isPending ? 'Writing your questions…' : 'Generate question set'}</span>
                </Button>
                {start.isPending && <p className="text-xs text-muted-foreground" data-testid="status-generating">Building questions around your level and the concepts you missed. This can take a little while.</p>}
                {startErr && !start.isPending && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">{startErr}</p>}
                <p className="text-xs leading-relaxed text-muted-foreground">Formative practice only. AI answer keys can be wrong, so check anything doubtful with your mentor.</p>
              </section>

              {/* Standing */}
              <section className={`${card} self-start p-5`} aria-labelledby="standing-heading" data-testid="panel-metrics">
                <h2 id="standing-heading" className="text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground">This internship · your standing</h2>
                <div className="mt-4 flex items-center gap-5">
                  <ScoreRing value={avg === null ? null : avg * 100} label="average" />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    {SKILLS.map((s) => {
                      const st = levelStats[s.key];
                      const pct = st ? (st.c / st.t) * 100 : 0;
                      return <div key={s.key}>
                        <div className="flex items-baseline justify-between gap-2 text-xs"><span className="font-semibold text-primary">{s.label}</span><span className="tabular-nums text-muted-foreground">{st ? `${st.c}/${st.t}` : '—'}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${pct}%` }} /></div>
                      </div>;
                    })}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3 text-xs">
                  <span className="font-bold text-primary">{finished.length ? `Last set: ${DIFF[latest?.difficulty ?? 1]}` : 'Not started'}</span>
                  {latest && <span className="text-right text-muted-foreground">Suggested level: {DIFF[nextLevel]}</span>}
                </div>
              </section>
            </div>

            {/* History */}
            <section className={`${card} flex min-w-0 flex-col`} aria-labelledby="history-heading">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <h2 id="history-heading" className="font-display text-lg font-bold text-primary">History</h2>
                <span className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">{plural(finished.length, 'set')} scored{avg !== null ? ` · ${Math.round(avg * 100)}% average` : ''}</span>
              </div>
              {hist.isLoading ? <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-2xl bg-secondary" />)}</div>
                : hist.error ? <div className="p-5"><ErrorPanel error={hist.error} onRetry={() => hist.refetch()} /></div>
                : scoped.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                    <div className="w-full max-w-[15rem]"><SkillRadar stats={{}} /></div>
                    <h3 className="mt-4 font-display text-xl font-bold text-primary">No sets yet</h3>
                    <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">Generate your first set. Your results and explanations will be saved here.</p>
                    <Button asChild variant="outline" className="mt-5 min-h-11 rounded-xl" data-testid="link-practice-explore"><Link href="/explore">Browse internships <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                  </div>
                ) : (
                  <>
                    {finished.length > 0 && <div className="grid items-center gap-4 border-b border-border px-5 py-5 sm:grid-cols-[15rem_minmax(0,1fr)]">
                      <div className="mx-auto w-full max-w-[15rem]"><SkillRadar stats={levelStats} /></div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-[.14em] text-muted-foreground">Score trend</p>
                        {trend.length > 1 ? <><ScoreTrend percentages={trend} /><p className="text-xs text-muted-foreground">Percentage scores for the last {trend.length} sets, oldest on the left.</p></>
                          : <p className="mt-2 text-sm text-muted-foreground">Finish one more set to see your trend.</p>}
                        {latest && <p className="mt-3 rounded-xl bg-background px-3 py-2.5 text-sm text-foreground/80" data-testid="text-latest-adaptation">{latest.adaptationReason}</p>}
                      </div>
                    </div>}
                    <ol className="divide-y divide-border">
                      {scoped.map((a, i) => {
                        const pct = a.score === null ? null : (a.score / a.questions.length) * 100;
                        return <li key={a.id}>
                          <button type="button" onClick={() => setOpenId(a.id)} className="rise group grid w-full min-w-0 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-background/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} data-testid={`button-attempt-${a.id}`}>
                            <span className="relative grid h-[3.25rem] w-[3.25rem] place-items-center">
                              {pct === null ? <span className="grid h-full w-full place-items-center rounded-full border-2 border-dashed border-border text-muted-foreground"><RotateCcw className="h-5 w-5" /></span>
                                : <><svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden><circle cx={18} cy={18} r={15.5} fill="none" stroke="hsl(var(--secondary))" strokeWidth={3} /><circle cx={18} cy={18} r={15.5} fill="none" stroke={pct >= 80 ? 'hsl(var(--ledger))' : pct <= 40 ? 'hsl(var(--accent))' : 'hsl(var(--primary))'} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} /></svg>
                                  <span className="font-display text-base font-black tabular-nums text-primary">{a.score}<span className="text-[10px] font-semibold text-muted-foreground">/{a.questions.length}</span></span></>}
                            </span>
                            <span className="min-w-0">
                              <span className="block break-words font-semibold text-primary">{titles[a.courseId] ?? 'Internship'}</span>
                              <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <DiffDots n={a.difficulty} />
                                <span>{a.language === 'bn' ? 'বাংলা' : 'English'}</span>
                                <span>{new Date(a.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-sm font-bold text-primary">{a.score === null ? 'Resume' : 'Review'}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
                          </button>
                        </li>;
                      })}
                    </ol>
                  </>
                )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
