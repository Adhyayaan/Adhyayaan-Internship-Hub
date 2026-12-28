import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { ArrowUp, Bell, Search, Sparkles, X } from 'lucide-react-native';
import { askAi, useListNotifications, type AiMessage } from '@workspace/api-client-react';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { MarkdownBody } from '../projects/ProjectMarkdown';
import { markdownBlocks } from '../projects/markdown';

type Turn = { question: string; pending: boolean; answer?: AiMessage; error?: string };

// Top of the Today dashboard. The search bar asks Adhya here and shows the answer under it; the bell opens notifications.
export function TopBar() {
  const [query, setQuery] = useState('');
  const [turn, setTurn] = useState<Turn | null>(null);
  const inbox = useListNotifications();
  const unread = inbox.data?.unreadCount ?? 0;
  const blocks = markdownBlocks(turn?.answer?.content ?? '');

  const ask = async () => {
    const text = query.trim().slice(0, 500);
    if (!text || turn?.pending) return;
    setQuery('');
    setTurn({ question: text, pending: true });
    try {
      const answer = await askAi({ tool: 'tutor', message: text, language: 'en', source: 'adhya' });
      setTurn({ question: text, pending: false, answer });
    } catch (error) {
      setTurn({ question: text, pending: false, error: errMsg(error) });
    }
  };

  const openStudio = () => {
    const c = turn?.answer?.conversationId;
    router.push({ pathname: '/ai', params: c ? { c } : {} } as unknown as Href);
  };

  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <View style={s.search}>
          <Search size={18} color={colors.mutedForeground} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={ask}
            returnKeyType="send"
            placeholder="Ask Adhya anything"
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Ask Adhya"
            maxLength={500}
            style={s.input}
          />
          {query.trim() ? (
            <Pressable onPress={ask} accessibilityRole="button" accessibilityLabel="Ask Adhya" hitSlop={8} style={({ pressed }) => [s.send, pressed && s.pressed]}>
              <ArrowUp size={16} color={colors.primaryForeground} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => router.push('/notifications')}
          accessibilityRole="button"
          accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          style={({ pressed }) => [s.bell, pressed && s.pressed]}
        >
          <Bell size={20} color={colors.primary} />
          {unread > 0 ? (
            <View style={s.badge} accessibilityElementsHidden>
              <T style={s.badgeText}>{unread > 9 ? '9+' : unread}</T>
            </View>
          ) : null}
        </Pressable>
      </View>

      {turn ? (
        <View style={s.answer} accessibilityLiveRegion="polite">
          <View style={s.answerHead}>
            <Sparkles size={15} color={colors.accent} />
            <T style={s.answerName}>Adhya</T>
            <View style={s.flex} />
            <Pressable onPress={() => setTurn(null)} accessibilityRole="button" accessibilityLabel="Close answer" hitSlop={10}>
              <X size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <T variant="small" numberOfLines={2}>You asked: {turn.question}</T>
          {turn.pending ? (
            <View style={s.thinking}><ActivityIndicator color={colors.primary} /><T variant="small">Adhya is thinking…</T></View>
          ) : turn.error ? (
            <T style={s.error}>{turn.error}</T>
          ) : (
            <>
              <MarkdownBody blocks={blocks} />
              <Button size="sm" variant="outline" onPress={openStudio} style={s.continue}>Continue in AI studio</Button>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  search: {
    flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 6,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  input: { flex: 1, minHeight: 46, fontFamily: fonts.regular, fontSize: 15, color: colors.foreground, paddingVertical: 0 },
  send: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  bell: {
    width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
    alignItems: 'center', justifyContent: 'center',
  },
  badge: {
    position: 'absolute', top: 6, right: 6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.card,
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 12, color: colors.primaryForeground },
  answer: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: space.lg, gap: space.sm },
  answerHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  answerName: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  error: { color: colors.destructive },
  continue: { alignSelf: 'flex-start', marginTop: space.xs },
  pressed: { opacity: 0.8 },
});
