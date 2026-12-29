import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp, BookOpen, Briefcase, CalendarClock, Check, ChevronDown, ChevronLeft, ClipboardCheck, Compass, GraduationCap, History, ListChecks,
  MessageCircle, MessagesSquare, Mic, Plus, Presentation, SlidersHorizontal, Sparkles, Square, Trash2, X, type LucideIcon,
} from 'lucide-react-native';
import {
  askAi, deleteAiConversation, getListAiConversationMessagesQueryKey, getListAiConversationsQueryKey, getListAiMessagesQueryKey, getListEnrollmentsQueryKey,
  useListAiConversationMessages, useListAiConversations, useListEnrollments,
  type AiConversation, type AiInputTool, type AiMessage, type Enrollment,
} from '@workspace/api-client-react';
import { useAuth } from '../src/lib/auth';
import { authHeaders, apiUrl } from '../src/lib/api';
import { MarkdownBody } from '../src/components/projects/ProjectMarkdown';
import { markdownBlocks } from '../src/components/projects/markdown';
import { Sheet } from '../src/components/games/Kit';
import { AI_LANGS, errMsg, type AiLang } from '../src/shared';
import { colors, fonts, radius, space } from '../src/theme';
import { Button } from '../src/ui/Button';
import { ErrorPanel, Skeleton } from '../src/ui/bits';
import { T } from '../src/ui/Text';

// Port of pages/ai.tsx.
// shortcut: answers arrive whole (React Native's fetch cannot read a stream), with no voice input or
// read-aloud, as in the coach; move both to the stream endpoint over XMLHttpRequest if waiting feels long.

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
const SOURCE: Record<string, { label: string; icon: LucideIcon; bg: string; fg: string }> = {
  studio: { label: 'AI studio', icon: Sparkles, bg: '#202b6f1a', fg: colors.primary },
  coach: { label: 'Coach', icon: Compass, bg: colors.secondary, fg: colors.foreground },
  adhya: { label: 'Adhya check-in', icon: MessageCircle, bg: colors.secondary, fg: colors.foreground },
  live: { label: 'Live practice', icon: Mic, bg: '#e5532e1a', fg: colors.accent },
};
const sourceOf = (c?: AiConversation) => SOURCE[c?.source ?? 'studio'] ?? SOURCE.studio!;
const isFull = (e: unknown) => (e as { data?: { code?: string } | null } | null)?.data?.code === 'conversation_full';
const isAbort = (e: unknown) => e instanceof Error && e.name === 'AbortError';

/** Live practice titles read "Live interview practice: SDE III (technical), 4 min"; show the role as the title. */
function display(c: AiConversation) {
  const m = /^Live (interview|Spoken English) practice: (.*), (\d+) min$/.exec(c.title);
  if (!m) return { title: c.title, tag: sourceOf(c).label };
  return { title: m[2]!, tag: `${m[1] === 'interview' ? 'Mock interview' : 'Spoken English'} · ${m[3]} min` };
}
const dayDiff = (iso: string) => Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
function when(iso: string) {
  const d = new Date(iso);
  const days = dayDiff(iso);
  if (days <= 0) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
const groupOf = (iso: string) => { const days = dayDiff(iso); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : 'Older'; };

function AdhyaFace({ size = 32 }: { size?: number }) {
  return <Image source={{ uri: apiUrl('/api/study-media/mentor-avatar.png'), headers: authHeaders() }} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: size > 40 ? 4 : 1, borderColor: size > 40 ? colors.card : colors.border, backgroundColor: colors.secondary }} accessibilityIgnoresInvertColors />;
}

function LiveCard() {
  return (
    <View style={s.live}>
      <View style={s.row}>
        <View style={s.liveIcon}><Mic size={16} color={colors.white} /></View>
        <View style={s.flex}>
          <T style={s.liveTitle}>Talk out loud with Adhya</T>
          <T style={s.liveSub}>Live voice practice with a feedback report</T>
        </View>
      </View>
      <View style={s.row}>
        <Pressable accessibilityRole="link" onPress={() => router.push('/ai/live?mode=interview' as Href)} style={[s.livePill, s.livePillSolid]}>
          <Briefcase size={16} color={colors.primary} /><T style={s.livePillSolidText}>Mock interview</T>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => router.push('/ai/live?mode=english' as Href)} style={s.livePill}>
          <MessagesSquare size={16} color={colors.white} /><T style={s.livePillText}>Spoken English</T>
        </Pressable>
      </View>
    </View>
  );
}

function Rail({ conversations, earlierCount, active, loading, onPick, onNew }: {
  conversations: AiConversation[]; earlierCount: number; active: string | null; loading: boolean; onPick: (id: string) => void; onNew: () => void;
}) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = q ? conversations.filter((c) => c.title.toLowerCase().includes(q)) : conversations;
    const out: { name: string; items: AiConversation[] }[] = [];
    for (const c of shown) {
      const name = groupOf(c.updatedAt);
      const g = out.find((x) => x.name === name);
      if (g) g.items.push(c); else out.push({ name, items: [c] });
    }
    return out;
  }, [conversations, query]);

  return (
    <View style={s.rail}>
      <Button icon={Plus} onPress={onNew}>New conversation</Button>
      {conversations.length > 4 ? (
        <TextInput value={query} onChangeText={setQuery} placeholder="Search conversations" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Search conversations" style={s.search} />
      ) : null}
      {loading ? <Skeleton height={48} /> : conversations.length === 0 && !earlierCount ? <T variant="small" style={s.center}>Your conversations will appear here.</T>
        : groups.length === 0 && query ? <T variant="small" style={s.center}>No conversation matches “{query}”.</T> : (
          <>
            {groups.map((g) => (
              <View key={g.name} style={s.group}>
                <T style={s.groupName}>{g.name}</T>
                {g.items.map((c) => {
                  const src = sourceOf(c);
                  const { title, tag } = display(c);
                  const on = active === c.id;
                  return (
                    <Pressable key={c.id} onPress={() => onPick(c.id)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.conv, on && s.convOn]}>
                      <View style={[s.srcIcon, { backgroundColor: src.bg }]}><src.icon size={14} color={src.fg} /></View>
                      <View style={s.flex}>
                        <T numberOfLines={2} style={[s.convTitle, on && { color: colors.primary, fontFamily: fonts.bold }]}>{title}</T>
                        <T numberOfLines={1} style={s.convTag}>{tag} · {when(c.updatedAt)}</T>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            {earlierCount > 0 && !query ? (
              <Pressable onPress={() => onPick(EARLIER)} accessibilityRole="button" style={[s.conv, s.earlier, active === EARLIER && s.convOn]}>
                <View style={[s.srcIcon, { backgroundColor: colors.secondary }]}><BookOpen size={14} color={colors.mutedForeground} /></View>
                <View style={s.flex}>
                  <T style={s.convTitle}>Earlier chats</T>
                  <T style={s.convTag}>{earlierCount} {earlierCount === 1 ? 'question' : 'questions'}, kept for reading</T>
                </View>
              </Pressable>
            ) : null}
          </>
        )}
      <LiveCard />
    </View>
  );
}

export default function AiStudio() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ c?: string }>();
  const convs = useListAiConversations({ query: { enabled: !!user, queryKey: getListAiConversationsQueryKey() } });
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const qc = useQueryClient();
  const [tool, setTool] = useState<AiInputTool>('tutor');
  const [lang, setLang] = useState<AiLang>('bn');
  const [course, setCourse] = useState('none');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [requested, setRequested] = useState<string | null>(params.c ?? 'new');

  // Landing here opens a new conversation; a link with ?c= opens that one (an unknown id falls back to the latest).
  const list = convs.data?.conversations ?? [];
  const max = convs.data?.maxQuestions ?? 5;
  const active: string | null = requested === 'new' ? null
    : requested && (requested === EARLIER || list.some((c) => c.id === requested) || !convs.data) ? requested
      : list[0]?.id ?? null;
  const open = (id: string | null) => { setHistoryOpen(false); setRequested(id ?? 'new'); };
  const meta = list.find((c) => c.id === active);
  const firstName = user?.name.trim().split(/\s+/)[0] ?? null;
  const shown = meta ? display(meta) : null;

  const remove = async () => {
    if (!active) return;
    try {
      await deleteAiConversation(active);
      const next = list.find((c) => c.id !== active)?.id ?? null;
      qc.setQueryData(getListAiConversationsQueryKey(), (old: typeof convs.data) => old && (active === EARLIER ? { ...old, earlierCount: 0 } : { ...old, conversations: old.conversations.filter((c) => c.id !== active) }));
      void qc.invalidateQueries({ queryKey: getListAiConversationsQueryKey() });
      void qc.invalidateQueries({ queryKey: getListAiMessagesQueryKey() });
      open(next);
    } catch (e) { Alert.alert('Could not delete', errMsg(e)); }
  };
  const confirmDelete = () => Alert.alert('Delete this conversation?', 'Its questions and answers are removed for good. This cannot be undone.', [
    { text: 'Keep it', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void remove() },
  ]);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <KeyboardAvoidingView style={s.flex} behavior="padding">
        {/* One compact bar (the web's page title and conversation bar together), so the chat gets the room. */}
        <View style={s.bar}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" accessibilityLabel="Back" hitSlop={4} style={s.iconBtn}>
            <ChevronLeft size={22} color={colors.foreground} />
          </Pressable>
          <View style={s.flex}>
            <T numberOfLines={1} style={s.barKicker}>AI STUDIO{shown && shown.tag !== SOURCE.studio!.label ? ` · ${shown.tag.toUpperCase()}` : ''}</T>
            <T numberOfLines={1} style={s.barTitle} accessibilityRole="header">
              {active === null ? 'Learn with Adhya' : active === EARLIER ? 'Earlier chats' : shown?.title ?? 'Conversation'}
            </T>
          </View>
          <Pressable onPress={() => setHistoryOpen(true)} accessibilityRole="button" accessibilityLabel="Your conversations" hitSlop={4} style={s.iconBtn}>
            <History size={20} color={colors.foreground} />
          </Pressable>
          {active !== null ? (
            <>
              <Pressable onPress={confirmDelete} accessibilityRole="button" accessibilityLabel="Delete this conversation" hitSlop={4} style={s.iconBtn}><Trash2 size={19} color={colors.mutedForeground} /></Pressable>
              <Pressable onPress={() => open(null)} accessibilityRole="button" accessibilityLabel="New conversation" hitSlop={4} style={[s.iconBtn, s.newBtn]}><Plus size={20} color={colors.white} /></Pressable>
            </>
          ) : null}
        </View>

        {!user ? null : (
          <Chat key={active ?? 'new'} conversationId={active} source={meta?.source ?? 'studio'} max={max} firstName={firstName}
            tool={tool} onTool={setTool} lang={lang} onLang={setLang} course={course} onCourse={setCourse} enrollments={enr.data ?? []}
            onCreated={(c) => {
              qc.setQueryData(getListAiConversationsQueryKey(), (old: typeof convs.data) => old && (old.conversations.some((x) => x.id === c.id) ? old : { ...old, conversations: [c, ...old.conversations] }));
              open(c.id);
            }} onNew={() => open(null)} />
        )}

        <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)}>
          <View style={s.row}>
            <T variant="h3" style={s.flex}>Conversations</T>
            <Pressable onPress={() => setHistoryOpen(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><X size={20} color={colors.mutedForeground} /></Pressable>
          </View>
          <Rail conversations={list} earlierCount={convs.data?.earlierCount ?? 0} active={active} loading={convs.isLoading} onPick={(id) => open(id)} onNew={() => open(null)} />
        </Sheet>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Answer({ text }: { text: string }) {
  const blocks = useMemo(() => markdownBlocks(text), [text]);
  return <MarkdownBody blocks={blocks} />;
}

/** One conversation: its messages, the pending answer and the question box. Re-mounted for each conversation. */
function Chat({ conversationId, source, max, firstName, tool, onTool, lang, onLang, course, onCourse, enrollments, onCreated, onNew }: {
  conversationId: string | null; source: string; max: number; firstName: string | null;
  tool: AiInputTool; onTool: (t: AiInputTool) => void; lang: AiLang; onLang: (l: AiLang) => void;
  course: string; onCourse: (c: string) => void; enrollments: Enrollment[];
  onCreated: (c: AiConversation) => void; onNew: () => void;
}) {
  const qc = useQueryClient();
  const isNew = conversationId === null;
  const readOnly = conversationId === EARLIER;
  const msgs = useListAiConversationMessages(conversationId ?? '', { query: { enabled: !isNew, queryKey: getListAiConversationMessagesQueryKey(conversationId ?? '') } });
  const data: AiMessage[] | undefined = isNew ? [] : msgs.data;
  // The search bar on Today opens here with its question already typed (?q=), ready to send.
  const seed = useLocalSearchParams<{ q?: string }>().q;
  const [text, setText] = useState(typeof seed === 'string' ? seed : '');
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const stoppedByUser = useRef(false);
  const box = useRef<TextInputInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  // Follow new content while the student is at the bottom; never pull them away from older messages.
  const atBottom = useRef(true);
  useEffect(() => () => controller.current?.abort(), []);
  const list = useMemo(() => [...(data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [data]);
  const asked = list.filter((m) => m.role === 'user').length;
  const full = !readOnly && asked >= max;
  const t = TOOLS.find((x) => x.k === tool)!;
  const count = asked + (pending ? 1 : 0);

  const pickMode = (k: AiInputTool) => {
    onTool(k);
    setText(TOOLS.find((x) => x.k === k)!.hint);
    box.current?.focus();
  };

  const send = async () => {
    const m = text.trim();
    if (!m || pending || full || readOnly) return;
    setPending(m); setText(''); setNotice(null);
    atBottom.current = true;
    const abort = new AbortController();
    controller.current = abort;
    stoppedByUser.current = false;
    try {
      const answer = await askAi({
        tool, message: m, language: lang, source: 'studio',
        ...(course !== 'none' ? { courseId: course } : {}),
        ...(conversationId ? { conversationId } : {}),
      }, { signal: abort.signal });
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
      await qc.invalidateQueries({ queryKey: getListAiConversationMessagesQueryKey(conversationId ?? '') });
    } catch (e) {
      if (isAbort(e)) { if (stoppedByUser.current) setNotice('Answer stopped. Your question is back in the box.'); }
      else if (isFull(e)) { setNotice('This conversation is complete. Start a new conversation to keep going. Your question is back in the box.'); void qc.invalidateQueries({ queryKey: getListAiConversationMessagesQueryKey(conversationId ?? '') }); }
      else setNotice(`The studio could not answer. ${errMsg(e)}`);
      setText(m);
    } finally { setPending(null); controller.current = null; }
  };

  const placeholder = pending ? 'Adhya is answering…'
    : asked ? 'Ask a follow-up…'
      : source === 'live' && list.length ? 'Ask Adhya about this report…'
        : t.hint;
  const courseOptions = [{ k: 'none', l: 'Any topic' }, ...enrollments.map((e) => ({ k: e.course.id, l: e.course.title }))];
  const langs = [AI_LANGS[1]!, AI_LANGS[2]!, AI_LANGS[0]!];
  const langLabel = AI_LANGS.find((l) => l.id === lang)?.label ?? lang;
  const courseLabel = courseOptions.find((c) => c.k === course)?.l ?? 'Any topic';
  const empty = list.length === 0 && !pending;
  // Follow the newest message only once there is a conversation; the welcome starts at its greeting.
  const follow = () => { if (atBottom.current && !empty) requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: false })); };

  return (
    <>
      {/* When the keyboard opens the list gets shorter: stay on the newest message. */}
      <ScrollView ref={scroller} onLayout={follow} style={s.flex} contentContainerStyle={s.msgs} keyboardShouldPersistTaps="handled"
        scrollEventThrottle={100}
        onScroll={(e) => { const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent; atBottom.current = c.height - o.y - l.height < 96; }}
        onContentSizeChange={follow}>
        {!isNew && msgs.isLoading ? <><Skeleton height={48} /><Skeleton height={128} /></>
          : !isNew && msgs.error ? <ErrorPanel error={msgs.error} onRetry={() => msgs.refetch()} />
            : empty ? (
              <View style={s.welcome}>
                <View style={s.greet}>
                  <AdhyaFace size={56} />
                  <View style={s.flex}>
                    <T variant="h3">{firstName ? `Hi ${firstName}, what shall we work on?` : 'What shall we work on?'}</T>
                    <T variant="small">Pick a way to learn, or just type your question below.</T>
                  </View>
                </View>
                <View style={s.modes} accessibilityRole="radiogroup" accessibilityLabel="How Adhya helps">
                  {TOOLS.map((m, i) => {
                    const on = m.k === tool;
                    return (
                      <Pressable key={m.k} onPress={() => pickMode(m.k)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityHint={m.about}
                        style={({ pressed }) => [s.mode, i > 0 && s.modeRule, pressed && s.pressed]}>
                        <View style={[s.modeIcon, on && s.modeIconOn]}><m.icon size={18} color={on ? colors.white : colors.primary} /></View>
                        <View style={s.flex}>
                          <T style={[s.modeTitle, on && { color: colors.accent }]}>{m.l}</T>
                          <T variant="small">{m.about}</T>
                        </View>
                        {on ? <Check size={18} color={colors.accent} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
                <T variant="small" style={s.center}>A conversation holds up to {max} questions; each follow-up builds on the earlier answers.</T>
                <LiveCard />
              </View>
            ) : list.map((m) => (m.role === 'user' ? (
              <View key={m.id} style={s.userWrap}>
                <T style={[s.meta, { textAlign: 'right' }]}>You · {TOOL_LABEL[m.tool] ?? m.tool}</T>
                <View style={s.userBubble}><T style={s.userText}>{m.content}</T></View>
              </View>
            ) : (
              <View key={m.id} style={s.aiWrap}>
                <View style={s.aiHead}><AdhyaFace size={24} /><T style={s.meta}><T style={s.metaName}>Adhya</T> · {TOOL_LABEL[m.tool] ?? m.tool}</T></View>
                <View style={s.aiBubble}><Answer text={m.content} /></View>
              </View>
            )))}
        {pending ? (
          <>
            <View style={s.userWrap}><View style={[s.userBubble, { opacity: 0.85 }]}><T style={s.userText}>{pending}</T></View></View>
            <View style={s.aiWrap} accessibilityLiveRegion="polite">
              <View style={s.aiHead}><AdhyaFace size={24} /><T style={s.meta}><T style={s.metaName}>Adhya</T> · thinking</T></View>
              <View style={[s.aiBubble, s.row]}><ActivityIndicator size="small" color={colors.accent} /><T variant="small">Thinking it through…</T></View>
            </View>
          </>
        ) : null}
      </ScrollView>

      {readOnly || full ? (
        <View style={s.footer}>
          <T variant="small">{readOnly ? 'These chats are from before conversations. They are kept for reading.' : `This conversation is complete. It has its ${max} questions. Start a new one to keep going.`}</T>
          <Button icon={Plus} onPress={onNew}>New conversation</Button>
        </View>
      ) : (
        <View style={s.footer}>
          {notice ? <T accessibilityLiveRegion="polite" style={s.notice}>{notice}</T> : null}
          <View style={s.box}>
            <TextInput ref={box} value={text} onChangeText={setText} maxLength={12000} multiline placeholder={placeholder} placeholderTextColor={colors.mutedForeground}
              accessibilityLabel="Your question" style={s.input} editable={!pending} />
            {pending ? (
              <Pressable onPress={() => { stoppedByUser.current = true; controller.current?.abort(); }} accessibilityRole="button" accessibilityLabel="Stop the answer" style={[s.send, { backgroundColor: colors.primary }]}>
                <Square size={14} color={colors.white} fill={colors.white} />
              </Pressable>
            ) : (
              <Pressable onPress={() => void send()} disabled={!text.trim()} accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: !text.trim() }} style={[s.send, { backgroundColor: text.trim() ? colors.accent : colors.muted }]}>
                <ArrowUp size={18} color={text.trim() ? colors.white : colors.mutedForeground} />
              </Pressable>
            )}
          </View>
          <View style={s.optRow}>
            <Pressable onPress={() => setSettingsOpen(true)} accessibilityRole="button" accessibilityLabel={`Answer settings: ${t.l}, ${langLabel}, ${courseLabel}`} hitSlop={6} style={s.opts}>
              <SlidersHorizontal size={14} color={colors.primary} />
              <T numberOfLines={1} style={s.optsText}>{t.l} · {langLabel}{course !== 'none' ? ` · ${courseLabel}` : ''}</T>
              <ChevronDown size={14} color={colors.mutedForeground} />
            </Pressable>
            <View style={s.count} accessibilityLabel={count > 0 ? `Question ${Math.min(max, count)} of ${max}` : `Up to ${max} questions`}>
              <View style={s.pips}>{Array.from({ length: max }, (_, i) => <View key={i} style={[s.pip, { backgroundColor: i < count ? colors.accent : colors.border }]} />)}</View>
              <T style={s.convTag}>{Math.min(max, count)}/{max}</T>
            </View>
          </View>
          {asked === max - 1 && !pending ? <T style={s.convTag}>Last question in this conversation.</T> : null}
        </View>
      )}

      {/* The answer settings live in one sheet, so the composer stays a single clear box. */}
      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <View style={s.row}>
          <T variant="h3" style={s.flex}>Answer settings</T>
          <Pressable onPress={() => setSettingsOpen(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><X size={20} color={colors.mutedForeground} /></Pressable>
        </View>
        <T style={s.sheetLabel}>HOW ADHYA HELPS</T>
        <View accessibilityRole="radiogroup">
          {TOOLS.map((x) => (
            <Pressable key={x.k} onPress={() => onTool(x.k)} accessibilityRole="radio" accessibilityState={{ checked: tool === x.k }} style={({ pressed }) => [s.choice, pressed && s.pressed]}>
              <x.icon size={18} color={tool === x.k ? colors.accent : colors.primary} />
              <View style={s.flex}><T style={[s.choiceText, tool === x.k && { color: colors.accent }]}>{x.l}</T><T variant="small">{x.about}</T></View>
              {tool === x.k ? <Check size={18} color={colors.accent} /> : null}
            </Pressable>
          ))}
        </View>
        <T style={s.sheetLabel}>ANSWER LANGUAGE</T>
        <View style={s.langs} accessibilityRole="radiogroup" accessibilityLabel="Answer language">
          {langs.map(({ id: l, label }) => (
            <Pressable key={l} onPress={() => onLang(l)} accessibilityRole="radio" accessibilityState={{ checked: lang === l }} style={[s.lang, lang === l && s.langOn]}>
              <T style={[s.langText, lang === l && { color: colors.primary }]}>{label}</T>
            </Pressable>
          ))}
        </View>
        <T style={s.sheetLabel}>COURSE FOR CONTEXT</T>
        <View accessibilityRole="radiogroup">
          {courseOptions.map((c) => (
            <Pressable key={c.k} onPress={() => onCourse(c.k)} accessibilityRole="radio" accessibilityState={{ checked: course === c.k }} style={({ pressed }) => [s.choice, pressed && s.pressed]}>
              <T style={[s.choiceText, s.flex, course === c.k && { color: colors.accent }]}>{c.l}</T>
              {course === c.k ? <Check size={18} color={colors.accent} /> : null}
            </Pressable>
          ))}
        </View>
        <Button onPress={() => setSettingsOpen(false)}>Done</Button>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  center: { textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: space.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.background },
  barKicker: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.4, color: colors.accent },
  barTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  newBtn: { width: 40, height: 40, backgroundColor: colors.primary, marginLeft: 2 },
  pressed: { backgroundColor: colors.muted },
  srcIcon: { width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  msgs: { padding: space.lg, gap: space.xl },
  welcome: { gap: space.lg },
  greet: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  modes: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden' },
  mode: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 64 },
  modeRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  modeIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: '#202b6f14', alignItems: 'center', justifyContent: 'center' },
  modeIconOn: { backgroundColor: colors.accent },
  modeTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  userWrap: { alignSelf: 'flex-end', maxWidth: '85%' },
  userBubble: { backgroundColor: colors.primary, borderRadius: 16, borderBottomRightRadius: 6, paddingHorizontal: space.lg, paddingVertical: 10 },
  userText: { color: colors.primaryForeground, fontSize: 15, lineHeight: 23 },
  aiWrap: { gap: 6 },
  aiHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  aiBubble: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 16, borderTopLeftRadius: 6, paddingHorizontal: space.lg, paddingVertical: space.md },
  meta: { fontSize: 12, color: colors.mutedForeground, marginBottom: 4 },
  metaName: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  footer: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.sm, gap: 6 },
  notice: { fontSize: 13, color: colors.foreground, backgroundColor: colors.secondary, borderRadius: radius.sm, padding: space.sm },
  box: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 24, backgroundColor: colors.card, paddingLeft: space.lg, paddingRight: 6, paddingVertical: 6 },
  input: { flex: 1, minHeight: 40, maxHeight: 140, paddingTop: 10, paddingBottom: 10, fontSize: 15, fontFamily: fonts.regular, color: colors.foreground, textAlignVertical: 'top' },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: 4 },
  opts: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  optsText: { flexShrink: 1, fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pips: { flexDirection: 'row', gap: 3 },
  pip: { width: 10, height: 5, borderRadius: 3 },
  sheetLabel: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.6, color: colors.mutedForeground, marginTop: space.sm },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingVertical: space.sm, paddingHorizontal: 4, borderRadius: radius.md },
  choiceText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  langs: { flexDirection: 'row', borderRadius: radius.full, backgroundColor: '#eee7dab3', padding: 3 },
  lang: { flex: 1, minHeight: 40, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  langOn: { backgroundColor: colors.card },
  langText: { fontSize: 14, fontFamily: fonts.bold, color: colors.mutedForeground },
  convTag: { fontSize: 11, color: colors.mutedForeground },
  rail: { gap: space.md },
  search: { height: 40, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: space.md, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.card },
  group: { gap: 2 },
  groupName: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.8, textTransform: 'uppercase', color: colors.mutedForeground, paddingHorizontal: 10, paddingVertical: 4 },
  conv: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: space.sm },
  convOn: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, borderLeftColor: colors.accent },
  convTitle: { fontSize: 13, lineHeight: 18, color: colors.foreground },
  earlier: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  live: { backgroundColor: colors.primary, borderRadius: 16, padding: 14, gap: space.md, alignSelf: 'stretch' },
  liveIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  liveTitle: { color: colors.white, fontFamily: fonts.bold, fontSize: 14 },
  liveSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  livePill: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.full, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  livePillSolid: { backgroundColor: colors.white, borderColor: colors.white },
  livePillText: { color: colors.white, fontFamily: fonts.bold, fontSize: 13 },
  livePillSolidText: { color: colors.primary, fontFamily: fonts.bold, fontSize: 13 },
});
