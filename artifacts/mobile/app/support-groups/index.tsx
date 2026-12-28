import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { LockKeyhole, Plus, Search, X } from 'lucide-react-native';
import { getListSupportGroupsQueryKey, useListSupportGroups, type SupportGroup } from '@workspace/api-client-react';
import { filterGroups, isActive, listTime, plural, type GroupTab } from '../../../adhyayaan/src/components/support/format';
import { GroupAvatar } from '../../src/components/support/Bits';
import { useAuth } from '../../src/lib/auth';
import { colors, fonts, radius, space } from '../../src/theme';
import { Screen } from '../../src/ui/Screen';
import { BackLink, Empty, ErrorPanel, Skeleton } from '../../src/ui/bits';
import { T } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';

// Port of GroupSidebar (components/support/group-list.tsx): on a phone the list is its own screen.

const TABS: GroupTab[] = ['all', 'unread', 'active'];

function GroupRow({ group }: { group: SupportGroup }) {
  const unread = group.unreadCount > 0;
  return (
    <Pressable onPress={() => router.push(`/support-groups/${encodeURIComponent(group.id)}` as Href)} accessibilityRole="link"
      accessibilityLabel={`${group.name}${unread ? `, ${group.unreadCount} unread` : ''}`} style={({ pressed }) => [s.item, pressed && { backgroundColor: colors.secondary }]}>
      <GroupAvatar id={group.id} name={group.name} />
      <View style={s.flex}>
        <View style={s.between}>
          <T numberOfLines={1} style={s.name}>{group.name}</T>
          <T style={[s.time, unread && { color: colors.supportMoss, fontFamily: fonts.bold }]}>{listTime(group.lastMessageAt ?? group.createdAt)}</T>
        </View>
        <View style={s.between}>
          <T numberOfLines={1} style={[s.preview, unread && { color: colors.foreground, fontFamily: fonts.bold }]}>{group.lastMessagePreview || 'No messages yet'}</T>
          {unread ? <View style={s.badge}><T style={s.badgeText}>{group.unreadCount}</T></View> : null}
        </View>
        <T numberOfLines={1} style={s.course}>{group.courseTitle}</T>
      </View>
    </Pressable>
  );
}

export default function SupportGroups() {
  const { user } = useAuth();
  const query = useListSupportGroups({ query: { enabled: !!user, queryKey: getListSupportGroupsQueryKey() } });
  const groups = query.data ?? [];
  const [tab, setTab] = useState<GroupTab>('all');
  const [search, setSearch] = useState('');
  const shown = useMemo(() => filterGroups(groups, tab, search), [groups, tab, search]);
  const counts: Record<GroupTab, number> = { all: groups.length, unread: groups.filter((g) => g.unreadCount > 0).length, active: groups.filter(isActive).length };

  return (
    <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <BackLink label="Back" fallback="/(tabs)/more" />
      <View>
        <T variant="title">Course groups</T>
        <T variant="muted">{query.isLoading ? 'Loading…' : `${plural(groups.length, 'group')} you can open`}</T>
      </View>
      {user?.isGuide ? <Button icon={Plus} onPress={() => router.push('/guide/support')} style={s.create}>Create a group</Button> : null}
      <View style={s.search}>
        <Search size={16} color={colors.mutedForeground} />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search groups or messages" placeholderTextColor={colors.mutedForeground}
          accessibilityLabel="Search course groups" style={s.searchInput} />
        {search ? <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear group search" style={s.clear}><X size={14} color={colors.mutedForeground} /></Pressable> : null}
      </View>
      <View style={s.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={[s.tab, tab === t && s.tabOn]}>
            <T style={[s.tabText, tab === t && { color: colors.supportMoss }]}>{t[0]!.toUpperCase() + t.slice(1)}{t !== 'all' && counts[t] ? ` ${counts[t]}` : ''}</T>
          </Pressable>
        ))}
      </View>
      {query.isLoading ? <View style={{ gap: space.sm }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={68} />)}</View>
        : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} />
          : !groups.length ? <Empty title="No groups yet" body="A guide will invite you to a course group when there is a shared reason to work together." />
            : shown.length ? <View style={s.list}>{shown.map((g) => <GroupRow key={g.id} group={g} />)}</View>
              : <T variant="muted" style={{ textAlign: 'center' }}>{search ? 'No groups match that search.' : tab === 'unread' ? 'You are all caught up.' : 'No groups with recent activity.'}</T>}
      <View style={s.note}>
        <LockKeyhole size={14} color={colors.mutedForeground} />
        <T variant="small" style={s.flex}>Only invited members and the guide can read a group.</T>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  create: { alignSelf: 'flex-start' },
  flex: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: space.lg },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, paddingVertical: 8 },
  clear: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: { minHeight: 36, justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: space.md },
  tabOn: { backgroundColor: colors.supportWash },
  tabText: { fontSize: 13, fontFamily: fonts.bold, color: colors.mutedForeground },
  list: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, padding: 10 },
  name: { flex: 1, fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  time: { fontSize: 11, color: colors.mutedForeground },
  preview: { flex: 1, fontSize: 13, color: colors.mutedForeground },
  course: { fontSize: 11, color: colors.mutedForeground, marginTop: 1 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.supportMoss, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { fontSize: 10, fontFamily: fonts.bold, color: colors.white },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
});
