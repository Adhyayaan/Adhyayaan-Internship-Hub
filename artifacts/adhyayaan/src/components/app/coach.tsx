import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Loader2, Lock, RotateCw, Square, X } from 'lucide-react';
import { getListAiMessagesQueryKey, type AiInputTool } from '@workspace/api-client-react';
import { isAbort, isConversationFull, streamAi } from '@/lib/ai-stream';
import { AI_LANGS, replyIn, type AiLang } from '@/lib/ai-languages';
import { VoiceButton, voiceSupported } from '@/components/app/voice-input';
import { ReadAloudButton, readAloudSupported } from '@/components/app/read-aloud';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Md } from '@/components/app/bits';
import { authHref, errMsg, useAuth } from '@/lib/app';
import { useHere } from '@/lib/use-here';

export type CoachMove = { id: string; label: string; level?: string; request: string; tool?: AiInputTool };

type Turn = { q: string; a: string; stopped?: boolean };

const MAX = 11800;

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n)}\n[...trimmed for length]` : s;
}

/** Small mark used across the app so AI looks like part of the same visual family. */
export function CoachMark({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.6 2.4" />
      <circle cx="10" cy="10" r="4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="10" cy="10" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function CoachToggle({ open, onClick, label = 'Think it through', testId, size = 'md' }: { open: boolean; onClick: () => void; label?: string; testId: string; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      data-testid={testId}
      className={`group inline-flex max-w-full shrink-0 items-center justify-center gap-1.5 rounded-full border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
        open ? 'border-primary bg-primary text-primary-foreground' : 'border-accent/40 bg-accent/5 text-accent hover:border-accent hover:bg-accent/10'
      } ${size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm font-medium'}`}
    >
      <CoachMark className={`${size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0 transition-transform group-hover:rotate-45`} />
      {open ? 'Hide coach' : label}
    </button>
  );
}

/**
 * Inline contextual coach. Sends only on explicit student action.
 * `getContext` is read at request time so it reflects current, unsaved input.
 * Any change in `contextKey` (or signed-in user) discards visible answers and drops in-flight results.
 */
export function Coach({
  contextKey,
  contextLabel,
  courseId,
  tool = 'tutor',
  moves,
  getContext,
  intro,
  onClose,
  testId = 'coach',
  showMoves = true,
  start,
  focusInput = false,
}: {
  contextKey: string;
  contextLabel: string;
  courseId?: string;
  tool?: AiInputTool;
  moves: CoachMove[];
  getContext: () => string;
  intro?: string;
  onClose?: () => void;
  testId?: string;
  /** Show the move buttons. A wizard that chooses the move itself turns this off. */
  showMoves?: boolean;
  /** Ask this move as soon as the coach is shown (and again whenever `key` changes). */
  start?: { move: CoachMove; key: number } | null;
  /** Put the cursor in the question box when the coach opens. */
  focusInput?: boolean;
}) {
  const { user, isLoading } = useAuth();
  const here = useHere();
  const qc = useQueryClient();
  const controller = useRef<AbortController | null>(null);
  const ctxRef = useRef(getContext);
  ctxRef.current = getContext;

  const [lang, setLang] = useState<AiLang>('en');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const [err, setErr] = useState<{ msg: string; retry: { q: string; req: string; tool: AiInputTool } } | null>(null);
  const [follow, setFollow] = useState('');
  const seq = useRef(0);
  /** The saved conversation these turns belong to (shown in the AI studio history). */
  const conversation = useRef<string | null>(null);
  const uid = user?.id ?? null;

  useEffect(() => {
    seq.current++;
    controller.current?.abort();
    conversation.current = null;
    setTurns([]);
    setPending(null);
    setLive('');
    setErr(null);
    setFollow('');
  }, [contextKey, uid]);

  useEffect(() => () => { seq.current++; controller.current?.abort(); }, []);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const startKey = start ? `${contextKey}:${start.move.id}:${start.key}` : '';
  const started = useRef('');
  // Runs after the reset above, so the first answer belongs to the current context.
  useEffect(() => {
    if (!start || !uid || started.current === startKey) return;
    started.current = startKey;
    void run(start.move.label, start.move.request, start.move.tool ?? tool);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey, uid]);
  useEffect(() => { if (focusInput && uid) inputRef.current?.focus(); }, [focusInput, uid]);

  const run = async (q: string, req: string, t: AiInputTool) => {
    if (!uid || pending) return;
    const id = ++seq.current;
    const ctx = ctxRef.current().trim();
    const last = turns[turns.length - 1];
    const parts = [
      'You are a formative learning coach inside Adhyayaan, a practical internship companion for final-year students in West Bengal.',
      'Use cognitive and adaptive principles: check understanding, connect to application, invite reasoning. Ask the student to think before revealing everything. Be concise and concrete.',
      'Do not award grades, do not claim progress was marked, do not write log entries or reflections on the student\'s behalf, and do not claim to have opened any link.',
      `Respond in ${replyIn(lang)}.`,
      '',
      `--- Context (${contextLabel}) ---`,
      clip(ctx || '(no additional context)', 7000),
    ];
    if (last) parts.push('', '--- Your previous answer in this conversation ---', clip(last.a, 2500));
    parts.push('', '--- Student request ---', req);
    const message = clip(parts.join('\n'), MAX);
    setErr(null);
    setPending(q);
    setLive('');
    const abort = new AbortController();
    controller.current = abort;
    let written = '';
    try {
      const ask = () => streamAi({
        tool: t, message, language: lang, source: 'coach', title: q,
        ...(courseId ? { courseId } : {}),
        ...(conversation.current ? { conversationId: conversation.current } : {}),
      }, {
        signal: abort.signal,
        onText: (text) => { written = text; if (id === seq.current) setLive(text); },
      });
      // A conversation holds five questions; the coach then carries on in a new one (its prompt already includes the last answer).
      const r = await ask().catch((e: unknown) => { if (!isConversationFull(e)) throw e; conversation.current = null; return ask(); });
      if (id !== seq.current) return;
      conversation.current = r.conversationId ?? null;
      setTurns((p) => [...p, { q, a: r.content }]);
      qc.invalidateQueries({ queryKey: getListAiMessagesQueryKey() });
    } catch (e) {
      if (id !== seq.current) return;
      if (isAbort(e)) {
        // Keep what was written so far on screen; it is not saved.
        if (written) setTurns((p) => [...p, { q, a: written, stopped: true }]);
      } else setErr({ msg: errMsg(e), retry: { q, req, tool: t } });
    } finally {
      if (id === seq.current) { setPending(null); setLive(''); controller.current = null; }
    }
  };
  const stopAnswer = () => controller.current?.abort();

  const sendFollow = (ev: FormEvent) => {
    ev.preventDefault();
    const m = follow.trim();
    if (!m || pending) return;
    setFollow('');
    run(m, `Follow-up question: ${clip(m, 2000)}`, tool);
  };

  return (
    <div className="rise relative overflow-hidden rounded-2xl border border-primary/15 bg-[hsl(232_45%_97%)]" data-testid={testId} role="region" aria-label={`Learning coach: ${contextLabel}`}>
      <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-accent via-[hsl(40_88%_52%)] to-primary" />
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/10 px-4 py-3 pl-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[hsl(40_88%_62%)]"><CoachMark /></span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Coach · formative</p>
            <p className="truncate text-sm font-medium text-primary" data-testid={`${testId}-context`}>{contextLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div role="radiogroup" aria-label="Answer language" className="flex rounded-full bg-card p-0.5 ring-1 ring-border">
            {AI_LANGS.map(({ id: l, label }) => (
              <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)} disabled={!!pending} data-testid={`${testId}-lang-${l}`}
                className={`rounded-full px-2.5 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${lang === l ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-primary'}`}>
                {label}
              </button>
            ))}
          </div>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Close coach" data-testid={`${testId}-close`} className="rounded-full p-1.5 text-muted-foreground hover:bg-card hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4 p-4 pl-5">
        {isLoading ? (
          <div className="h-16 animate-pulse rounded-xl bg-secondary" />
        ) : !uid ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-border" data-testid={`${testId}-signin`}>
            <Lock className="h-4 w-4 text-accent" />
            <p className="flex-1 text-sm text-muted-foreground">Sign in to ask the coach about this. You will come straight back here.</p>
            <Button asChild size="sm" data-testid={`${testId}-signin-link`}><Link href={authHref('login', here)}>Sign in</Link></Button>
            <Button asChild size="sm" variant="outline" data-testid={`${testId}-register-link`}><Link href={authHref('register', here)}>Create account</Link></Button>
          </div>
        ) : (
          <>
            {intro && turns.length === 0 && !pending && <p className="text-sm text-muted-foreground">{intro}</p>}
            {showMoves && <div className="flex flex-wrap gap-2">
              {moves.map((m) => (
                <button key={m.id} type="button" disabled={!!pending} onClick={() => run(m.label, m.request, m.tool ?? tool)} data-testid={`${testId}-move-${m.id}`}
                  className="group inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm transition-all hover:-translate-y-0.5 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50">
                  {m.level && <span className="rounded-md bg-primary/8 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary/70">{m.level}</span>}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>}

            {turns.map((t, i) => (
              <div key={i} className="space-y-2" data-testid={`${testId}-turn-${i}`}>
                <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-1.5 text-sm text-primary-foreground">{t.q}</p>
                <div className="rounded-2xl rounded-tl-sm bg-card p-4 ring-1 ring-border">
                  <Md text={t.a} />
                  {t.stopped && <p className="mt-2 text-xs italic text-muted-foreground">Stopped. This partial answer is not saved.</p>}
                  {readAloudSupported && <div className="mt-3 border-t border-border/60 pt-2.5"><ReadAloudButton text={t.a} testid={`${testId}-listen-${i}`} /></div>}
                </div>
              </div>
            ))}

            {pending && (
              <div className="space-y-2" aria-live="polite" aria-busy="true" data-testid={`${testId}-pending`}>
                <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary/80 px-3 py-1.5 text-sm text-primary-foreground">{pending}</p>
                <div className="rounded-2xl rounded-tl-sm bg-card p-4 ring-1 ring-border">
                  {live ? (
                    <div data-testid={`${testId}-stream`}><Md text={live} /></div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking about {contextLabel}</div>
                      <div className="h-2.5 w-11/12 animate-pulse rounded bg-secondary" />
                      <div className="h-2.5 w-3/4 animate-pulse rounded bg-secondary" />
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />{live ? 'Writing…' : 'Starting…'}</span>
                    <button type="button" onClick={stopAnswer} className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-primary hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`${testId}-stop`}>
                      <Square className="h-3 w-3 fill-current" />Stop
                    </button>
                  </div>
                </div>
              </div>
            )}

            {err && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive" role="alert" data-testid={`${testId}-error`}>
                <span className="flex-1">The coach could not answer: {err.msg}</span>
                <Button size="sm" variant="outline" onClick={() => run(err.retry.q, err.retry.req, err.retry.tool)} data-testid={`${testId}-retry`}><RotateCw className="mr-1.5 h-3.5 w-3.5" />Retry</Button>
              </div>
            )}

            <form onSubmit={sendFollow} className="flex items-end gap-2">
              <label htmlFor={`${testId}-q`} className="sr-only">Ask your own question</label>
              <Textarea ref={inputRef} id={`${testId}-q`} value={follow} onChange={(e) => setFollow(e.target.value)} rows={1} maxLength={2000}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendFollow(e as unknown as FormEvent); } }}
                placeholder={turns.length ? `${voiceSupported ? 'Type or speak' : 'Ask'} a follow-up in English, Bangla or Hindi` : `Or ${voiceSupported ? 'type or speak' : 'ask'} your own question about this`}
                className="min-h-[42px] resize-none bg-card" data-testid={`${testId}-input`} />
              <VoiceButton value={follow} onChange={setFollow} lang={lang} disabled={!!pending} className="h-[42px] w-[42px]" testid={`${testId}-voice`} />
              <Button type="submit" size="icon" disabled={!follow.trim() || !!pending} className="h-[42px] w-[42px] shrink-0 bg-accent hover:bg-accent/90" aria-label="Send question" data-testid={`${testId}-send`}>
                <ArrowUp className="h-4 w-4" />
              </Button>
            </form>
            <p className="text-[11px] text-muted-foreground">Formative help only. Nothing here marks progress, saves logs or changes your drafts. Conversations also appear in AI studio.</p>
          </>
        )}
      </div>
    </div>
  );
}

export const MODULE_MOVES: CoachMove[] = [
  { id: 'understand', level: 'Understand', label: 'Explain the core idea', request: 'Explain the core idea of this module in plain language with one everyday analogy, then ask me one short check-question to confirm I understood. Do not give the answer to your check-question yet.' },
  { id: 'apply', level: 'Apply', label: 'How would I use this?', request: 'Show how I would apply this module in a small practical task for this internship. Give a step outline and let me attempt the key step myself before you reveal it.' },
  { id: 'analyse', level: 'Analyse', label: 'Probe my reasoning', request: 'Give me one realistic scenario where this module\'s idea can go wrong. Ask me to reason about the cause and trade-offs, with a hint ladder (hint 1, hint 2) rather than the full answer.' },
];

export function moduleContext(course: { title: string; category: string; deliverable: string }, m: { title: string; type: string; content: string }, hours: number, extra = '') {
  return [
    `Internship: ${course.title} (${course.category})`,
    `Pathway: ${hours}-hour`,
    `Module: ${m.title} [${m.type}]`,
    `Module draft notes: ${m.content || '(no draft notes yet)'}`,
    `Final deliverable of the internship: ${course.deliverable}`,
    extra,
  ].filter(Boolean).join('\n');
}
