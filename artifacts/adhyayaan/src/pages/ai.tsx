import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Briefcase, History, Loader2, MessagesSquare, Mic, Plus, Square, Trash2 } from 'lucide-react';
import { Link, useLocation, useSearch } from 'wouter';
import {
  deleteAiConversation, getListAiConversationMessagesQueryKey, getListAiConversationsQueryKey, getListAiMessagesQueryKey, getListEnrollmentsQueryKey,
  useListAiConversationMessages, useListAiConversations, useListEnrollments,
  type AiConversation, type AiInputTool, type AiMessage,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { ErrorPanel, Md, PageHeader, SignInWall } from '@/components/app/bits';
import { Skeleton } from '@/components/ui/skeleton';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { isAbort, isConversationFull, streamAi } from '@/lib/ai-stream';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { AI_LANGS, type AiLang } from '@/lib/ai-languages';
import { VoiceButton } from '@/components/app/voice-input';
import { ReadAloudButton, readAloudSupported } from '@/components/app/read-aloud';

const TOOLS: { k: AiInputTool; l: string; hint: string }[] = [
  { k: 'tutor', l: 'Tutor', hint: 'Explain PWM like I am new to electronics' },
  { k: 'quiz', l: 'Quick check', hint: 'Ask me three questions on database normalisation' },
  { k: 'planner', l: 'Planner', hint: 'Plan my next 10 hours around the testing module' },
  { k: 'review', l: 'Review', hint: 'Paste a reflection or code excerpt for formative feedback' },
  { k: 'viva', l: 'Viva', hint: 'Run a mock viva on my project, one question at a time' },
];

const TOOL_LABEL: Record<string, string> = { interview: 'Live interview', english: 'Live Spoken English' };

/** Entry to live speaking practice: a spoken mock interview or Spoken English conversation. */
function LiveEntry({ variant }: { variant: 'strip' | 'sidebar' }) {
  const links = (
    <>
      <Link href="/ai/live?mode=interview" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none" data-testid={`link-live-interview${variant === 'sidebar' ? '-side' : ''}`}>
        <Briefcase className="h-4 w-4" />Mock interview
      </Link>
      <Link href="/ai/live?mode=english" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-primary/30 bg-card px-3 text-sm font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none" data-testid={`link-live-english${variant === 'sidebar' ? '-side' : ''}`}>
        <MessagesSquare className="h-4 w-4" />Spoken English
      </Link>
    </>
  );
  if (variant === 'sidebar') {
    return (
      <section className="m-3 mt-0 rounded-2xl border bg-card p-3" aria-labelledby="live-entry-side" data-testid="live-entry-side">
        <p className="flex items-center gap-2 text-sm font-semibold text-primary" id="live-entry-side"><Mic className="h-4 w-4 text-accent" />Talk out loud with Adhya</p>
        <p className="mt-1 text-xs leading-snug text-muted-foreground">Live voice practice with a feedback report.</p>
        <div className="mt-2.5 flex flex-col gap-1.5 [&>a]:w-full">{links}</div>
      </section>
    );
  }
  return (
    <section className="ink-card mb-4 flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4" aria-labelledby="live-entry" data-testid="live-entry">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><Mic className="h-4 w-4" /></span>
        <div className="min-w-0">
          <h2 id="live-entry" className="text-sm font-semibold text-primary">Talk out loud with Adhya <span className="ml-1 rounded-full bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-accent">New</span></h2>
          <p className="text-xs leading-snug text-muted-foreground">Live voice practice for interviews or Spoken English, with a feedback report.</p>
        </div>
      </div>
      <div className="flex gap-2 sm:shrink-0">{links}</div>
    </section>
  );
}

const EARLIER = 'earlier';
const SOURCE_LABEL: Record<string, string> = { studio: 'AI studio', coach: 'Coach', adhya: 'Adhya check-in', live: 'Live practice' };

function when(iso: string) {
  const d = new Date(iso);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Five dots: questions asked in this conversation. */
function QuestionDots({ count, max }: { count: number; max: number }) {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {Array.from({ length: max }, (_, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < count ? 'bg-accent' : 'bg-border'}`} />)}
    </span>
  );
}

function HistoryList({ conversations, earlierCount, active, max, loading, onPick, onNew }: {
  conversations: AiConversation[]; earlierCount: number; active: string | null; max: number; loading: boolean;
  onPick: (id: string) => void; onNew: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="p-3">
        <Button type="button" onClick={onNew} variant={active === null ? 'default' : 'outline'} className="h-10 w-full justify-start gap-2 rounded-xl" data-testid="button-new-conversation">
          <Plus className="h-4 w-4" />New conversation
        </Button>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Conversation history" data-testid="list-conversations">
        {loading ? <div className="space-y-2 px-1">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 bg-secondary" />)}</div>
          : conversations.length === 0 && !earlierCount ? <p className="px-2 py-6 text-center text-sm text-muted-foreground">Your conversations will appear here.</p>
            : (
              <ul className="space-y-1">
                {conversations.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => onPick(c.id)} aria-current={active === c.id ? 'true' : undefined}
                      className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === c.id ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
                      data-testid={`conversation-${c.id}`}>
                      <span className="line-clamp-2 text-sm font-medium leading-snug">{c.title}</span>
                      <span className={`mt-1 flex items-center gap-2 text-[11px] ${active === c.id ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>
                        <span className="truncate">{SOURCE_LABEL[c.source] ?? 'AI studio'} · {when(c.updatedAt)}</span>
                        <span className="ml-auto shrink-0 tabular-nums" aria-label={`${c.questionCount} of ${max} questions`}>{c.questionCount}/{max}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {earlierCount > 0 && (
                  <li>
                    <button type="button" onClick={() => onPick(EARLIER)} aria-current={active === EARLIER ? 'true' : undefined}
                      className={`w-full rounded-xl border border-dashed px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === EARLIER ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
                      data-testid="conversation-earlier">
                      <span className="text-sm font-medium">Earlier chats</span>
                      <span className={`mt-0.5 block text-[11px] ${active === EARLIER ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>{earlierCount} {earlierCount === 1 ? 'question' : 'questions'} from before conversations</span>
                    </button>
                  </li>
                )}
              </ul>
            )}
      </nav>
    </div>
  );
}

export default function AiStudio() {
  useTitle('AI learning studio');
  const { user, isLoading } = useAuth();
  const search = useSearch();
  const [, navigate] = useLocation();
  const convs = useListAiConversations({ query: { enabled: !!user, queryKey: getListAiConversationsQueryKey() } });
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tool, setTool] = useState<AiInputTool>('tutor');
  const [lang, setLang] = useState<AiLang>('bn');
  const [course, setCourse] = useState('none');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // The open conversation lives in the address (?c=…) so it survives a reload; with none, open the latest.
  const requested = new URLSearchParams(search).get('c');
  const list = convs.data?.conversations ?? [];
  const max = convs.data?.maxQuestions ?? 5;
  const active: string | null = requested === 'new' ? null
    : requested && (requested === EARLIER || list.some((c) => c.id === requested) || !convs.data) ? requested
      : list[0]?.id ?? null;
  const open = (id: string | null) => { setHistoryOpen(false); navigate(`/ai?c=${id ?? 'new'}`, { replace: true }); };
  const meta = list.find((c) => c.id === active);
  const t = TOOLS.find((x) => x.k === tool)!;

  const remove = async () => {
    if (!active) return;
    try {
      await deleteAiConversation(active);
      const next = list.find((c) => c.id !== active)?.id ?? null;
      qc.setQueryData(getListAiConversationsQueryKey(), (old: typeof convs.data) => old && (active === EARLIER ? { ...old, earlierCount: 0 } : { ...old, conversations: old.conversations.filter((c) => c.id !== active) }));
      void qc.invalidateQueries({ queryKey: getListAiConversationsQueryKey() });
      void qc.invalidateQueries({ queryKey: getListAiMessagesQueryKey() });
      open(next);
      toast({ title: 'Conversation deleted' });
    } catch (e) { toast({ title: 'Could not delete', description: errMsg(e), variant: 'destructive' }); }
  };

  const history = (
    <HistoryList conversations={list} earlierCount={convs.data?.earlierCount ?? 0} active={active} max={max} loading={convs.isLoading}
      onPick={(id) => open(id)} onNew={() => open(null)} />
  );

  return (
    <div>
      <PageHeader kicker="AI learning studio" title={<>Ask in <em className="text-accent">Bangla</em>, Hindi or English</>}
        sub={<><span className="hidden sm:inline">Adhya can use your learning report and recent work to choose examples and hints. Its feedback does not count towards your grade. Go to Practice for scored questions.</span><span className="sm:hidden">Adhya&rsquo;s feedback helps you learn; it does not count towards your grade.</span></>} />
      {user && <div className="lg:hidden"><LiveEntry variant="strip" /></div>}
      {isLoading ? <Skeleton className="h-96 rounded-3xl bg-secondary" /> : !user ? <SignInWall what="use the AI studio" /> : (
        <div className="ink-card grid overflow-hidden lg:grid-cols-[16.5rem_minmax(0,1fr)]">
          <aside className="hidden min-h-0 flex-col border-r bg-secondary/30 lg:flex" aria-label="Conversations">
            <p className="border-b px-4 py-3 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Conversations</p>
            {history}
            <LiveEntry variant="sidebar" />
          </aside>
          <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
            <SheetContent side="left" className="flex w-[85vw] max-w-sm flex-col p-0">
              <SheetHeader className="border-b px-4 py-3 text-left"><SheetTitle>Conversations</SheetTitle></SheetHeader>
              {history}
            </SheetContent>
          </Sheet>

          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b bg-secondary/40 p-3">
              <div className="flex max-w-full gap-1 overflow-x-auto">
                {TOOLS.map((x) => (
                  <button key={x.k} onClick={() => setTool(x.k)} data-testid={`button-tool-${x.k}`}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-all ${tool === x.k ? 'bg-primary text-primary-foreground' : 'hover:bg-card'}`}>{x.l}</button>
                ))}
              </div>
              <div className="flex w-full min-w-0 items-center gap-2 sm:ml-auto sm:w-auto">
                <Select value={course} onValueChange={setCourse}>
                  <SelectTrigger className="h-9 min-w-0 flex-1 bg-card sm:w-44 sm:flex-none" data-testid="select-course"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No course context</SelectItem>
                    {(enr.data ?? []).map((e) => <SelectItem key={e.id} value={e.course.id}>{e.course.title}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="flex rounded-full bg-card p-0.5 text-sm" role="radiogroup" aria-label="Answer language">
                  {[AI_LANGS[1]!, AI_LANGS[2]!, AI_LANGS[0]!].map(({ id: l, label }) => (
                    <button key={l} onClick={() => setLang(l)} role="radio" aria-checked={lang === l} data-testid={`button-lang-${l}`}
                      className={`rounded-full px-3 py-1 transition-colors ${lang === l ? 'bg-accent text-accent-foreground' : ''}`}>{label}</button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex min-w-0 items-center gap-2 border-b px-3 py-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setHistoryOpen(true)} className="shrink-0 gap-1.5 lg:hidden" data-testid="button-open-history">
                <History className="h-4 w-4" />History
              </Button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground" data-testid="text-conversation-title">
                  {active === null ? 'New conversation' : active === EARLIER ? 'Earlier chats' : meta?.title ?? 'Conversation'}
                </p>
              </div>
              {active !== null && (
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)} aria-label="Delete this conversation" data-testid="button-delete-conversation">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => open(null)} className="shrink-0 gap-1.5 lg:hidden" aria-label="New conversation" data-testid="button-new-conversation-top">
                <Plus className="h-4 w-4" /><span className="sr-only sm:not-sr-only">New</span>
              </Button>
            </div>

            <Chat key={active ?? 'new'} conversationId={active} max={max} tool={tool} lang={lang} course={course} hint={t.hint}
              onCreated={(c) => {
                // Add it to the list before switching, so the page never falls back to another conversation meanwhile.
                qc.setQueryData(getListAiConversationsQueryKey(), (old: typeof convs.data) => old && (old.conversations.some((x) => x.id === c.id) ? old : { ...old, conversations: [c, ...old.conversations] }));
                open(c.id);
              }} onNew={() => open(null)} />
          </div>
        </div>
      )}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
            <AlertDialogDescription>Its questions and answers are removed for good. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-delete">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * One conversation: its messages, the streamed answer and the question box.
 * Re-mounted for each conversation, so scrolling and drafts start fresh.
 */
function Chat({ conversationId, max, tool, lang, course, hint, onCreated, onNew }: {
  conversationId: string | null; max: number; tool: AiInputTool; lang: AiLang; course: string; hint: string;
  onCreated: (c: AiConversation) => void; onNew: () => void;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const isNew = conversationId === null;
  const readOnly = conversationId === EARLIER;
  const msgs = useListAiConversationMessages(conversationId ?? '', { query: { enabled: !isNew, queryKey: getListAiConversationMessagesQueryKey(conversationId ?? '') } });
  const data: AiMessage[] | undefined = isNew ? [] : msgs.data;
  const [text, setText] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const controller = useRef<AbortController | null>(null);
  const stoppedByUser = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  const list = useMemo(() => [...(data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [data]);
  const asked = list.filter((m) => m.role === 'user').length;
  const full = !readOnly && asked >= max;

  /*
   * Scrolling: only the chat moves, never the page.
   * - On open the chat is already at the latest message before it is painted, then fades in.
   * - Sending a question glides down to it.
   * - A streaming answer is followed while the learner is at the bottom; reading older
   *   messages is never interrupted, and "Latest" brings them back.
   */
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const positioned = useRef(false);
  const seen = useRef<Set<string> | null>(null); // messages present on open do not replay their entrance animation
  const [showLatest, setShowLatest] = useState(false);
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toBottom = (smooth: boolean) => {
    const el = scroller.current;
    if (!el) return;
    const distance = el.scrollHeight - el.clientHeight - el.scrollTop;
    // From far up, skip most of the way so the glide covers only the last screen or so.
    if (smooth && distance > el.clientHeight * 1.5) el.scrollTop = el.scrollHeight - el.clientHeight * 2.5;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduceMotion ? 'smooth' : 'auto' });
    atBottom.current = true;
    setShowLatest(false);
  };
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
    atBottom.current = near;
    setShowLatest(!near);
  };
  useLayoutEffect(() => {
    if (positioned.current || !data) return;
    seen.current = new Set(data.map((m) => m.id));
    positioned.current = true;
    toBottom(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const wasPending = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!positioned.current) return;
    const started = !!pending && !wasPending.current;
    wasPending.current = pending;
    if (started) toBottom(true); // the learner just sent something: always show it
    else if (atBottom.current) toBottom(false); // the saved answer replaced the streamed one: stay put
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length, pending]);
  useLayoutEffect(() => { if (live && atBottom.current) toBottom(false); }, [live]);

  const send = async (ev?: FormEvent) => {
    ev?.preventDefault();
    const m = text.trim();
    if (!m || pending || full || readOnly) return;
    setPending(m); setText(''); setLive('');
    const abort = new AbortController();
    controller.current = abort;
    stoppedByUser.current = false;
    try {
      const answer = await streamAi({
        tool, message: m, language: lang, source: 'studio',
        ...(course !== 'none' ? { courseId: course } : {}),
        ...(conversationId ? { conversationId } : {}),
      }, { signal: abort.signal, onText: setLive });
      const id = answer.conversationId ?? conversationId;
      void qc.invalidateQueries({ queryKey: getListAiConversationsQueryKey() });
      void qc.invalidateQueries({ queryKey: getListAiMessagesQueryKey() });
      if (isNew && id) {
        // Show the new conversation straight away; the saved copy replaces this when it loads.
        const now = new Date().toISOString();
        qc.setQueryData(getListAiConversationMessagesQueryKey(id), [{ id: `q-${answer.id}`, role: 'user', content: m, tool, conversationId: id, createdAt: now }, answer]);
        void qc.invalidateQueries({ queryKey: getListAiConversationMessagesQueryKey(id) });
        onCreated({ id, title: m.replace(/\s+/g, ' ').slice(0, 70), source: 'studio', questionCount: 1, maxQuestions: max, createdAt: now, updatedAt: now });
        return;
      }
      // Keep the streamed answer on screen until the saved copy arrives, so nothing flickers.
      await qc.invalidateQueries({ queryKey: getListAiConversationMessagesQueryKey(conversationId ?? '') });
    } catch (e) {
      if (isAbort(e)) { if (stoppedByUser.current) toast({ title: 'Answer stopped', description: 'The partial answer was not saved. Your question is back in the box.' }); }
      else if (isConversationFull(e)) { toast({ title: 'This conversation is complete', description: 'Start a new conversation to keep going. Your question is back in the box.' }); void qc.invalidateQueries({ queryKey: getListAiConversationMessagesQueryKey(conversationId ?? '') }); }
      else toast({ title: 'The studio could not answer', description: errMsg(e), variant: 'destructive' });
      setText(m);
    } finally { setPending(null); setLive(''); controller.current = null; }
  };

  return (
    <>
      <div className="relative">
        <div ref={scroller} onScroll={onScroll} className={`h-[clamp(11rem,calc(100dvh-35rem),60dvh)] space-y-4 overflow-y-auto overscroll-contain p-4 md:h-[clamp(13rem,calc(100dvh-34.5rem),60dvh)] lg:h-[clamp(13rem,calc(100dvh-36rem),62dvh)] xl:h-[clamp(13rem,calc(100dvh-31.75rem),62dvh)] md:p-6 ${data ? 'animate-in fade-in duration-300' : ''}`} data-testid="ai-scroller">
          {!isNew && msgs.isLoading ? <Skeleton className="h-24 bg-secondary" /> : !isNew && msgs.error ? <ErrorPanel error={msgs.error} onRetry={() => msgs.refetch()} /> : list.length === 0 && !pending ? (
            <div className="py-10 text-center">
              <p className="font-display text-2xl text-primary">Start with a real question.</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">A conversation holds up to {max} questions. Follow-ups build on the earlier answers.</p>
              <button onClick={() => setText(hint)} className="mt-3 text-sm text-accent underline-offset-4 hover:underline" data-testid="button-use-hint">Try: "{hint}"</button>
            </div>
          ) : list.map((m) => (
            <div key={m.id} className={`${seen.current?.has(m.id) ? '' : 'rise '}flex ${m.role === 'user' ? 'justify-end' : ''}`} data-testid={`msg-${m.id}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${m.role === 'user' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm border bg-background'}`}>
                <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] opacity-60">{m.role === 'user' ? 'You' : 'Adhyayaan'} · {TOOL_LABEL[m.tool] ?? m.tool}</p>
                {m.role === 'user' ? <p className="whitespace-pre-wrap">{m.content}</p> : <>
                  <Md text={m.content} />
                  {readAloudSupported && <div className="mt-2.5 border-t border-border/60 pt-2"><ReadAloudButton text={m.content} testid={`button-listen-${m.id}`} /></div>}
                </>}
              </div>
            </div>
          ))}
          {pending && (
            <>
              <div className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary/80 px-4 py-3 text-primary-foreground whitespace-pre-wrap">{pending}</div></div>
              {live ? (
                <div className="flex" aria-live="polite" aria-busy="true" data-testid="status-ai-streaming">
                  <div className="max-w-[85%] rounded-2xl rounded-bl-sm border bg-background px-4 py-3">
                    <p className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] opacity-60"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />Adhyayaan · writing</p>
                    <Md text={live} />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="status-ai-thinking">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" /> Thinking it through…
                </div>
              )}
            </>
          )}
        </div>
        {showLatest && (
          <button type="button" onClick={() => toBottom(true)} className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-lg backdrop-blur animate-in fade-in slide-in-from-bottom-1 hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-ai-latest">
            <ArrowDown className="h-3.5 w-3.5" />{pending ? 'New answer below' : 'Latest'}
          </button>
        )}
      </div>
      {readOnly || full ? (
        <div className="flex flex-col items-start gap-3 border-t bg-secondary/30 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid={readOnly ? 'panel-earlier' : 'panel-conversation-full'}>
          <p className="text-sm text-muted-foreground">
            {readOnly ? 'These chats are from before conversations. They are kept for reading.'
              : <><span className="font-semibold text-foreground">This conversation is complete.</span> It has its {max} questions. Start a new one to keep going.</>}
          </p>
          <Button type="button" onClick={onNew} className="shrink-0 gap-1.5 rounded-full" data-testid="button-start-new"><Plus className="h-4 w-4" />New conversation</Button>
        </div>
      ) : (
        <form onSubmit={send} className="border-t p-3">
          <div className="flex items-end gap-2 rounded-2xl border bg-background p-2 focus-within:ring-2 focus-within:ring-ring">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={12000} rows={2} placeholder={asked ? 'Ask a follow-up…' : hint}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="min-h-0 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0" aria-label="Your question" data-testid="input-ai-message" />
            <VoiceButton value={text} onChange={setText} lang={lang} disabled={!!pending} className="h-10 w-10" testid="button-voice-ai" />
            {pending ? (
              <Button type="button" size="icon" onClick={() => { stoppedByUser.current = true; controller.current?.abort(); }} className="h-10 w-10 shrink-0 rounded-xl bg-primary hover:bg-primary/90" aria-label="Stop the answer" data-testid="button-stop-ai">
                <Square className="h-3.5 w-3.5 fill-current" />
              </Button>
            ) : (
              <Button type="submit" size="icon" disabled={!text.trim()} className="h-10 w-10 shrink-0 rounded-xl bg-accent hover:bg-accent/90" aria-label="Send" data-testid="button-send-ai">
                <ArrowUp className="h-4 w-4" />
              </Button>
            )}
          </div>
          <p className="mt-2 flex items-center gap-2 px-1 text-xs text-muted-foreground" data-testid="text-question-count">
            <QuestionDots count={asked + (pending ? 1 : 0)} max={max} />
            {asked + (pending ? 1 : 0) === 0 ? `Up to ${max} questions in this conversation` : `Question ${Math.min(max, asked + (pending ? 1 : 0))} of ${max}`}
            {asked === max - 1 && !pending && <span className="text-foreground">· last question in this conversation</span>}
          </p>
        </form>
      )}
    </>
  );
}
