import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAdhyaCorner } from '@/components/app/adhya-corner';
import { useLocation } from 'wouter';
import { useGetCourse, getGetCourseQueryKey, useGetStudyBook, getGetStudyBookQueryKey, useListEnrollments, getListEnrollmentsQueryKey } from '@workspace/api-client-react';
import type { AdhyaAgentReplyStepsItem } from '@workspace/api-client-react';
import { ArrowUp, MessageCircle, Minimize2, RotateCcw, Square, X } from 'lucide-react';
import { AdhyaHelp } from '@/components/app/adhya-help';
import { AdhyaSpotlight } from '@/components/app/adhya-spotlight';
import { Md } from '@/components/app/bits';
import { VoiceButton } from '@/components/app/voice-input';
import { ReadAloudButton } from '@/components/app/read-aloud';
import { isAbort, isConversationFull, streamAi } from '@/lib/ai-stream';
import { AI_LANGS, replyIn, type AiLang } from '@/lib/ai-languages';
import { errMsg, useAuth } from '@/lib/app';

type Level = 'understand' | 'analyze';
/** What Adhya is writing right now: the check-in question or the feedback on the learner's answer. */
type Phase = 'idle' | 'asking' | 'feedback';

function routeCourseId(path: string) {
  const study = path.match(/^\/study\/([^/]+)/);
  const course = path.match(/^\/courses\/([^/]+)/);
  const practice = new URLSearchParams(path.split('?')[1] ?? '').get('course');
  return study?.[1] ?? course?.[1] ?? practice ?? '';
}

function Avatar({ small = false }: { small?: boolean }) {
  return (
    <span className={`adhya-avatar ${small ? 'h-10 w-10' : 'h-[4.4rem] w-[4.4rem]'}`} aria-hidden="true">
      <img src={`${import.meta.env.BASE_URL}api/study-media/mentor-avatar.png`} alt="" />
    </span>
  );
}

type Mode = 'help' | 'checkin';

/**
 * Adhya in the corner of every student page. "Help" is the website agent: it opens pages, guides step by
 * step and prepares actions the student confirms. "Check-in" is the formative question, and only contacts
 * the AI once the student starts one.
 */
export function AdhyaGuide() {
  const [location] = useLocation();
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode>('help');
  const [tour, setTour] = useState<{ steps: AdhyaAgentReplyStepsItem[]; index: number } | null>(null);
  const courseId = routeCourseId(location);
  const studyRoute = location.startsWith('/study/');
  const courseRoute = location.startsWith('/courses/');
  const courseQuery = useGetCourse(courseId, { query: { enabled: !!courseId && courseRoute, queryKey: getGetCourseQueryKey(courseId) } });
  const enrollments = useListEnrollments({ query: { enabled: true, queryKey: getListEnrollmentsQueryKey() } });
  const canReadBook = !!user?.isSuperadmin || !!enrollments.data?.find((e) => e.course.id === courseId)?.assignedGuide;
  const bookQuery = useGetStudyBook(courseId, { query: { enabled: !!courseId && studyRoute && canReadBook, retry: false, queryKey: getGetStudyBookQueryKey(courseId) } });
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const dockRef = useRef<HTMLElement>(null);
  const place = useAdhyaCorner(() => (minimized ? launcherRef.current : dockRef.current));
  const [language, setLanguage] = useState<AiLang>('en');
  const [level, setLevel] = useState<Level | null>(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [stopped, setStopped] = useState(false);
  const busy = phase !== 'idle';
  const controller = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inviteRef = useRef<HTMLButtonElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const course = courseQuery.data ?? enrollments.data?.find((e) => e.course.id === courseId)?.course;
  const lessonMatch = location.match(/^\/study\/[^/]+\/([^/?]+)/);
  const contextual = useMemo(() => {
    if (bookQuery.data) {
      const mod = bookQuery.data.modules.find((m) => m.lessons.some((lesson) => lesson.id === lessonMatch?.[1]));
      const lesson = mod?.lessons.find((item) => item.id === lessonMatch?.[1]);
      return [
        `Study book: ${bookQuery.data.title}`,
        mod ? `Module: ${mod.title}` : '',
        lesson ? `Current lesson: ${lesson.title}` : '',
        mod ? `Learning objectives: ${mod.objectives.join('; ')}` : '',
        lesson ? lesson.sections.map((s) => `${s.heading}: ${s.body}`).join('\n') : '',
        lesson ? `Practice activity: ${lesson.activity}` : '',
        mod ? `Lesson transcript: ${mod.transcript}` : '',
      ].filter(Boolean).join('\n');
    }
    if (course) return `Internship: ${course.title} (${course.category})\n${course.description}\nFinal deliverable: ${course.deliverable}`;
    const enrollment = enrollments.data?.find((e) => e.course.id === courseId);
    if (enrollment) return `Internship pathway: ${enrollment.course.title}, ${enrollment.hours} hours.\nModules marked complete: ${enrollment.completedModules.length}.\nLogged hours: ${enrollment.loggedHours}/${enrollment.hours}.\nDeliverable: ${enrollment.course.deliverable}`;
    if (location.startsWith('/my-learning') && enrollments.data?.length) {
      return enrollments.data.map((item) => `Internship pathway: ${item.course.title}, ${item.hours} hours.\nModules marked complete: ${item.completedModules.length}.\nLogged hours: ${item.loggedHours}/${item.hours}.\nDeliverable: ${item.course.deliverable}`).join('\n\n');
    }
    return 'General internship learning and project reasoning.';
  }, [bookQuery.data, course, courseId, enrollments.data, lessonMatch?.[1]]);
  const contextLabel = bookQuery.data?.modules.find((m) => m.lessons.some((l) => l.id === lessonMatch?.[1]))?.title
    ?? course?.title ?? (location.startsWith('/my-learning') ? 'your learning pathway' : 'your internship learning');

  const reset = () => {
    controller.current?.abort();
    setLevel(null);
    setQuestion('');
    setAnswer('');
    setFeedback('');
    setError(null);
    setStopped(false);
  };
  useEffect(reset, [location]);
  useEffect(() => () => controller.current?.abort(), []);
  // Jump to the new reply when Adhya starts writing, then follow it unless the learner scrolled up to reread.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && phase === 'feedback') el.scrollTop = el.scrollHeight;
  }, [phase]);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && busy && el.scrollHeight - el.scrollTop - el.clientHeight < 140) el.scrollTop = el.scrollHeight;
  }, [busy, question, feedback]);
  // Focus the answer box once the question has finished arriving, not on every streamed word.
  useEffect(() => {
    if (question && !feedback && !busy) answerRef.current?.focus();
  }, [busy, feedback, question]);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      headingRef.current?.focus();
    } else if (wasOpen.current) {
      (minimized ? launcherRef : inviteRef).current?.focus();
    }
  }, [minimized, open]);

  useEffect(() => {
    if (!open) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMinimized(true);
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [open]);

  /** Streams Adhya's reply into `onText`. Returns the full reply, or '' when it failed or was stopped. */
  /** Each check-in (question, then feedback on the answer) is one saved conversation. */
  const conversation = useRef<string | null>(null);
  const run = async (message: string, next: Exclude<Phase, 'idle'>, onText: (text: string) => void, retry: () => void) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setError(null);
    setStopped(false);
    setPhase(next);
    try {
      const ask = () => streamAi({
        tool: 'tutor',
        language,
        source: 'adhya',
        title: 'Adhya check-in',
        ...(courseId ? { courseId } : {}),
        ...(conversation.current ? { conversationId: conversation.current } : {}),
        message: [
          'You are Adhya, a warm, concise formative mentor for final-year students learning through real internship project work in West Bengal.',
          `Reply in ${replyIn(language)}.`,
          'Stay grounded in the supplied course or lesson context. Ask one focused, accessible question. Do not invent progress or claim an assessment was saved. Use Socratic prompts; never shame the learner.',
          `Current screen: ${location}`,
          `Context:\n${contextual.slice(0, 6500)}`,
          message,
        ].join('\n\n'),
      }, { signal: abort.signal, onText });
      const result = await ask().catch((e: unknown) => { if (!isConversationFull(e)) throw e; conversation.current = null; return ask(); });
      conversation.current = result.conversationId ?? null;
      onText(result.content);
      return result.content;
    } catch (cause) {
      if (abort.signal.aborted) return '';
      onText('');
      setError({ message: isAbort(cause) ? '' : `I could not reach the mentor service just now. ${errMsg(cause)}`, retry });
      return '';
    } finally {
      if (controller.current === abort) { controller.current = null; setPhase('idle'); }
    }
  };

  /** Stop writing. A half-asked question is dropped; half-written feedback stays, marked as stopped. */
  const stop = () => {
    const wasAsking = phase === 'asking';
    controller.current?.abort();
    controller.current = null;
    setPhase('idle');
    if (wasAsking) { setLevel(null); setQuestion(''); }
    else setStopped(true);
  };

  const startCheckIn = async (selected: Level) => {
    conversation.current = null; // a new check-in is a new conversation
    setLevel(selected);
    setQuestion('');
    setAnswer('');
    setFeedback('');
    const prompt = selected === 'understand'
      ? 'Start a gentle check-in: ask one easy understanding question about the most relevant current lesson or internship context. Do not include the answer.'
      : 'Start a more challenging analysis check-in: ask one realistic scenario question that requires reasoning about trade-offs in this context. Do not include the answer.';
    await run(prompt, 'asking', setQuestion, () => startCheckIn(selected));
  };

  const sendAnswer = async (text: string) => {
    await run([
      `The learner answered: ${text}`,
      'Give concise formative feedback grounded in this context. First notice one useful part of their reasoning, then ask one Socratic follow-up or offer a small hint. If their answer is off track, guide them with a question instead of simply giving the full solution.',
    ].join('\n'), 'feedback', setFeedback, () => sendAnswer(text));
  };

  const submitAnswer = (event: FormEvent) => {
    event.preventDefault();
    const text = answer.trim();
    if (!text || busy) return;
    void sendAnswer(text);
  };

  const startTour = (steps: AdhyaAgentReplyStepsItem[], index: number) => {
    setTour({ steps, index });
    setOpen(false);
    setMinimized(true);
  };
  const startAskedCheckIn = (selected: Level) => {
    setMode('checkin');
    void startCheckIn(selected);
  };

  if (tour) {
    return <AdhyaSpotlight steps={tour.steps} index={tour.index}
      onIndex={(index) => setTour({ ...tour, index })}
      onClose={() => setTour(null)}
      onAsk={() => { setTour(null); setMinimized(false); setOpen(true); }} />;
  }

  if (minimized) {
    return (
      <button ref={launcherRef} type="button" onClick={() => { setMinimized(false); setOpen(true); }} {...place.handlers}
        className={`adhya-launcher group ${place.dragging ? 'adhya-dragging' : ''}`} data-corner={place.corner}
        aria-label="Open Adhya, your guide on Adhyayaan" aria-describedby="adhya-move-hint" data-testid="button-open-adhya" data-adhya-dock>
        <Avatar small />
        <span className="hidden sm:block">Ask Adhya</span>
        <span className="sr-only">Open Adhya</span>
        <span id="adhya-move-hint" className="sr-only">Drag, or use the arrow keys, to move Adhya to another corner.</span>
      </button>
    );
  }

  return (
    <aside ref={dockRef} className={`adhya-dock ${open ? 'adhya-dock-open' : ''} ${place.dragging ? 'adhya-dragging' : ''}`} data-corner={place.corner} aria-label="Adhya, your guide on Adhyayaan" data-adhya-dock>
      {open ? (
        <section className="adhya-panel" role="dialog" aria-modal="false" aria-labelledby="adhya-title" data-testid="panel-adhya">
          <header className="flex items-start gap-3 border-b border-primary/10 bg-primary px-4 py-3 text-primary-foreground">
            <Avatar small />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] uppercase tracking-[.17em] text-[hsl(var(--turmeric))]">Your guide on Adhyayaan</p>
              <h2 id="adhya-title" ref={headingRef} tabIndex={-1} className="font-display text-xl font-semibold text-primary-foreground focus:outline-none">Adhya</h2>
              <p className="truncate text-xs text-primary-foreground/75">{mode === 'help' ? 'Ask me to find, open or do anything here' : `Check-in · ${contextLabel}`}</p>
            </div>
            <div className="flex gap-1">
              <button type="button" onClick={() => { setOpen(false); setMinimized(true); }} aria-label="Minimize Adhya" className="rounded-lg p-2 text-primary-foreground/85 hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground" data-testid="button-minimize-adhya"><Minimize2 className="h-4 w-4" /></button>
              <button type="button" onClick={() => { setOpen(false); setMinimized(false); }} aria-label="Close Adhya" className="rounded-lg p-2 text-primary-foreground/85 hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground" data-testid="button-close-adhya"><X className="h-4 w-4" /></button>
            </div>
          </header>
          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <div className="flex rounded-full bg-card p-0.5 shadow-sm" role="tablist" aria-label="What Adhya does">
              {([['help', 'Help'], ['checkin', 'Check-in']] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => setMode(value)} className={`rounded-full px-3 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-primary'}`} data-testid={`tab-adhya-${value}`}>{label}</button>)}
            </div>
            <div className="flex rounded-full bg-secondary p-0.5" role="group" aria-label="Adhya's language">
              {AI_LANGS.map(({ id: lang, label }) => <button key={lang} type="button" onClick={() => setLanguage(lang)} aria-pressed={language === lang} className={`rounded-full px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${language === lang ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`} data-testid={`button-adhya-lang-${lang}`}>{label}</button>)}
            </div>
          </div>
          {mode === 'help' ? <AdhyaHelp userId={user?.id} language={language} onTour={startTour} onCheckin={startAskedCheckIn} /> : <div ref={scrollRef} className="max-h-[min(60dvh,30rem)] space-y-3 overflow-y-auto px-4 py-3">
            {!level && <div className="rounded-2xl rounded-tl-sm bg-secondary/70 p-3 text-sm leading-relaxed text-foreground">Hi, I’m Adhya. Want to pause and test an idea together? I’ll ask first—nothing starts until you choose.</div>}
            {question && <div className="rounded-2xl rounded-tl-sm bg-secondary/70 p-3 text-sm leading-relaxed" aria-live="polite" aria-busy={phase === 'asking'} data-testid="text-adhya-question"><p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-accent">{level === 'understand' ? 'A gentle check' : 'Think it through'}</p><Md text={question} />{phase !== 'asking' && <div className="mt-2"><ReadAloudButton text={question} testid="button-adhya-listen-question" /></div>}</div>}
            {answer.trim() && (feedback || phase === 'feedback') && <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground" data-testid="text-adhya-answer">{answer.trim()}</p>}
            {feedback && <div className="rounded-2xl rounded-tl-sm border border-[hsl(var(--ledger))]/25 bg-[hsl(var(--ledger-soft))] p-3 text-sm leading-relaxed" aria-live="polite" aria-busy={phase === 'feedback'} data-testid="text-adhya-feedback"><p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-[hsl(var(--ledger))]">Let’s reason it out</p><Md text={feedback} />{stopped && <p className="mt-2 text-xs italic text-muted-foreground">Stopped here.</p>}{phase !== 'feedback' && <div className="mt-2"><ReadAloudButton text={feedback} testid="button-adhya-listen-feedback" /></div>}</div>}
            {((phase === 'asking' && !question) || (phase === 'feedback' && !feedback)) && <div className="space-y-2 rounded-2xl bg-secondary/60 p-3" aria-live="polite" aria-label="Adhya is thinking"><div className="h-3 w-2/3 animate-pulse rounded bg-muted" /><div className="h-3 w-full animate-pulse rounded bg-muted" /><div className="h-3 w-4/5 animate-pulse rounded bg-muted" /></div>}
            {busy && <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />{(phase === 'asking' ? question : feedback) ? 'Adhya is writing…' : 'Adhya is thinking…'}</span>
              <button type="button" onClick={stop} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold text-primary hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-stop"><Square className="h-3 w-3 fill-current" />Stop</button>
            </div>}
            {error && <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error.message}<button type="button" onClick={error.retry} className="ml-2 inline-flex items-center gap-1 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-retry"><RotateCcw className="h-3 w-3" />Try again</button></div>}
            {!level && !busy && <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => startCheckIn('understand')} disabled={busy} className="rounded-xl border border-[hsl(var(--ledger))]/30 bg-card p-3 text-left text-sm font-semibold text-primary hover:border-[hsl(var(--ledger))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid="button-adhya-easy"><span className="block font-mono text-[9px] uppercase tracking-widest text-[hsl(var(--ledger))]">Start a check-in</span>Easy question</button>
              <button type="button" onClick={() => startCheckIn('analyze')} disabled={busy} className="rounded-xl border border-accent/35 bg-card p-3 text-left text-sm font-semibold text-primary hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid="button-adhya-challenge"><span className="block font-mono text-[9px] uppercase tracking-widest text-accent">Start a check-in</span>Trickier question</button>
            </div>}
            {question && !feedback && !busy && !error && <form onSubmit={submitAnswer} className="space-y-2">
              <label htmlFor="adhya-answer" className="text-xs font-medium text-primary">Your thinking</label>
              <textarea ref={answerRef} id="adhya-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={2500} rows={3} placeholder="Type or say how you reasoned it out…" className="w-full resize-y rounded-xl border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="input-adhya-answer" />
              <div className="flex gap-2">
                <VoiceButton value={answer} onChange={setAnswer} lang={language} disabled={busy} className="h-[42px] w-[42px]" testid="button-adhya-voice" />
                <button type="submit" disabled={!answer.trim() || busy} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid="button-adhya-submit">Share my thinking <ArrowUp className="h-4 w-4" /></button>
              </div>
            </form>}
            {feedback && !busy && <button type="button" onClick={reset} className="w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-new-checkin">Try another check-in</button>}
            <p className="text-[10px] leading-relaxed text-muted-foreground">Your check-in is formative. It does not mark modules complete or change your study record.</p>
          </div>}
        </section>
      ) : (
        <button ref={inviteRef} type="button" onClick={() => setOpen(true)} {...place.handlers} className="adhya-invite group" aria-haspopup="dialog" aria-expanded={open} aria-describedby="adhya-move-hint" data-testid="button-adhya-invite">
          <span className="relative"><Avatar /><span className="adhya-online-dot" /></span>
          <span className="min-w-0 flex-1 text-left"><span className="block font-display text-base font-semibold text-primary">Ask Adhya</span><span className="block text-xs text-muted-foreground">Find, open or do anything here</span></span>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground transition-transform group-hover:translate-x-0.5"><MessageCircle className="h-4 w-4" /></span>
          <span className="sr-only">Open Adhya</span>
          <span id="adhya-move-hint" className="sr-only">Drag, or use the arrow keys, to move Adhya to another corner.</span>
        </button>
      )}
    </aside>
  );
}
