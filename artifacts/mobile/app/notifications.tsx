import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Check, CheckCheck, Clock3, Mail } from 'lucide-react-native';
import {
  getGetNotificationPreferencesQueryKey, getListNotificationsQueryKey, useGetNotificationPreferences, useListNotifications,
  useMarkAllNotificationsRead, useMarkNotificationRead, useUpdateNotificationPreferences,
} from '@workspace/api-client-react';
import { useAuth } from '../src/lib/auth';
import { errMsg } from '../src/shared';
import { colors, fonts, radius, space, touch } from '../src/theme';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../src/ui/bits';
import { Screen } from '../src/ui/Screen';
import { T } from '../src/ui/Text';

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

// Port of pages/notifications.tsx. The browser-alert switch has no meaning in the app, and the
// superadmin announcement form arrives with the superadmin screens (phase 6).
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
  const refresh = () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  const reset = () => { setError(''); setMessage(''); };

  const readOne = (id: string, then?: () => void) => markRead.mutate({ id }, {
    onSuccess: () => { then?.(); void refresh(); },
    onError: (e) => setError(errMsg(e)),
  });

  const learner = user && !user.isGuide && !user.isAdmin && !user.isSuperadmin;

  return (
    <Screen onRefresh={() => void inbox.refetch()} refreshing={inbox.isRefetching}>
      <BackLink label="Menu" fallback="/more" />
      <View style={s.hero}>
        <View style={s.heroKicker}><Bell size={16} color="rgba(255,255,255,0.75)" /><T style={s.heroKickerText}>Your workspace, in the loop</T></View>
        <T accessibilityRole="header" style={s.heroTitle}>Notifications</T>
        <T style={s.heroLead}>Important updates about your learning, projects and people supporting your progress.</T>
        <View style={s.count}>
          <View style={s.countIcon}><BellRing size={20} color={colors.white} /></View>
          <View>
            <T style={s.countNum}>{inbox.data?.unreadCount ?? '—'}</T>
            <T style={s.countLabel}>unread updates</T>
          </View>
        </View>
      </View>

      <View style={s.sectionHead}>
        <View style={s.flex}>
          <T variant="kicker">Your activity</T>
          <T variant="h2" accessibilityRole="header">Recent updates</T>
        </View>
        <Button
          variant="outline" size="sm" icon={CheckCheck}
          disabled={!inbox.data?.unreadCount || markAll.isPending}
          onPress={() => { reset(); markAll.mutate(undefined, {
            onSuccess: (r) => { setMessage(r.updatedCount ? `${r.updatedCount} updates marked as read.` : 'You are all caught up.'); void refresh(); },
            onError: (e) => setError(errMsg(e)),
          }); }}
        >{markAll.isPending ? 'Updating…' : 'Mark all as read'}</Button>
      </View>

      {error ? <T accessibilityRole="alert" style={[s.banner, s.bad]}>{error}</T> : null}
      {message ? <T accessibilityLiveRegion="polite" style={[s.banner, s.good]}>{message}</T> : null}

      {inbox.isLoading ? <CardSkeletons n={3} height={96} /> : inbox.isError ? <ErrorPanel error={inbox.error} onRetry={() => void inbox.refetch()} /> : inbox.data?.items.length ? (
        <View style={s.list}>
          {inbox.data.items.map((item) => {
            const unread = !item.readAt;
            const content = (
              <View style={s.itemBody}>
                <View style={[s.dot, unread ? s.dotUnread : null]}>
                  {unread ? <BellRing size={18} color={colors.accent} /> : <Check size={18} color={colors.mutedForeground} />}
                </View>
                <View style={s.flex}>
                  <View style={s.titleRow}>
                    <T variant="label">{item.title}</T>
                    {unread ? <T style={s.unread}>Unread</T> : null}
                  </View>
                  <T variant="small">{item.body}</T>
                  <View style={s.time}><Clock3 size={13} color={colors.mutedForeground} /><T style={s.timeText}>{relativeTime(item.createdAt)}</T></View>
                </View>
              </View>
            );
            return (
              <View key={item.id} style={[s.item, unread ? s.itemUnread : null]}>
                {item.href ? (
                  <Pressable
                    style={s.flex}
                    accessibilityRole="link"
                    accessibilityLabel={`${item.title}${unread ? ', unread' : ''}. Open update`}
                    onPress={() => { if (unread) readOne(item.id); router.push(item.href as Href); }}
                  >{content}</Pressable>
                ) : <View style={s.flex}>{content}</View>}
                {unread ? (
                  <Pressable
                    accessibilityRole="button" accessibilityLabel={`Mark ${item.title} as read`}
                    disabled={markRead.isPending} hitSlop={4} style={s.check}
                    onPress={() => { reset(); readOne(item.id, () => setMessage('Update marked as read.')); }}
                  ><Check size={16} color={colors.mutedForeground} /></Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Empty title="Nothing new for now" body="Updates about your study books, project work and guidance will appear here when they are ready." />
      )}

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
  hero: { backgroundColor: colors.primary, borderRadius: 24, padding: space.xl, gap: space.sm },
  heroKicker: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  heroKickerText: { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.bold, fontSize: 14 },
  heroTitle: { color: colors.white, fontFamily: fonts.black, fontSize: 30 },
  heroLead: { color: 'rgba(255,255,255,0.8)', fontSize: 14, lineHeight: 22 },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.md, alignSelf: 'flex-start', marginTop: space.sm, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: space.lg, paddingVertical: space.md },
  countIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  countNum: { color: colors.white, fontFamily: fonts.bold, fontSize: 24, lineHeight: 26, fontVariant: ['tabular-nums'] },
  countLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, flexWrap: 'wrap' },
  banner: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.lg, paddingVertical: space.md, fontSize: 14 },
  bad: { borderColor: 'rgba(220,38,38,0.3)', backgroundColor: 'rgba(220,38,38,0.05)', color: colors.destructive },
  good: { borderColor: 'rgba(13,148,136,0.25)', backgroundColor: 'rgba(13,148,136,0.08)', color: colors.foreground },
  list: { gap: 10 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.md, paddingVertical: space.lg },
  itemUnread: { borderColor: 'rgba(232,93,63,0.3)' },
  itemBody: { flexDirection: 'row', gap: space.md },
  dot: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  dotUnread: { backgroundColor: 'rgba(232,93,63,0.1)' },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  unread: { color: colors.accent, backgroundColor: 'rgba(232,93,63,0.1)', borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontFamily: fonts.bold, overflow: 'hidden' },
  time: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  timeText: { fontSize: 12, color: colors.mutedForeground },
  check: { width: touch, height: touch, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pref: { gap: space.md },
  prefRow: { flexDirection: 'row', gap: space.md },
  prefIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch },
});
