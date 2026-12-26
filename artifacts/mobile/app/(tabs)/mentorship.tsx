import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { LockKeyhole, MessageCircle, Search, ShieldCheck, X } from 'lucide-react-native';
import { getListMentorshipThreadsQueryKey, useListMentorshipThreads, type MentorshipThread } from '@workspace/api-client-react';
import { initials, shortWhen } from '../../../adhyayaan/src/lib/mentorship-format';
import { useMentorshipPreviews } from '../../../adhyayaan/src/lib/mentorship-previews';
import { useAuth } from '../../src/lib/auth';
import { colors, fonts, radius, space } from '../../src/theme';
import { Screen } from '../../src/ui/Screen';
import { ErrorPanel, Skeleton } from '../../src/ui/bits';
import { T } from '../../src/ui/Text';

// Port of MentorshipListPage and ThreadList (pages/mentorship.tsx). On a phone the list is its own screen.
// shortcut: the browser-notification switch is left out (it is a browser alert); add it with push notifications.

function ThreadRow({ thread, preview, isGuide }: { thread: MentorshipThread; preview: string; isGuide: boolean }) {
  const name = isGuide ? thread.studentName : thread.guideName || 'Guide assignment pending';
  const unread = thread.unreadCount > 0;
  return (
    <Pressable onPress={() => router.push(`/mentorship/${encodeURIComponent(thread.enrollmentId)}` as Href)} accessibilityRole="link"
      accessibilityLabel={`${name}, ${thread.courseTitle}${unread ? `, ${thread.unreadCount} unread` : ''}`} style={({ pressed }) => [s.item, pressed && { backgroundColor: colors.secondary }]}>
      <View>
        <View style={s.avatar}><T style={s.avatarText}>{initials(name)}</T></View>
        {thread.canSend ? <View style={s.dot} accessibilityLabel="Guide assigned" /> : null}
      </View>
      <View style={s.flex}>
        <View style={s.between}>
          <T numberOfLines={1} style={[s.name, unread && { fontFamily: fonts.black }]}>{name}</T>
          {thread.lastMessageAt ? <T style={[s.time, unread && { color: colors.ledger, fontFamily: fonts.bold }]}>{shortWhen(thread.lastMessageAt)}</T> : null}
        </View>
        <T numberOfLines={1} style={s.course}>{thread.courseTitle} · {thread.hours} h</T>
        <View style={s.between}>
          <T numberOfLines={1} style={[s.preview, unread && { color: colors.foreground, fontFamily: fonts.bold }]}>{preview}</T>
          {unread ? <View style={s.badge}><T style={s.badgeText}>{thread.unreadCount}</T></View> : null}
        </View>
      </View>
    </Pressable>
  );
}

export default function Mentorship() {
  const { user } = useAuth();
  const q = useListMentorshipThreads({ query: { enabled: !!user, queryKey: getListMentorshipThreadsQueryKey() } });
  const messagePreview = useMentorshipPreviews(user?.id, q.data);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const isGuide = !!user?.isGuide;
  const threads = q.data ?? [];
  const unreadThreads = threads.filter((t) => t.unreadCount > 0).length;
  const stats = [
    { label: isGuide ? 'Learners' : 'Conversations', value: threads.length },
    { label: 'Unread messages', value: threads.reduce((sum, t) => sum + t.unreadCount, 0) },
    { label: isGuide ? 'Not started yet' : 'Waiting to start', value: threads.filter((t) => !t.lastMessageAt).length },
  ];
  const term = search.trim().toLowerCase();
  const shown = threads.map((thread) => ({ thread, preview: messagePreview(thread) })).filter(({ thread, preview }) =>
    (filter === 'all' || thread.unreadCount > 0) && (!term || [thread.studentName, thread.guideName, thread.courseTitle, preview].join(' ').toLowerCase().includes(term)));

  return (
    <Screen onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <View style={s.hero}>
        <View style={s.pill}><LockKeyhole size={13} color={colors.primaryForeground} /><T style={s.pillText}>Private one-to-one guidance</T></View>
        <T style={s.heroTitle}>Mentorship</T>
        <T style={s.heroSub}>{isGuide
          ? 'Guide each learner through their project. Share feedback and files, ask questions, and run Google Meet sessions.'
          : 'Talk through your project with your guide, share files, and work through questions together.'}</T>
        <View style={s.stats}>
          {stats.map((st) => (
            <View key={st.label} style={s.stat}>
              <T numberOfLines={1} style={s.statLabel}>{st.label}</T>
              <T style={s.statValue}>{q.isLoading ? '–' : st.value}</T>
            </View>
          ))}
        </View>
        <View style={s.stripe}><View style={{ flex: 3, backgroundColor: colors.accent }} /><View style={{ flex: 2, backgroundColor: colors.turmeric }} /><View style={{ flex: 2, backgroundColor: colors.ledger }} /></View>
      </View>

      <View style={s.list}>
        <View style={s.between}>
          <T variant="h3">{isGuide ? 'Learners' : 'Your guide'}</T>
          {q.data ? <View style={s.count}><T style={s.countText}>{threads.length}</T></View> : null}
        </View>
        <View style={s.search}>
          <Search size={16} color={colors.mutedForeground} />
          <TextInput value={search} onChangeText={setSearch} placeholder={isGuide ? 'Search learners or pathways' : 'Search pathways'} placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Search conversations" style={s.searchInput} />
          {search ? <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear conversation search" style={s.clear}><X size={14} color={colors.mutedForeground} /></Pressable> : null}
        </View>
        {threads.length ? (
          <View style={s.tabs} accessibilityRole="tablist">
            {(['all', 'unread'] as const).map((v) => (
              <Pressable key={v} onPress={() => setFilter(v)} accessibilityRole="tab" accessibilityState={{ selected: filter === v }} style={[s.tab, filter === v && s.tabOn]}>
                <T style={[s.tabText, filter === v && { color: colors.primaryForeground }]}>{v === 'all' ? 'All' : `Unread${unreadThreads ? ` · ${unreadThreads}` : ''}`}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {q.isLoading ? <View style={{ gap: space.sm }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={76} />)}</View>
          : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
            : !threads.length ? (
              <View style={s.empty}>
                <MessageCircle size={24} color={colors.ledger} />
                <T variant="label">No conversations yet</T>
                <T variant="small" style={{ textAlign: 'center' }}>{isGuide ? 'Learner pathways assigned to you will appear here.' : 'Your guide space appears here when you join an internship pathway.'}</T>
              </View>
            ) : shown.length ? shown.map(({ thread, preview }) => <ThreadRow key={thread.enrollmentId} thread={thread} preview={preview} isGuide={isGuide} />)
              : <T variant="muted" style={{ textAlign: 'center', paddingVertical: space.xl }}>{search ? `No conversations match “${search}”.` : 'No unread conversations.'}</T>}
      </View>
      <View style={s.note}>
        <ShieldCheck size={14} color={colors.ledger} />
        <T variant="small" style={s.flex}>Only the learner and the currently assigned guide can read a one-to-one conversation.</T>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  hero: { borderRadius: radius.card, backgroundColor: colors.primary, padding: space.xl, paddingBottom: space.xl + 4, gap: space.sm, overflow: 'hidden' },
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, backgroundColor: '#ffffff1a', paddingHorizontal: space.md, paddingVertical: 4 },
  pillText: { fontSize: 12, fontFamily: fonts.bold, color: colors.primaryForeground },
  heroTitle: { fontSize: 30, lineHeight: 36, fontFamily: fonts.black, color: colors.primaryForeground },
  heroSub: { fontSize: 14, lineHeight: 21, color: '#ffffffcc' },
  stats: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  stat: { flex: 1, minWidth: 0, borderRadius: radius.lg, backgroundColor: '#ffffff1a', padding: space.md },
  statLabel: { fontSize: 11, color: '#ffffffbf' },
  statValue: { fontSize: 22, fontFamily: fonts.black, color: colors.primaryForeground },
  stripe: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, flexDirection: 'row' },
  list: { borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: space.md, gap: space.md },
  count: { borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: 10, paddingVertical: 2 },
  countText: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: space.lg },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, paddingVertical: 8 },
  clear: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: { minHeight: 36, justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: space.md },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, padding: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.turmeric, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 14, fontFamily: fonts.bold, color: colors.primary },
  dot: { position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.ledger },
  name: { flex: 1, fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  time: { fontSize: 11, color: colors.mutedForeground },
  course: { fontSize: 12, color: colors.mutedForeground },
  preview: { flex: 1, fontSize: 13, color: colors.mutedForeground },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { fontSize: 10, fontFamily: fonts.bold, color: colors.accentForeground },
  empty: { alignItems: 'center', gap: 6, paddingVertical: space.xl, paddingHorizontal: space.md },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
});
