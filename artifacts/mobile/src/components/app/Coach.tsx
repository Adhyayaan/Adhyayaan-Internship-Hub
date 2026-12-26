import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ArrowUp, RotateCw, Square, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { askAi, getListAiMessagesQueryKey, type AiInputTool } from '@workspace/api-client-react';
import { AI_LANGS, coachMessage, errMsg, followUp, type AiLang, type CoachMove } from '../../shared';
import { useAuth } from '../../lib/auth';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { Button } from '../../ui/Button';
import { MarkdownBody } from '../projects/ProjectMarkdown';
import { markdownBlocks } from '../projects/markdown';

// Port of components/app/coach.tsx. The prompt comes from coach-prompt.ts, shared with the website.
// shortcut: the answer arrives whole (React Native's fetch cannot read a stream) and there is no
// voice input or read-aloud; switch to the stream endpoint over XMLHttpRequest if waiting feels long.

type Turn = { q: string; a: string };

export function CoachMark({ size = 16, color = colors.accent }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Circle cx="10" cy="10" r="8.5" fill="none" stroke={color} strokeWidth="1.4" strokeDasharray="1.6 2.4" />
      <Circle cx="10" cy="10" r="4" fill="none" stroke={color} strokeWidth="1.4" />
      <Circle cx="10" cy="10" r="1.6" fill={color} />
    </Svg>
  );
}

export function CoachToggle({ open, onPress, label = 'Think it through', size = 'md' }: { open: boolean; onPress: () => void; label?: string; size?: 'sm' | 'md' }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={size === 'sm' ? 6 : 0}
      style={[s.toggle, size === 'sm' && s.toggleSm, open ? s.toggleOn : s.toggleOff]}>
      <CoachMark size={size === 'sm' ? 14 : 16} color={open ? colors.primaryForeground : colors.accent} />
      <T style={[s.toggleText, size === 'sm' && { fontSize: 12 }, { color: open ? colors.primaryForeground : colors.accent }]}>{open ? 'Hide coach' : label}</T>
    </Pressable>
  );
}

const isFull = (e: unknown) => (e as { data?: { code?: string } | null } | null)?.data?.code === 'conversation_full';
const isAbort = (e: unknown) => e instanceof Error && e.name === 'AbortError';

function Answer({ text }: { text: string }) {
  const blocks = useMemo(() => markdownBlocks(text), [text]);
  return <MarkdownBody blocks={blocks} />;
}

/** Inline coach. Sends only when the student taps; `getContext` is read at that moment so it sees unsaved input. */
export function Coach({ contextKey, contextLabel, courseId, tool = 'tutor', moves, getContext, intro, onClose }: {
  contextKey: string;
  contextLabel: string;
  courseId?: string;
  tool?: AiInputTool;
  moves: CoachMove[];
  getContext: () => string;
  intro?: string;
  onClose?: () => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id ?? null;
  const ctxRef = useRef(getContext);
  ctxRef.current = getContext;
  const controller = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const conversation = useRef<string | null>(null);
  const [lang, setLang] = useState<AiLang>('en');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [err, setErr] = useState<{ msg: string; retry: { q: string; req: string; tool: AiInputTool } } | null>(null);
  const [follow, setFollow] = useState('');

  useEffect(() => {
    seq.current++;
    controller.current?.abort();
    conversation.current = null;
    setTurns([]); setPending(null); setErr(null); setFollow('');
  }, [contextKey, uid]);
  useEffect(() => () => { seq.current++; controller.current?.abort(); }, []);

  const run = async (q: string, req: string, t: AiInputTool) => {
    if (!uid || pending) return;
    const id = ++seq.current;
    const last = turns[turns.length - 1];
    const message = coachMessage({ lang, contextLabel, context: ctxRef.current(), lastAnswer: last?.a, request: req });
    setErr(null);
    setPending(q);
    const abort = new AbortController();
    controller.current = abort;
    const ask = () => askAi({
      tool: t, message, language: lang, source: 'coach', title: q,
      ...(courseId ? { courseId } : {}),
      ...(conversation.current ? { conversationId: conversation.current } : {}),
    }, { signal: abort.signal });
    try {
      // A conversation holds five questions; the coach then carries on in a new one (the prompt already has the last answer).
      const r = await ask().catch((e: unknown) => { if (!isFull(e)) throw e; conversation.current = null; return ask(); });
      if (id !== seq.current) return;
      conversation.current = r.conversationId ?? null;
      setTurns((p) => [...p, { q, a: r.content }]);
      qc.invalidateQueries({ queryKey: getListAiMessagesQueryKey() });
    } catch (e) {
      if (id !== seq.current || isAbort(e)) return;
      setErr({ msg: errMsg(e), retry: { q, req, tool: t } });
    } finally {
      if (id === seq.current) { setPending(null); controller.current = null; }
    }
  };

  const send = () => {
    const m = follow.trim();
    if (!m || pending) return;
    setFollow('');
    void run(m, followUp(m), tool);
  };

  return (
    <View style={s.panel} accessibilityLabel={`Learning coach: ${contextLabel}`}>
      <View style={s.stripe} />
      <View style={s.head}>
        <View style={s.badge}><CoachMark color={colors.turmeric} /></View>
        <View style={s.flex}>
          <T style={s.kicker}>COACH · FORMATIVE</T>
          <T numberOfLines={1} style={s.label}>{contextLabel}</T>
        </View>
        {onClose ? (
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close coach" hitSlop={8} style={s.close}>
            <X size={18} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>
      <View style={s.langs} accessibilityRole="radiogroup" accessibilityLabel="Answer language">
        {AI_LANGS.map(({ id, label }) => (
          <Pressable key={id} onPress={() => setLang(id)} disabled={!!pending} accessibilityRole="radio" accessibilityState={{ checked: lang === id }}
            style={[s.lang, lang === id && s.langOn]}>
            <T style={[s.langText, lang === id && { color: colors.primaryForeground }]}>{label}</T>
          </Pressable>
        ))}
      </View>

      <View style={s.body}>
        {intro && turns.length === 0 && !pending ? <T style={s.muted}>{intro}</T> : null}
        <View style={s.moves}>
          {moves.map((m) => (
            <Pressable key={m.id} disabled={!!pending} onPress={() => run(m.label, m.request, m.tool ?? tool)} accessibilityRole="button"
              style={[s.move, !!pending && { opacity: 0.5 }]}>
              {m.level ? <T style={s.level}>{m.level.toUpperCase()}</T> : null}
              <T style={s.moveText}>{m.label}</T>
            </Pressable>
          ))}
        </View>

        {turns.map((t, i) => (
          <View key={i} style={s.turn}>
            <View style={s.q}><T style={s.qText}>{t.q}</T></View>
            <View style={s.a}><Answer text={t.a} /></View>
          </View>
        ))}

        {pending ? (
          <View style={s.turn} accessibilityLiveRegion="polite">
            <View style={[s.q, { opacity: 0.8 }]}><T style={s.qText}>{pending}</T></View>
            <View style={[s.a, s.row]}>
              <ActivityIndicator size="small" color={colors.accent} />
              <T style={[s.muted, s.flex]} numberOfLines={2}>Thinking about {contextLabel}</T>
              <Pressable onPress={() => controller.current?.abort()} accessibilityRole="button" style={s.stop}>
                <Square size={11} color={colors.primary} fill={colors.primary} />
                <T style={s.stopText}>Stop</T>
              </Pressable>
            </View>
          </View>
        ) : null}

        {err ? (
          <View style={s.err} accessibilityRole="alert">
            <T style={[s.errText, s.flex]}>The coach could not answer: {err.msg}</T>
            <Button size="sm" variant="outline" icon={RotateCw} onPress={() => run(err.retry.q, err.retry.req, err.retry.tool)}>Retry</Button>
          </View>
        ) : null}

        <View style={s.ask}>
          <TextInput value={follow} onChangeText={setFollow} maxLength={2000} multiline accessibilityLabel="Ask your own question"
            placeholder={turns.length ? 'Ask a follow-up in English, Bangla or Hindi' : 'Or ask your own question about this'}
            placeholderTextColor={colors.mutedForeground} style={s.input} />
          <Pressable onPress={send} disabled={!follow.trim() || !!pending} accessibilityRole="button" accessibilityLabel="Send question"
            style={[s.send, (!follow.trim() || !!pending) && { opacity: 0.5 }]}>
            <ArrowUp size={18} color={colors.accentForeground} />
          </Pressable>
        </View>
        <T style={s.note}>Formative help only. Nothing here marks progress, saves logs or changes your drafts. Conversations also appear in AI studio.</T>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  toggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 40 },
  toggleSm: { paddingHorizontal: 10, minHeight: 32 },
  toggleOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleOff: { backgroundColor: '#e5532e0d', borderColor: '#e5532e66' },
  toggleText: { fontFamily: fonts.bold, fontSize: 14 },
  panel: { borderRadius: radius.lg, borderWidth: 1, borderColor: '#202b6f26', backgroundColor: '#f4f5fb', overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.accent },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingLeft: space.lg + 4, paddingRight: space.md },
  badge: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.8, color: colors.accent },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  close: { padding: 6 },
  langs: { flexDirection: 'row', alignSelf: 'flex-start', marginLeft: space.lg + 4, padding: 2, borderRadius: 999, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  lang: { paddingHorizontal: 12, minHeight: 32, justifyContent: 'center', borderRadius: 999 },
  langOn: { backgroundColor: colors.primary },
  langText: { fontSize: 13, color: colors.mutedForeground },
  body: { gap: space.md, padding: space.lg, paddingLeft: space.lg + 4 },
  muted: { fontSize: 14, lineHeight: 20, color: colors.mutedForeground },
  moves: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  move: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 44 },
  level: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1, color: '#202b6fb3', backgroundColor: '#202b6f14', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  moveText: { fontSize: 14, color: colors.foreground },
  turn: { gap: space.sm },
  q: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: colors.primary, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: space.md, paddingVertical: 6 },
  qText: { fontSize: 14, color: colors.primaryForeground },
  a: { backgroundColor: colors.card, borderRadius: 16, borderTopLeftRadius: 4, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, minHeight: 32 },
  stopText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  err: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#c7232e1a', borderRadius: radius.md, padding: space.md },
  errText: { fontSize: 14, color: colors.destructive },
  ask: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderWidth: 1, borderColor: colors.input, borderRadius: radius.md, backgroundColor: colors.card, paddingHorizontal: space.md, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 15, color: colors.foreground },
  send: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
});
