import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown, ArrowUp, BookOpen, Briefcase, CalendarClock, ClipboardCheck, Compass, GraduationCap, ListChecks, Loader2,
  MessageCircle, MessagesSquare, Mic, PanelLeft, Plus, Presentation, Search, Sparkles, Square, Trash2, type LucideIcon,
} from 'lucide-react';
import { Link, useLocation, useSearch } from 'wouter';
import {
  deleteAiConversation, getListAiConversationMessagesQueryKey, getListAiConversationsQueryKey, getListAiMessagesQueryKey, getListEnrollmentsQueryKey,
  useListAiConversationMessages, useListAiConversations, useListEnrollments,
  type AiConversation, type AiInputTool, type AiMessage, type Enrollment,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { ErrorPanel, Md, SignInWall } from '@/components/app/bits';
import { Skeleton } from '@/components/ui/skeleton';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { isAbort, isConversationFull, streamAi } from '@/lib/ai-stream';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { AI_LANGS, type AiLang } from '@/lib/ai-languages';
import { VoiceButton } from '@/components/app/voice-input';
import { ReadAloudButton, readAloudSupported } from '@/components/app/read-aloud';

const AVATAR = `${import.meta.env.BASE_URL}api/study-media/mentor-avatar.png`;

const TOOLS: { k: AiInputTool; l: string; icon: LucideIcon; about: string; hint: string }[] = [
  { k: 'tutor', l: 'Tutor', icon: GraduationCap, about: 'Explains a topic step by step, at your level', hint: 'Explain PWM like I am new to electronics' },
  { k: 'quiz', l: 'Quick check', icon: ListChecks, about: 'Asks you a few questions to test yourself', hint: 'Ask me three questions on database normalisation' },
  { k: 'planner', l: 'Planner', icon: CalendarClock, about: 'Turns your hours into a study plan', hint: 'Plan my next 10 hours around the testing module' },
  { k: 'review', l: 'Review', icon: ClipboardCheck, about: 'Gives feedback on your writing or code', hint: 'Paste a reflection or code excerpt for formative feedback' },
  { k: 'viva', l: 'Viva', icon: Presentation, about: 'Runs a mock viva, one question at a time', hint: 'Run a mock viva on my project, one question at a time' },
];

const TOOL_LABEL: Record<string, string> = {
  tutor: 'Tutor', quiz: 'Quick check', planner: 'Planner', review: 'Review', viva: 'Viva', interview: 'Live interview', english: 'Live Spoken English',
};

const EARLIER = 'earlier';
const SOURCE: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  studio: { label: 'AI studio', icon: Sparkles, tone: 'bg-primary/10 text-primary' },
  coach: { label: 'Coach', icon: Compass, tone: 'bg-secondary text-foreground' },
  adhya: { label: 'Adhya check-in', icon: MessageCircle, tone: 'bg-secondary text-foreground' },
  live: { label: 'Live practice', icon: Mic, tone: 'bg-accent/10 text-accent' },
};
const sourceOf = (c?: AiConversation) => SOURCE[c?.source ?? 'studio'] ?? SOURCE.studio!;

/** Live practice titles read "Live interview practice: SDE III (technical), 4 min"; show the role as the title. */
function display(c: AiConversation) {
  const m = /^Live (interview|Spoken English) practice: (.*), (\d+) min$/.exec(c.title);
  if (!m) return { title: c.title, tag: sourceOf(c).label };
  return { title: m[2]!, tag: `${m[1] === 'interview' ? 'Mock interview' : 'Spoken English'} · ${m[3]} min` };
}

function when(iso: string) {
  const d = new Date(iso);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function groupOf(iso: string) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : 'Older';
}

/**
 * Sizes the studio to the space left in the window, so the page itself never scrolls: only the conversation
 * list and the messages do. Below the studio sits the page's bottom padding (the phone navigation bar).
 */
function useFillHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const main = el.closest('main');
      const below = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const room = window.innerHeight - top - below;
      setHeight(Math.max(window.innerWidth >= 1024 ? 460 : 420, Math.round(room)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return [ref, height] as const;
}

/** Entry to live speaking practice: a spoken mock interview or Spoken English conversation. */
function LiveCard({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`relative overflow-hidden rounded-2xl bg-primary text-primary-foreground shadow-[0_18px_40px_-24px_hsl(var(--primary)/.9)] ${compact ? 'p-3.5' : 'p-3.5 md:flex md:items-center md:justify-between md:gap-4 md:py-3 md:pl-4 md:pr-3'}`} aria-labelledby={compact ? 'live-entry-side' : 'live-entry'} data-testid={compact ? 'live-entry-side' : 'live-entry'}>
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-accent/40 blur-3xl" />
      <div className="relative flex min-w-0 items-center gap-3">
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-foreground/10 ring-1 ring-primary-foreground/20">
          <Mic className="h-4 w-4" />
          <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-primary" />
        </span>
        <div className="min-w-0">
          <h2 id={compact ? 'live-entry-side' : 'live-entry'} className="text-sm font-semibold">Talk out loud with Adhya</h2>
          <p className="text-xs leading-snug text-primary-foreground/70">Live voice practice with a feedback report</p>
        </div>
      </div>
      <div className={`relative mt-3 flex gap-2 ${compact ? '' : 'md:mt-0 md:shrink-0'}`}>
        <Link href="/ai/live?mode=interview" className={`inline-flex min-h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary-foreground font-semibold ${compact ? 'px-2.5 text-[13px]' : 'px-3.5 text-sm'} text-primary transition-colors hover:bg-primary-foreground/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`} data-testid={`link-live-interview${compact ? '-side' : ''}`}>
          <Briefcase className="h-4 w-4 shrink-0" /><span className="whitespace-nowrap">Mock interview</span>
        </Link>
        <Link href="/ai/live?mode=english" className={`inline-flex min-h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full font-semibold text-primary-foreground ${compact ? 'px-2.5 text-[13px]' : 'px-3.5 text-sm'} ring-1 ring-primary-foreground/35 transition-colors hover:bg-primary-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`} data-testid={`link-live-english${compact ? '-side' : ''}`}>
          <MessagesSquare className="h-4 w-4 shrink-0" /><span className="whitespace-nowrap">Spoken English</span>
        </Link>
      </div>
    </section>
  );
}

function Rail({ conversations, earlierCount, active, loading, onPick, onNew, withLive }: {
  conversations: AiConversation[]; earlierCount: number; active: string | null; loading: boolean;
  onPick: (id: string) => void; onNew: () => void; withLive?: boolean;
}) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? conversations.filter((c) => c.title.toLowerCase().includes(q)) : conversations;
  }, [conversations, query]);
  const groups = useMemo(() => {
    const out: { name: string; items: AiConversation[] }[] = [];
    for (const c of shown) {
      const name = groupOf(c.updatedAt);
      const g = out.find((x) => x.name === name);
      if (g) g.items.push(c); else out.push({ name, items: [c] });
    }
    return out;
  }, [shown]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-2 p-3">
        <Button type="button" onClick={onNew} className="h-10 w-full justify-center gap-2 rounded-xl shadow-sm" data-testid="button-new-conversation">
          <Plus className="h-4 w-4" />New conversation
        </Button>
        {conversations.length > 4 && (
          <label className="relative block">
            <span className="sr-only">Search conversations</span>
            <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search conversations"
              className="h-9 w-full rounded-lg border bg-card pl-8 pr-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="input-search-conversations" />
          </label>
        )}
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3" aria-label="Conversation history" data-testid="list-conversations">
        {loading ? <div className="space-y-2 px-1">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-xl bg-secondary" />)}</div>
          : conversations.length === 0 && !earlierCount ? <p className="px-3 py-8 text-center text-sm text-muted-foreground">Your conversations will appear here.</p>
            : shown.length === 0 && query ? <p className="px-3 py-8 text-center text-sm text-muted-foreground">No conversation matches “{query}”.</p>
              : (
                <>
                  {groups.map((g) => (
                    <div key={g.name}>
                      <p className="px-2.5 pb-1 pt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground first:pt-1">{g.name}</p>
                      <ul className="space-y-0.5">
                        {g.items.map((c) => {
                          const s = sourceOf(c);
                          const { title, tag } = display(c);
                          const on = active === c.id;
                          return (
                            <li key={c.id}>
                              <button type="button" onClick={() => onPick(c.id)} aria-current={on ? 'true' : undefined}
                                className={`relative flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-card shadow-sm ring-1 ring-border' : 'hover:bg-card/70'}`}
                                data-testid={`conversation-${c.id}`}>
                                {on && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent" />}
                                <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${s.tone}`}><s.icon className="h-3.5 w-3.5" /></span>
                                <span className="min-w-0 flex-1">
                                  <span className={`line-clamp-2 text-[13px] leading-snug ${on ? 'font-semibold text-primary' : 'font-medium text-foreground'}`}>{title}</span>
                                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{tag} · {when(c.updatedAt)}</span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                  {earlierCount > 0 && !query && (
                    <button type="button" onClick={() => onPick(EARLIER)} aria-current={active === EARLIER ? 'true' : undefined}
                      className={`mt-3 flex w-full items-center gap-2.5 rounded-xl border border-dashed px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === EARLIER ? 'border-primary/40 bg-card' : 'hover:bg-card/70'}`}
                      data-testid="conversation-earlier">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground"><BookOpen className="h-3.5 w-3.5" /></span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium">Earlier chats</span>
                        <span className="block text-[11px] text-muted-foreground">{earlierCount} {earlierCount === 1 ? 'question' : 'questions'}, kept for reading</span>
                      </span>
                    </button>
                  )}
                </>
              )}
      </nav>
      {withLive && <div className="border-t p-3"><LiveCard compact /></div>}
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
  const [frame, height] = useFillHeight();

  // The open conversation lives in the address (?c=…) so it survives a reload; with none, open the latest.
  const requested = new URLSearchParams(search).get('c');
  const list = convs.data?.conversations ?? [];
  const max = convs.data?.maxQuestions ?? 5;
  const active: string | null = requested === 'new' ? null
    : requested && (requested === EARLIER || list.some((c) => c.id === requested) || !convs.data) ? requested
      : list[0]?.id ?? null;
  const open = (id: string | null) => { setHistoryOpen(false); navigate(`/ai?c=${id ?? 'new'}`, { replace: true }); };
  const meta = list.find((c) => c.id === active);
  const firstName = user?.name.trim().split(/\s+/)[0] ?? null;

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

  const rail = (withLive: boolean) => (
    <Rail conversations={list} earlierCount={convs.data?.earlierCount ?? 0} active={active} loading={convs.isLoading}
      onPick={(id) => open(id)} onNew={() => open(null)} withLive={withLive} />
  );
  const shown = meta ? display(meta) : null;
  const src = sourceOf(meta);

  return (
    <div>
      <header className="rise mb-3 flex flex-col gap-3 md:mb-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="min-w-0">
          <p className="mb-1 hidden font-mono text-[11px] uppercase tracking-[0.2em] text-accent md:block">AI learning studio</p>
          <h1 className="font-display text-2xl font-semibold leading-tight text-primary md:text-[2.1rem]">Learn with <em className="text-accent">Adhya</em></h1>
          <p className="mt-1 hidden max-w-xl text-sm text-muted-foreground md:block [@media(max-height:780px)]:hidden">Ask in Bangla, Hindi or English. Adhya uses your learning report to pick examples and hints; her feedback never counts towards your grade.</p>
        </div>
        {user && <div className="hidden md:block lg:shrink-0"><LiveCard /></div>}
      </header>

      {isLoading ? <Skeleton className="h-[32rem] rounded-3xl bg-secondary" /> : !user ? <SignInWall what="use the AI studio" /> : (
        <div ref={frame} style={height ? { height } : undefined} className="ink-card grid min-h-[27rem] overflow-hidden lg:grid-cols-[17.5rem_minmax(0,1fr)]" data-testid="ai-studio">
          <aside className="hidden min-h-0 border-r bg-secondary/40 lg:block" aria-label="Conversations">{rail(false)}</aside>
          <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
            <SheetContent side="left" className="flex w-[86vw] max-w-sm flex-col bg-background p-0">
              <SheetHeader className="border-b px-4 py-3 text-left"><SheetTitle>Conversations</SheetTitle></SheetHeader>
              <div className="min-h-0 flex-1">{rail(true)}</div>
            </SheetContent>
          </Sheet>

          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2.5 border-b px-3 py-2.5 md:px-5">
              <Button type="button" variant="ghost" size="icon" onClick={() => setHistoryOpen(true)} className="h-9 w-9 shrink-0 lg:hidden" aria-label="Show conversations" data-testid="button-open-history">
                <PanelLeft className="h-4 w-4" />
              </Button>
              {active === null ? (
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent"><Sparkles className="h-4 w-4" /></span>
              ) : active === EARLIER ? (
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground"><BookOpen className="h-4 w-4" /></span>
              ) : (
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${src.tone}`}><src.icon className="h-4 w-4" /></span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-primary" data-testid="text-conversation-title">
                  {active === null ? 'New conversation' : active === EARLIER ? 'Earlier chats' : shown?.title ?? 'Conversation'}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {active === null ? 'Choose a way to learn below, or just ask' : active === EARLIER ? 'From before conversations' : shown ? `${shown.tag} · ${when(meta!.updatedAt)}` : ' '}
                </p>
              </div>
              {active !== null && (
                <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)} aria-label="Delete this conversation" data-testid="button-delete-conversation">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
              {active !== null && (
                <Button type="button" variant="outline" size="sm" onClick={() => open(null)} className="h-9 shrink-0 gap-1.5 rounded-full lg:hidden" aria-label="New conversation" data-testid="button-new-conversation-top">
                  <Plus className="h-4 w-4" /><span className="sr-only sm:not-sr-only">New</span>
                </Button>
              )}
            </div>

            <Chat key={active ?? 'new'} conversationId={active} source={meta?.source ?? 'studio'} max={max} firstName={firstName}
              tool={tool} onTool={setTool} lang={lang} onLang={setLang} course={course} onCourse={setCourse} enrollments={enr.data ?? []}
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

function AdhyaFace({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return size === 'lg' ? (
    <span className="relative inline-grid place-items-center">
      <span aria-hidden className="absolute h-24 w-24 rounded-full bg-accent/15 blur-xl" />
      <img src={AVATAR} alt="" className="relative h-14 w-14 rounded-full sm:h-[4.5rem] sm:w-[4.5rem] border-4 border-card object-cover shadow-md" />
    </span>
  ) : <img src={AVATAR} alt="" className="hidden h-8 w-8 shrink-0 rounded-full border border-border bg-secondary object-cover sm:block" />;
}

/**
 * One conversation: its messages, the streamed answer and the question box.
 * Re-mounted for each conversation, so scrolling and drafts start fresh.
 */
function Chat({ conversationId, source, max, firstName, tool, onTool, lang, onLang, course, onCourse, enrollments, onCreated, onNew }: {
  conversationId: string | null; source: string; max: number; firstName: string | null;
  tool: AiInputTool; onTool: (t: AiInputTool) => void; lang: AiLang; onLang: (l: AiLang) => void;
  course: string; onCourse: (c: string) => void; enrollments: Enrollment[];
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
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const list = useMemo(() => [...(data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [data]);
  const asked = list.filter((m) => m.role === 'user').length;
  const full = !readOnly && asked >= max;
  const t = TOOLS.find((x) => x.k === tool)!;
  const count = asked + (pending ? 1 : 0);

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

  const pickMode = (k: AiInputTool) => {
    const mode = TOOLS.find((x) => x.k === k)!;
    onTool(k);
    setText(mode.hint);
    requestAnimationFrame(() => { box.current?.focus(); box.current?.select(); });
  };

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

  const placeholder = pending ? 'Adhya is answering…'
    : asked ? 'Ask a follow-up…'
      : source === 'live' && list.length ? 'Ask Adhya about this report…'
        : `${t.l}: ${t.hint}`;

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className={`h-full overflow-y-auto overscroll-contain ${data ? 'animate-in fade-in duration-300' : ''}`} data-testid="ai-scroller">
          <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 md:px-8 md:py-7">
            {!isNew && msgs.isLoading ? (
              <div className="space-y-4"><Skeleton className="ml-auto h-12 w-2/3 rounded-2xl bg-secondary" /><Skeleton className="h-32 w-5/6 rounded-2xl bg-secondary" /></div>
            ) : !isNew && msgs.error ? <ErrorPanel error={msgs.error} onRetry={() => msgs.refetch()} /> : list.length === 0 && !pending ? (
              <div className="flex flex-col items-center py-1 text-center md:py-6" data-testid="ai-welcome">
                <AdhyaFace size="lg" />
                <h2 className="mt-3 font-display text-xl font-semibold text-primary md:mt-4 md:text-[1.75rem]">{firstName ? `Hi ${firstName}, what shall we work on?` : 'What shall we work on?'}</h2>
                <p className="mt-1.5 hidden max-w-md text-sm text-muted-foreground sm:block">Pick a way to learn, or just type your question. A conversation holds up to {max} questions, and each follow-up builds on the earlier answers.</p>
                <div className="mt-4 grid w-full grid-cols-2 gap-2 text-left sm:mt-6 sm:gap-2.5 lg:grid-cols-3">
                  {TOOLS.map((m) => {
                    const on = m.k === tool;
                    return (
                      <button key={m.k} type="button" onClick={() => pickMode(m.k)} aria-pressed={on}
                        className={`group flex flex-col rounded-2xl border bg-card p-3 text-left transition-all sm:p-3.5 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${on ? 'border-accent/60 ring-2 ring-accent/15' : ''}`}
                        data-testid={`button-mode-${m.k}`}>
                        <span className="flex items-center gap-2.5">
                          <span className={`grid h-8 w-8 place-items-center rounded-lg transition-colors ${on ? 'bg-accent text-accent-foreground' : 'bg-primary/10 text-primary group-hover:bg-accent/15 group-hover:text-accent'}`}><m.icon className="h-4 w-4" /></span>
                          <span className="text-sm font-semibold text-primary">{m.l}</span>
                        </span>
                        <span className="mt-2 text-xs leading-snug text-muted-foreground">{m.about}</span>
                        <span className="mt-2 hidden line-clamp-2 text-xs italic leading-snug text-foreground/70 sm:[display:-webkit-box]">“{m.hint}”</span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-5 w-full text-left md:hidden"><LiveCard compact /></div>
              </div>
            ) : list.map((m) => (
              m.role === 'user' ? (
                <div key={m.id} className={`${seen.current?.has(m.id) ? '' : 'rise '}flex justify-end`} data-testid={`msg-${m.id}`}>
                  <div className="max-w-[85%] md:max-w-[75%]">
                    <p className="mb-1 text-right text-[11px] text-muted-foreground">You · {TOOL_LABEL[m.tool] ?? m.tool}</p>
                    <div className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-[15px] leading-relaxed text-primary-foreground shadow-sm">{m.content}</div>
                  </div>
                </div>
              ) : (
                <div key={m.id} className={`${seen.current?.has(m.id) ? '' : 'rise '}flex gap-3`} data-testid={`msg-${m.id}`}>
                  <AdhyaFace />
                  <div className="min-w-0 flex-1">
                    <p className="mb-1 text-[11px] text-muted-foreground"><span className="font-semibold text-primary">Adhya</span> · {TOOL_LABEL[m.tool] ?? m.tool}</p>
                    <div className="min-w-0 rounded-2xl rounded-tl-md border bg-card px-4 py-3 shadow-sm">
                      <Md text={m.content} />
                      {readAloudSupported && <div className="mt-2.5 border-t border-border/60 pt-2"><ReadAloudButton text={m.content} testid={`button-listen-${m.id}`} /></div>}
                    </div>
                  </div>
                </div>
              )
            ))}
            {pending && (
              <>
                <div className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary/85 px-4 py-2.5 text-[15px] leading-relaxed text-primary-foreground md:max-w-[75%]">{pending}</div></div>
                <div className="flex gap-3" aria-live="polite" aria-busy="true" data-testid={live ? 'status-ai-streaming' : 'status-ai-thinking'}>
                  <AdhyaFace />
                  <div className="min-w-0 flex-1">
                    <p className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="font-semibold text-primary">Adhya</span> · {live ? 'writing' : 'thinking'}<span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /></p>
                    <div className="min-w-0 rounded-2xl rounded-tl-md border bg-card px-4 py-3 shadow-sm">
                      {live ? <Md text={live} /> : <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-accent" />Thinking it through…</span>}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
        {showLatest && (
          <button type="button" onClick={() => toBottom(true)} className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-lg backdrop-blur animate-in fade-in slide-in-from-bottom-1 hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-ai-latest">
            <ArrowDown className="h-3.5 w-3.5" />{pending ? 'New answer below' : 'Latest'}
          </button>
        )}
      </div>

      {readOnly || full ? (
        <div className="border-t bg-secondary/30 px-4 py-3.5 md:px-6" data-testid={readOnly ? 'panel-earlier' : 'panel-conversation-full'}>
          <div className="mx-auto flex max-w-3xl flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {readOnly ? 'These chats are from before conversations. They are kept for reading.'
                : <><span className="font-semibold text-foreground">This conversation is complete.</span> It has its {max} questions. Start a new one to keep going.</>}
            </p>
            <Button type="button" onClick={onNew} className="shrink-0 gap-1.5 rounded-full" data-testid="button-start-new"><Plus className="h-4 w-4" />New conversation</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={send} className="border-t bg-gradient-to-b from-card to-secondary/30 px-3 pb-3 pt-2.5 md:px-6">
          <div className="mx-auto max-w-3xl">
            <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]" role="radiogroup" aria-label="How Adhya helps">
              {TOOLS.map((x) => (
                <button key={x.k} type="button" role="radio" aria-checked={tool === x.k} onClick={() => onTool(x.k)} title={x.about} data-testid={`button-tool-${x.k}`}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tool === x.k ? 'bg-primary text-primary-foreground shadow-sm' : 'border bg-card text-muted-foreground hover:border-primary/30 hover:text-primary'}`}>
                  <x.icon className="h-3.5 w-3.5" />{x.l}
                </button>
              ))}
            </div>
            <div className="rounded-2xl border bg-card shadow-sm transition-shadow focus-within:border-primary/40 focus-within:shadow-md focus-within:ring-2 focus-within:ring-ring/30">
              <Textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} maxLength={12000} rows={2} placeholder={placeholder}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                className="max-h-48 min-h-[3.25rem] resize-none border-0 bg-transparent px-4 pt-3 text-[15px] shadow-none focus-visible:ring-0" aria-label="Your question" data-testid="input-ai-message" />
              <div className="flex items-center gap-2 px-2 pb-2">
                <Select value={course} onValueChange={onCourse}>
                  <SelectTrigger className={`h-8 w-auto min-w-0 max-w-[14rem] gap-1.5 rounded-full border-0 px-3 text-xs ${course !== 'none' ? 'bg-accent/15 text-accent' : 'bg-secondary/70'}`} aria-label="Course for context" data-testid="select-course">
                    <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><div className="hidden min-w-0 truncate sm:block"><SelectValue /></div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Any topic</SelectItem>
                    {enrollments.map((e) => <SelectItem key={e.id} value={e.course.id}>{e.course.title}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="flex shrink-0 rounded-full bg-secondary/70 p-0.5 text-xs" role="radiogroup" aria-label="Answer language">
                  {[AI_LANGS[1]!, AI_LANGS[2]!, AI_LANGS[0]!].map(({ id: l, label }) => (
                    <button key={l} type="button" onClick={() => onLang(l)} role="radio" aria-checked={lang === l} data-testid={`button-lang-${l}`}
                      className={`rounded-full px-2.5 py-1 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${lang === l ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>
                  ))}
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  <VoiceButton value={text} onChange={setText} lang={lang} disabled={!!pending} className="h-9 w-9" testid="button-voice-ai" />
                  {pending ? (
                    <Button type="button" size="icon" onClick={() => { stoppedByUser.current = true; controller.current?.abort(); }} className="h-9 w-9 shrink-0 rounded-full bg-primary hover:bg-primary/90" aria-label="Stop the answer" data-testid="button-stop-ai">
                      <Square className="h-3.5 w-3.5 fill-current" />
                    </Button>
                  ) : (
                    <Button type="submit" size="icon" disabled={!text.trim()} className="h-9 w-9 shrink-0 rounded-full bg-accent text-accent-foreground hover:bg-accent/90 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" aria-label="Send" data-testid="button-send-ai">
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <p className="mt-1.5 flex items-center gap-2 px-1 text-[11px] text-muted-foreground" data-testid="text-question-count">
              {count > 0 ? (
                <>
                  <span className="flex items-center gap-1" aria-hidden>{Array.from({ length: max }, (_, i) => <span key={i} className={`h-1.5 w-3 rounded-full ${i < count ? 'bg-accent' : 'bg-border'}`} />)}</span>
                  <span>Question {Math.min(max, count)} of {max}{asked === max - 1 && !pending ? ' · last one in this conversation' : ''}</span>
                </>
              ) : <span>Up to {max} questions per conversation</span>}
              <span className="ml-auto hidden sm:inline">Enter to send · Shift + Enter for a new line</span>
            </p>
          </div>
        </form>
      )}
    </>
  );
}
