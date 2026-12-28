import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Briefcase, BellRing, BookOpen, Check, CheckCheck, Clock3, Mail, Megaphone, ShieldCheck, Users, type LucideIcon } from 'lucide-react-native';
import {
  getGetNotificationPreferencesQueryKey, getListNotificationsQueryKey, useGetNotificationPreferences, useListNotifications,
  useCreateNotificationAnnouncement, useMarkAllNotificationsRead, useMarkNotificationRead, useUpdateNotificationPreferences, type Notification,
} from '@workspace/api-client-react';
import { useAuth } from '../src/lib/auth';
import { errMsg, NOTIFICATION_GROUPS, notificationGroup, type NotificationGroup } from '../src/shared';
import { colors, fonts, radius, space, touch } from '../src/theme';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { Field } from '../src/ui/Input';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../src/ui/bits';
import { Screen } from '../src/ui/Screen';
import { T } from '../src/ui/Text';

const GROUP_ICON: Record<NotificationGroup, LucideIcon> = { learning: BookOpen, community: Users, career: Briefcase, account: ShieldCheck, updates: Megaphone };
const GROUP_TONE: Record<NotificationGroup, { bg: string; fg: string }> = {
  learning: { bg: colors.ledgerSoft, fg: colors.ledger },
  community: { bg: '#e4e6f1', fg: colors.primary },
  career: { bg: 'rgba(240,169,25,0.25)', fg: colors.primary },
  account: { bg: 'rgba(232,93,63,0.12)', fg: colors.accent },
  updates: { bg: colors.muted, fg: colors.mutedForeground },
};

function relativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const minutes = Math.floor(Math.max(0, Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

type View_ = 'all' | 'unread' | NotificationGroup;

// Port of pages/notifications.tsx. Updates are grouped by the area of the app they are about (shared with the web).
// The browser-alert switch has no meaning in the app, and the superadmin announcement form stays on the website.
export default function Notifications() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const inbox = useListNotifications();
  const prefs = useGetNotificationPreferences();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const update = useUpdateNotificationPreferences();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [view, setView] = useState<View_>('all');
  const refresh = () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  const reset = () => { setError(''); setMessage(''); };

  const readOne = (id: string, then?: () => void) => markRead.mutate({ id }, {
    onSuccess: () => { then?.(); void refresh(); },
    onError: (e) => setError(errMsg(e)),
  });

  const items = inbox.data?.items ?? [];
  const unread = inbox.data?.unreadCount ?? 0;
  const matches = (i: Notification) => view === 'all' || (view === 'unread' ? !i.readAt : notificationGroup(i) === view);
  // All is one list, newest first, with each item's group as a coloured badge; other views keep a section per group.
  const flat = view === 'all';
  const sections = flat
    ? [{ key: 'updates' as NotificationGroup, label: 'All updates', hint: '', color: '', items: [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }]
    : NOTIFICATION_GROUPS
      .map((g) => ({ ...g, items: items.filter((i) => notificationGroup(i) === g.key && matches(i)) }))
      .filter((g) => g.items.length);
  const learner = user && !user.isGuide && !user.isAdmin && !user.isSuperadmin;
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annHref, setAnnHref] = useState('');
  const [annError, setAnnError] = useState('');
  const announce = useCreateNotificationAnnouncement();

  // Same rules as the website form: a 3+ character title and message, and an in-app path that starts with one slash.
  const sendAnnouncement = () => {
    const title = annTitle.trim();
    const body = annBody.trim();
    const href = annHref.trim();
    if (title.length < 3 || title.length > 120) return setAnnError('Use a title of 3 to 120 characters.');
    if (body.length < 3 || body.length > 1000) return setAnnError('Use a message of 3 to 1,000 characters.');
    if (href && (!href.startsWith('/') || href.startsWith('//') || href.includes('\\'))) return setAnnError('Enter an in-app path that begins with one slash, such as /projects.');
    reset();
    announce.mutate({ data: { title, body, ...(href ? { href } : {}) } }, {
      onSuccess: (r) => {
        setMessage(`Announcement sent to all accounts. ${r.createdCount.toLocaleString('en-IN')} notifications created.`);
        setAnnTitle(''); setAnnBody(''); setAnnHref(''); setAnnError('');
        void refresh();
      },
      onError: (e) => setAnnError(errMsg(e)),
    });
  };

  const chips: { id: View_; label: string }[] = [
    { id: 'all', label: `All ${items.length}` },
    { id: 'unread', label: `Unread ${items.filter((i) => !i.readAt).length}` },
    ...NOTIFICATION_GROUPS.filter((g) => items.some((i) => notificationGroup(i) === g.key))
      .map((g) => ({ id: g.key, label: `${g.label} ${items.filter((i) => notificationGroup(i) === g.key).length}` })),
  ];

  const renderItem = (item: Notification) => {
    const isUnread = !item.readAt;
    const group = NOTIFICATION_GROUPS.find((g) => g.key === notificationGroup(item))!;
    const content = (
      <View style={s.itemBody}>
        <View style={[s.dot, isUnread ? s.dotUnread : null]}>
          {isUnread ? <BellRing size={18} color={colors.accent} /> : <Check size={18} color={colors.mutedForeground} />}
        </View>
        <View style={s.flex}>
          <View style={s.titleRow}>
            <T variant="label" style={s.flex}>{item.title}</T>
            {flat ? <T style={[s.groupTag, { backgroundColor: `${group.color}1f`, color: group.color }]}>{group.label}</T> : null}
            {isUnread ? <T style={s.unreadTag}>Unread</T> : null}
          </View>
          <T variant="small">{item.body}</T>
          <View style={s.time}><Clock3 size={13} color={colors.mutedForeground} /><T style={s.timeText}>{relativeTime(item.createdAt)}</T></View>
        </View>
      </View>
    );
    return (
      <View key={item.id} style={[s.item, isUnread ? s.itemUnread : null]}>
        {item.href ? (
          <Pressable
            style={s.flex}
            accessibilityRole="link"
            accessibilityLabel={`${item.title}${isUnread ? ', unread' : ''}. Open update`}
            onPress={() => { if (isUnread) readOne(item.id); router.push(item.href as Href); }}
          >{content}</Pressable>
        ) : <View style={s.flex}>{content}</View>}
        {isUnread ? (
          <Pressable
            accessibilityRole="button" accessibilityLabel={`Mark ${item.title} as read`}
            disabled={markRead.isPending} hitSlop={4} style={s.check}
            onPress={() => { reset(); readOne(item.id, () => setMessage('Update marked as read.')); }}
          ><Check size={16} color={colors.mutedForeground} /></Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <Screen onRefresh={() => void inbox.refetch()} refreshing={inbox.isRefetching}>
      <BackLink label="Back" fallback="/" />
      <View style={s.head}>
        <View style={s.flex}>
          <T variant="kicker">Your activity</T>
          <T variant="h2" accessibilityRole="header">Notifications</T>
        </View>
        <View style={s.unreadPill} accessibilityLabel={`${unread} unread`}>
          <BellRing size={14} color={colors.accent} />
          <T style={s.unreadPillText}>{inbox.data ? `${unread} unread` : '…'}</T>
        </View>
      </View>

      <View style={s.toolbar}>
        <Button
          variant="outline" size="sm" icon={CheckCheck}
          disabled={!unread || markAll.isPending}
          onPress={() => { reset(); markAll.mutate(undefined, {
            onSuccess: (r) => { setMessage(r.updatedCount ? `${r.updatedCount} updates marked as read.` : 'You are all caught up.'); void refresh(); },
            onError: (e) => setError(errMsg(e)),
          }); }}
        >{markAll.isPending ? 'Updating…' : 'Mark all as read'}</Button>
      </View>

      {error ? <T accessibilityRole="alert" style={[s.banner, s.bad]}>{error}</T> : null}
      {message ? <T accessibilityLiveRegion="polite" style={[s.banner, s.good]}>{message}</T> : null}

      {inbox.isLoading ? <CardSkeletons n={3} height={96} />
        : inbox.isError ? <ErrorPanel error={inbox.error} onRetry={() => void inbox.refetch()} />
          : items.length ? (
            <View style={s.groups}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Show notifications">
                {chips.map((chip) => {
                  const on = chip.id === view;
                  return (
                    <Pressable key={chip.id} onPress={() => setView(chip.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.chip, on && s.chipOn]}>
                      <T style={[s.chipText, on && s.chipTextOn]}>{chip.label}</T>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {sections.length === 0 ? <T variant="small">Nothing in this view.</T> : null}
              {sections.map((section) => {
                const Icon = GROUP_ICON[section.key];
                const tone = GROUP_TONE[section.key];
                const unreadHere = section.items.filter((i) => !i.readAt).length;
                return (
                  <View key={section.key} style={s.section} accessibilityLabel={section.label}>
                    {flat ? null : <View style={s.sectionHead}>
                      <View style={[s.sectionIcon, { backgroundColor: tone.bg }]}><Icon size={16} color={tone.fg} /></View>
                      <View style={s.flex}>
                        <T variant="h3">{section.label}</T>
                        <T variant="small">{section.hint}</T>
                      </View>
                      <T style={s.sectionCount}>{unreadHere ? `${unreadHere} new · ` : ''}{section.items.length}</T>
                    </View>}
                    <View style={s.list}>{section.items.map(renderItem)}</View>
                  </View>
                );
              })}
            </View>
          ) : (
            <Empty title="Nothing new for now" body="Updates about your study books, project work and guidance will appear here when they are ready." />
          )}

      {user?.isSuperadmin ? (
        <Card label="Send an announcement">
          <T variant="kicker">Superadmin</T>
          <T variant="h3">Send an announcement</T>
          <T variant="muted">It goes to every account as a notification.</T>
          {annError ? <T accessibilityRole="alert" style={[s.banner, s.bad]}>{annError}</T> : null}
          <Field label="Title" value={annTitle} onChangeText={(v) => setAnnTitle(v.slice(0, 120))} />
          <Field label="Message" value={annBody} onChangeText={(v) => setAnnBody(v.slice(0, 1000))} multiline />
          <Field label="Link (optional)" hint="An in-app path, such as /projects" value={annHref} onChangeText={(v) => setAnnHref(v.slice(0, 200))} autoCapitalize="none" />
          <Button loading={announce.isPending} disabled={announce.isPending} onPress={sendAnnouncement}>Send to all accounts</Button>
        </Card>
      ) : null}
      {learner ? (
        <Card style={s.pref}>
          <View style={s.prefRow}>
            <View style={s.prefIcon}><Mail size={20} color={colors.primary} /></View>
            <View style={s.flex}>
              <T variant="h3" nativeID="log-note-email">Email me unread guide notes</T>
              <T variant="small">Once a day, around 6 pm, an email to {user.email} listing notes your guide left on your logbook that you have not read yet. Nothing is sent on days without unread notes.</T>
            </View>
          </View>
          <View style={s.switchRow}>
            <T variant="label">{prefs.data?.logNoteEmailEnabled ? 'On' : 'Off'}</T>
            <Switch
              value={prefs.data?.logNoteEmailEnabled ?? false}
              disabled={prefs.isLoading || prefs.isError || update.isPending}
              accessibilityLabel="Email me unread guide notes"
              trackColor={{ true: colors.primary, false: colors.input }} thumbColor={colors.white}
              onValueChange={(enabled) => { reset(); update.mutate({ data: { logNoteEmailEnabled: enabled } }, {
                onSuccess: (p) => { qc.setQueryData(getGetNotificationPreferencesQueryKey(), p); setMessage(`Guide-note emails turned ${enabled ? 'on' : 'off'}.`); },
                onError: (e) => setError(errMsg(e)),
              }); }}
            />
          </View>
          {prefs.isError ? <ErrorPanel error={prefs.error} onRetry={() => void prefs.refetch()} /> : null}
        </Card>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  unreadPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: 'rgba(232,93,63,0.3)', backgroundColor: 'rgba(232,93,63,0.08)' },
  unreadPillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.accent },
  toolbar: { flexDirection: 'row', justifyContent: 'flex-end' },
  banner: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.lg, paddingVertical: space.md, fontSize: 14 },
  bad: { borderColor: 'rgba(220,38,38,0.3)', backgroundColor: 'rgba(220,38,38,0.05)', color: colors.destructive },
  good: { borderColor: 'rgba(13,148,136,0.25)', backgroundColor: 'rgba(13,148,136,0.08)', color: colors.foreground },
  groups: { gap: space.lg },
  section: { gap: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sectionIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  sectionCount: { fontFamily: fonts.bold, fontSize: 12, color: colors.mutedForeground },
  chips: { gap: space.sm, paddingVertical: 2 },
  chip: { minHeight: touch, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.foreground },
  chipTextOn: { color: colors.primaryForeground },
  list: { gap: 8 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.md, paddingVertical: space.md },
  itemUnread: { borderColor: 'rgba(232,93,63,0.3)' },
  itemBody: { flexDirection: 'row', gap: space.md },
  dot: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  dotUnread: { backgroundColor: 'rgba(232,93,63,0.1)' },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  groupTag: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontFamily: fonts.bold, overflow: 'hidden' },
  unreadTag: { color: colors.accent, backgroundColor: 'rgba(232,93,63,0.1)', borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontFamily: fonts.bold, overflow: 'hidden' },
  time: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.xs },
  timeText: { fontSize: 12, color: colors.mutedForeground },
  check: { width: touch, height: touch, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pref: { gap: space.md },
  prefRow: { flexDirection: 'row', gap: space.md },
  prefIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch },
});
