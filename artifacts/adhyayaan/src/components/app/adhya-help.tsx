import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { askAdhyaAgent, type AdhyaAgentAction, type AdhyaAgentReplyStepsItem } from '@workspace/api-client-react';
import { ArrowRight, ArrowUp, CheckCircle2, ExternalLink, Footprints, Loader2, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { Md } from '@/components/app/bits';
import { VoiceButton } from '@/components/app/voice-input';
import { ReadAloudButton } from '@/components/app/read-aloud';
import { errMsg } from '@/lib/app';
import type { AiLang } from '@/lib/ai-languages';
import {
  actionResultLink, clearTurns, collectTargets, historyFor, loadTurns, runAction, saveTurns, suggestionsFor, type AgentTurn,
} from '@/lib/adhya-agent';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** Adhya as the website's helper: the student asks, she opens pages, guides step by step, or prepares an action to confirm. */
export function AdhyaHelp({ userId, language, onTour, onCheckin }: {
  userId: string | undefined;
  language: AiLang;
  onTour: (steps: AdhyaAgentReplyStepsItem[], start: number) => void;
  onCheckin: (level: 'understand' | 'analyze') => void;
}) {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const [turns, setTurns] = useState<AgentTurn[]>(() => loadTurns(userId));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; retry: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => { saveTurns(userId, turns); }, [turns, userId]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, busy]);

  const update = (id: string, change: Partial<Extract<AgentTurn, { role: 'assistant' }>>) =>
    setTurns((all) => all.map((turn) => turn.id === id && turn.role === 'assistant' ? { ...turn, ...change } : turn));

  const ask = async (message: string) => {
    const clean = message.trim();
    if (!clean || busy) return;
    const before = turns;
    const userTurn: AgentTurn = { id: newId(), role: 'user', text: clean };
    setTurns([...before, userTurn]);
    setText('');
    setError(null);
    setBusy(true);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const reply = await askAdhyaAgent({
        message: clean.slice(0, 1500),
        language,
        path: `${location}${search ? `?${search}` : ''}`.slice(0, 300),
        pageTitle: document.title.slice(0, 200),
        targets: collectTargets(),
        history: historyFor(before),
      }, { signal: abort.signal });
      setTurns((all) => [...all, { id: newId(), role: 'assistant', reply }]);
      if (reply.navigate && reply.navigate.path.split('?')[0] !== location) navigate(reply.navigate.path);
      if (reply.checkin) onCheckin(reply.checkin);
    } catch (cause) {
      if (abort.signal.aborted) return;
      // Put the question back so nothing the student typed is lost.
      setTurns(before);
      setText(clean);
      setError({ message: errMsg(cause) || 'Adhya could not answer just now.', retry: clean });
    } finally {
      if (controller.current === abort) controller.current = null;
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const submit = (event: FormEvent) => { event.preventDefault(); void ask(text); };
  const startOver = () => { controller.current?.abort(); setTurns([]); clearTurns(userId); setError(null); };

  return <>
    <div ref={scrollRef} className="max-h-[min(58dvh,30rem)] min-h-40 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite" aria-busy={busy} data-testid="list-adhya-help">
      {!turns.length && <div className="space-y-3">
        <div className="rounded-2xl rounded-tl-sm bg-secondary/70 p-3 text-sm leading-relaxed text-foreground">
          Hi, I’m Adhya. Tell me what you want to do or find on Adhyayaan. I can open pages, show you where to click step by step, and do simple things for you once you confirm.
        </div>
        <div className="flex flex-wrap gap-2">{suggestionsFor(location).map((suggestion) => <button key={suggestion} type="button" onClick={() => void ask(suggestion)} className="rounded-full border border-primary/20 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-suggestion">{suggestion}</button>)}</div>
      </div>}
      {turns.map((turn) => turn.role === 'user'
        ? <p key={turn.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground" data-testid="text-adhya-user">{turn.text}</p>
        : <AssistantTurn key={turn.id} turn={turn} onTour={onTour}
          onDone={(note) => update(turn.id, { actionState: 'done', actionNote: note })}
          onCancel={() => update(turn.id, { actionState: 'cancelled' })} />)}
      {busy && <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Adhya is working on it…</div>}
      {error && <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error.message}
        <button type="button" onClick={() => void ask(error.retry)} className="ml-2 inline-flex items-center gap-1 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-help-retry"><RotateCcw className="h-3 w-3" />Try again</button>
      </div>}
    </div>
    <form onSubmit={submit} className="border-t border-primary/10 bg-card/70 px-3 py-2.5">
      <label htmlFor="adhya-help-input" className="sr-only">Ask Adhya</label>
      <div className="flex items-end gap-2">
        <textarea ref={inputRef} id="adhya-help-input" value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1500}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(text); } }}
          placeholder="What do you want to do?" className="max-h-28 min-h-[42px] flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="input-adhya-help" />
        <VoiceButton value={text} onChange={setText} lang={language} disabled={busy} className="h-[42px] w-[42px]" testid="button-adhya-help-voice" />
        <button type="submit" disabled={!text.trim() || busy} aria-label="Send to Adhya" className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid="button-adhya-help-send"><ArrowUp className="h-4 w-4" /></button>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>Adhya asks before changing anything.</span>
        {turns.length > 0 && <button type="button" onClick={startOver} className="inline-flex items-center gap-1 rounded px-1 font-semibold hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-help-clear"><Trash2 className="h-3 w-3" />Start over</button>}
      </div>
    </form>
  </>;
}

function AssistantTurn({ turn, onTour, onDone, onCancel }: {
  turn: Extract<AgentTurn, { role: 'assistant' }>;
  onTour: (steps: AdhyaAgentReplyStepsItem[], start: number) => void;
  onDone: (note: string) => void;
  onCancel: () => void;
}) {
  const { reply } = turn;
  const guided = reply.steps.some((step) => step.target || step.path);
  return <div className="space-y-2" data-testid="text-adhya-reply">
    <div className="rounded-2xl rounded-tl-sm bg-secondary/70 p-3 text-sm leading-relaxed text-foreground">
      <Md text={reply.reply} />
      <div className="mt-1.5"><ReadAloudButton text={reply.reply} testid="button-adhya-help-listen" /></div>
    </div>
    {reply.navigate && <Link href={reply.navigate.path} className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-adhya-opened">
      <ExternalLink className="h-3.5 w-3.5" aria-hidden />Opened {reply.navigate.label}
    </Link>}
    {reply.steps.length > 0 && <div className="rounded-2xl border border-primary/15 bg-card p-3" data-testid="list-adhya-steps">
      <ol className="space-y-1.5">{reply.steps.map((step, i) => <li key={`${i}-${step.text}`} className="flex gap-2 text-sm">
        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{i + 1}</span>
        <span className="min-w-0 flex-1">{step.text}</span>
        {(step.target || step.path) && <button type="button" onClick={() => onTour(reply.steps, i)} className="shrink-0 rounded px-1 text-xs font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Show me step ${i + 1}`}>Show</button>}
      </li>)}</ol>
      {guided && <button type="button" onClick={() => onTour(reply.steps, 0)} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-show-me">
        <Footprints className="h-4 w-4" aria-hidden />Show me step by step
      </button>}
    </div>}
    {reply.action && <ActionCard action={reply.action} state={turn.actionState} note={turn.actionNote} onDone={onDone} onCancel={onCancel} />}
  </div>;
}

function ActionCard({ action, state, note, onDone, onCancel }: {
  action: AdhyaAgentAction;
  state: 'done' | 'cancelled' | undefined;
  note: string | undefined;
  onDone: (note: string) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [activity, setActivity] = useState(action.activity ?? '');
  const [learning, setLearning] = useState(action.learning ?? '');
  const [hours, setHours] = useState(String(action.hours ?? ''));
  const [date, setDate] = useState(action.date ?? '');
  const isLog = action.kind === 'log_work';
  const link = actionResultLink(action);

  const confirm = async () => {
    setWorking(true);
    setProblem('');
    try {
      const message = await runAction(action, isLog ? { activity, learning, hours: Number(hours), date } : undefined);
      await queryClient.invalidateQueries();
      onDone(message);
    } catch (cause) {
      setProblem(errMsg(cause) || 'This did not work. Nothing was changed.');
    } finally { setWorking(false); }
  };

  if (state === 'done') return <div className="flex items-start gap-2 rounded-2xl border border-[hsl(var(--ledger))]/30 bg-[hsl(var(--ledger-soft))] p-3 text-sm" role="status" data-testid="status-adhya-action-done">
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" aria-hidden />
    <div className="min-w-0"><p className="font-semibold text-foreground">{note ?? 'Done.'}</p>
      {link && <Link href={link.href} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Open {link.label}<ArrowRight className="h-3 w-3" aria-hidden /></Link>}</div>
  </div>;
  if (state === 'cancelled') return <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="status-adhya-action-cancelled"><XCircle className="h-3.5 w-3.5" aria-hidden />Not done. Nothing was changed.</p>;

  const logReady = !isLog || (activity.trim().length >= 5 && learning.trim().length >= 5 && Number(hours) >= 0.25 && Number(hours) <= 12 && /^\d{4}-\d{2}-\d{2}$/.test(date));
  return <div className="rounded-2xl border-2 border-accent/40 bg-card p-3" data-testid="card-adhya-action">
    <p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Confirm to do this</p>
    <p className="mt-1 text-sm font-semibold text-primary" data-testid="text-adhya-action-summary">{action.summary}</p>
    {isLog && <div className="mt-2 space-y-2 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1"><span className="font-medium text-primary">Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm" data-testid="input-adhya-log-date" /></label>
        <label className="space-y-1"><span className="font-medium text-primary">Hours</span><input type="number" min={0.25} max={12} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm" data-testid="input-adhya-log-hours" /></label>
      </div>
      <label className="block space-y-1"><span className="font-medium text-primary">What you did</span><textarea value={activity} onChange={(e) => setActivity(e.target.value)} rows={2} maxLength={2000} className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm" data-testid="input-adhya-log-activity" /></label>
      <label className="block space-y-1"><span className="font-medium text-primary">What you learned</span><textarea value={learning} onChange={(e) => setLearning(e.target.value)} rows={2} maxLength={3000} className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-sm" data-testid="input-adhya-log-learning" /></label>
      <p className="text-muted-foreground">Check the words are yours before saving. Your guide reads this entry.</p>
    </div>}
    {problem && <p role="alert" className="mt-2 text-xs text-destructive">{problem}</p>}
    <div className="mt-3 flex gap-2">
      <button type="button" onClick={() => void confirm()} disabled={working || !logReady} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-sm font-semibold text-accent-foreground hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid="button-adhya-action-confirm">
        {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}Do it
      </button>
      <button type="button" onClick={onCancel} disabled={working} className="inline-flex min-h-9 items-center justify-center rounded-xl border border-border px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid="button-adhya-action-cancel">Not now</button>
    </div>
  </div>;
}
