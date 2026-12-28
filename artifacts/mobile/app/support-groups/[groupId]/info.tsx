import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Svg, { Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';
import { CalendarClock, Check, Circle, FileText, Image as ImageIcon, LockKeyhole, Mic, RefreshCw, ShieldCheck, Table2, UsersRound } from 'lucide-react-native';
import {
  getListEnrollmentsQueryKey, getListSupportGroupMessagesQueryKey, useListEnrollments, useListSupportGroupMessages,
  type Enrollment, type SupportGroup, type SupportGroupMember, type SupportGroupMessage,
} from '@workspace/api-client-react';
import { DAY, plural, shelves, shortDate } from '../../../../adhyayaan/src/components/support/format';
import { GroupAvatar } from '../../../src/components/support/Bits';
import { Panel } from '../../../src/components/dashboard/parts';
import { ManageMembers } from '../../../src/components/guide/ManageMembers';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Screen } from '../../../src/ui/Screen';
import { BackLink, ErrorPanel, Meter, Skeleton } from '../../../src/ui/bits';
import { T } from '../../../src/ui/Text';

// Port of GroupInfoPanel (components/support/group-thread.tsx). Everything is counted from the group's own
// messages, members and files, or the learner's own enrolment.
// The creating guide manages members here (ManageMembers).

function progressOf(e: Enrollment) {
  const modules = e.course.modules;
  const done = new Set(e.completedModules);
  const completed = modules.filter((m) => done.has(m.id)).length;
  return { modules, done, completed, current: modules.findIndex((m) => !done.has(m.id)), percent: modules.length ? Math.round((completed / modules.length) * 100) : 0 };
}

function Hero({ group, members, messages, enrollment }: { group: SupportGroup; members: number; messages: number; enrollment?: Enrollment }) {
  const p = enrollment?.course.modules.length ? progressOf(enrollment) : null;
  const next = group.insights.nextMeetingAt;
  return (
    <View style={s.hero}>
      <View style={s.pillLight}><T numberOfLines={1} style={s.pillText}>{group.courseTitle.toUpperCase()}</T></View>
      <T style={s.heroTitle}>{group.name}</T>
      {group.purpose ? <T variant="small" style={{ color: colors.foreground }}>{group.purpose}</T> : null}
      {p ? (
        <View style={{ gap: 6 }}>
          <View style={s.between}>
            <T style={s.tinyStrong}>Your course progress · {p.current === -1 ? 'All modules complete' : `Module ${p.current + 1} of ${p.modules.length}`}</T>
            <T style={[s.tinyStrong, { color: colors.primary }]}>{p.percent}%</T>
          </View>
          <Meter value={p.percent} tone="ledger" label="Your course progress" />
        </View>
      ) : null}
      <T style={s.tiny}>Guide: <T style={[s.tiny, { color: colors.foreground, fontFamily: fonts.bold }]}>{group.guideName}</T> · {plural(members, 'member')} · {plural(messages, 'message')}</T>
      <View style={s.heroRow}>
        <View style={s.chip}><LockKeyhole size={14} color={colors.supportMoss} /><T style={s.chipText}>Private group</T></View>
        <View style={s.chip}><CalendarClock size={14} color={colors.supportMoss} /><T style={s.chipText}>{next ? `Next meeting ${shortDate(next, true)}` : 'No meeting scheduled'}</T></View>
      </View>
    </View>
  );
}

/** Messages per day for the last 14 days, as a smooth area line. */
function ActivityChart({ activity }: { activity: number[] }) {
  const W = 320, H = 120, padX = 6, top = 12, bottom = 10;
  const max = Math.max(1, ...activity);
  const step = (W - padX * 2) / Math.max(1, activity.length - 1);
  const pts = activity.map((n, i) => [padX + i * step, top + (1 - n / max) * (H - top - bottom)] as [number, number]);
  const line = pts.map(([x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const p0 = pts[i - 2] ?? pts[i - 1]!; const p1 = pts[i - 1]!; const p3 = pts[i + 1] ?? [x, y];
    return `C${(p1[0] + (x - p0[0]) / 6).toFixed(1)},${(p1[1] + (y - p0[1]) / 6).toFixed(1)} ${(x - (p3[0] - p1[0]) / 6).toFixed(1)},${(y - (p3[1] - p1[1]) / 6).toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  }).join('');
  const day = (i: number) => new Date(Date.now() - (activity.length - 1 - i) * DAY).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (!pts.length) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Messages per day for the last ${activity.length} days: ${activity.join(', ')}`}>
      <Svg width="100%" height={130} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs><LinearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><Stop offset="0" stopColor={colors.supportMoss} stopOpacity={0.2} /><Stop offset="1" stopColor={colors.supportMoss} stopOpacity={0} /></LinearGradient></Defs>
        <Line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke={colors.border} />
        <Path d={`${line}L${pts.at(-1)![0]},${H - bottom}L${pts[0]![0]},${H - bottom}Z`} fill="url(#fill)" />
        <Path d={line} fill="none" stroke={colors.supportMoss} strokeWidth={2} strokeLinecap="round" />
      </Svg>
      <View style={s.between}><T style={s.tiny}>{day(0)}</T><T style={s.tiny}>Today</T></View>
    </View>
  );
}

function Change({ now, before }: { now: number; before: number }) {
  if (!now && !before) return null;
  if (!before) return <T style={[s.tinyStrong, { color: colors.supportMoss, fontSize: 14 }]}>New activity</T>;
  if (!now) return <T style={[s.tiny, { fontSize: 14 }]}>Quiet lately</T>;
  const pct = Math.round(((now - before) / before) * 100);
  return <T style={s.change} accessibilityLabel={`${pct}% compared with the previous 14 days`}>{pct > 0 ? '+' : ''}{pct}%</T>;
}

function Fact({ done, pending, children }: { done: boolean; pending?: boolean; children: string }) {
  const Icon = pending ? RefreshCw : done ? Check : Circle;
  const on = done || pending;
  return <View style={s.fact}><Icon size={16} color={on ? colors.supportMoss : colors.mutedForeground} /><T variant="small" style={[s.flex, on && { color: colors.foreground }]}>{children}</T></View>;
}

function Activity({ group }: { group: SupportGroup }) {
  const i = group.insights;
  const recent = i.activity.reduce((a, n) => a + n, 0);
  const files = i.files.documents + i.files.datasets + i.files.images + i.files.audio;
  return (
    <Panel title="Group activity" sub={recent ? `${plural(recent, 'message')} in the last 14 days` : 'No messages in the last 14 days'} aside={<Change now={recent} before={i.previousActivityTotal} />}>
      <ActivityChart activity={i.activity} />
      <View style={s.stats}>
        {([['Questions', i.questionCount], ['Meetings', i.meetingCount], ['Files', files]] as const).map(([l, v]) => (
          <View key={l} style={s.stat}><T style={s.tiny}>{l}</T><T style={s.statValue}>{v}</T></View>
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        <Fact done>{`Started ${shortDate(group.createdAt)} with ${group.guideName}`}</Fact>
        <Fact done={i.questionCount > 0}>{i.questionCount ? `${plural(i.questionCount, 'question')} asked` : 'No questions asked yet'}</Fact>
        <Fact done={i.meetingCount > 0} pending={!!i.nextMeetingAt}>{i.nextMeetingAt ? `Next meeting on ${shortDate(i.nextMeetingAt, true)}` : i.meetingCount ? `${plural(i.meetingCount, 'meeting')} held` : 'No meetings yet'}</Fact>
      </View>
    </Panel>
  );
}

function LearningPath({ enrollment }: { enrollment: Enrollment }) {
  const { modules, done, current, completed } = progressOf(enrollment);
  if (!modules.length) return null;
  return (
    <Panel title="Learning path" sub={`${completed} of ${plural(modules.length, 'module')} complete`}>
      {modules.map((m, i) => {
        const isDone = done.has(m.id); const isNow = i === current;
        return (
          <View key={m.id} style={s.step} accessibilityState={{ selected: isNow }}>
            <View style={[s.dot, isDone && { backgroundColor: colors.supportMoss, borderColor: colors.supportMoss }, isNow && { borderColor: colors.supportMoss }]}>
              {isDone ? <Check size={12} color={colors.white} strokeWidth={3} /> : isNow ? <View style={s.dotInner} /> : null}
            </View>
            <View style={s.flex}>
              <T style={s.tiny}>Module {i + 1}{isDone ? ' · Done' : isNow ? ' · In progress' : ''}</T>
              <T style={[s.stepTitle, isNow ? { fontFamily: fonts.bold, color: colors.primary } : !isDone && { color: colors.mutedForeground }]}>{m.title}</T>
            </View>
          </View>
        );
      })}
    </Panel>
  );
}

function Members({ group, members }: { group: SupportGroup; members: SupportGroupMember[] }) {
  const guideIsMember = members.some((m) => m.userId === group.guideId);
  const people = [...(guideIsMember ? [] : [{ userId: group.guideId, name: group.guideName, joinedAt: '' }]), ...members];
  return (
    <Panel title="Members" aside={<View style={s.count}><T style={s.tinyStrong}>{people.length}</T></View>}>
      {people.map((m) => {
        const guide = m.userId === group.guideId;
        return (
          <View key={m.userId} style={s.member}>
            <GroupAvatar id={m.userId} name={m.name} size={36} person />
            <View style={s.flex}>
              <T numberOfLines={1} style={s.memberName}>{m.name}</T>
              {m.joinedAt ? <T style={s.tiny}>Joined {shortDate(m.joinedAt)}</T> : null}
            </View>
            <View style={[s.role, guide && { backgroundColor: '#202b6f1a' }]}><T style={[s.roleText, guide && { color: colors.primary }]}>{guide ? 'Guide' : 'Member'}</T></View>
          </View>
        );
      })}
    </Panel>
  );
}

const fileIcon = (type: string) => type.startsWith('image/') ? ImageIcon : type.startsWith('audio/') ? Mic : /csv|spreadsheet|excel/.test(type) ? Table2 : FileText;

function Files({ group, messages }: { group: SupportGroup; messages: SupportGroupMessage[] }) {
  const held = shelves(group.insights.files);
  const files = messages.filter((m) => !m.deletedAt)
    .flatMap((m) => m.attachments.filter((a) => !a.encrypted && !a.contentType.startsWith('audio/')).map((a) => ({ ...a, at: m.createdAt, by: m.senderName })))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  return (
    <Panel title="Shared files" sub={held.length ? held.join(' · ') : 'No files shared yet'}>
      {files.map((f) => {
        const Icon = fileIcon(f.contentType);
        return (
          <View key={f.id} style={s.member}>
            <View style={s.fileIcon}><Icon size={16} color={colors.supportMoss} /></View>
            <View style={s.flex}><T numberOfLines={1} style={s.memberName}>{f.fileName}</T><T numberOfLines={1} style={s.tiny}>{f.by} · {shortDate(f.at)}</T></View>
          </View>
        );
      })}
    </Panel>
  );
}

export default function GroupInfo() {
  const { groupId: raw } = useLocalSearchParams<{ groupId: string }>();
  const groupId = String(raw ?? '');
  const { user } = useAuth();
  const query = useListSupportGroupMessages(groupId, { query: { enabled: !!user && !!groupId, queryKey: getListSupportGroupMessagesQueryKey(groupId) } });
  const enrollments = useListEnrollments({ query: { enabled: !!user && !user.isGuide, queryKey: getListEnrollmentsQueryKey() } });
  const data = query.data;
  const enrollment = data ? enrollments.data?.find((e) => e.course.id === data.group.courseId) : undefined;
  return (
    <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <BackLink label="Back to the chat" fallback={`/support-groups/${encodeURIComponent(groupId)}`} />
      <View><T variant="title">Group info</T>{data ? <T variant="muted">Activity, files and members of {data.group.name}</T> : null}</View>
      {query.isLoading ? <><Skeleton height={200} /><Skeleton height={260} /></>
        : query.error || !data ? <ErrorPanel error={query.error ?? new Error('This group could not be opened.')} onRetry={() => query.refetch()} />
          : <>
            <Hero group={data.group} members={data.members.length} messages={data.messages.length} enrollment={enrollment} />
            <Activity group={data.group} />
            {enrollment ? <LearningPath enrollment={enrollment} /> : null}
            <Members group={data.group} members={data.members} />
            <Files group={data.group} messages={data.messages} />
            <View style={s.privacy}>
              <ShieldCheck size={16} color={colors.supportMoss} />
              <T variant="small" style={s.flex}><T variant="small" style={{ fontFamily: fonts.bold, color: colors.primary }}>Private group. </T>Only invited members and the creating guide can read it, and only the guide can change who is in it. Files open after an access check; one-to-one mentorship messages stay separate.</T>
            </View>
            {user?.isGuide && data.group.canManageMembers ? <ManageMembers group={data.group} members={data.members} /> : (
              <View style={s.privacy}>
                <UsersRound size={16} color={colors.supportMoss} />
                <T variant="small" style={s.flex}>Only the creating guide can change the member list.</T>
              </View>
            )}
          </>}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  tiny: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  tinyStrong: { fontSize: 12, fontFamily: fonts.bold, color: colors.foreground },
  hero: { gap: space.sm, borderRadius: radius.card, borderWidth: 1, borderColor: '#346a5c26', backgroundColor: colors.supportWash, padding: space.lg },
  pillLight: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: radius.full, backgroundColor: '#ffffffcc', paddingHorizontal: space.md, paddingVertical: 3 },
  pillText: { fontSize: 11, fontFamily: fonts.bold, letterSpacing: 1.2, color: colors.supportMoss },
  heroTitle: { fontSize: 24, lineHeight: 30, fontFamily: fonts.black, color: colors.primary },
  heroRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, backgroundColor: '#ffffffd9', paddingHorizontal: space.md, paddingVertical: 6 },
  chipText: { fontSize: 12, fontFamily: fonts.bold, color: colors.supportMoss },
  change: { fontSize: 22, fontFamily: fonts.black, color: colors.primary },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, borderRadius: radius.lg, backgroundColor: colors.secondary, paddingHorizontal: space.md, paddingVertical: 10 },
  statValue: { fontSize: 20, fontFamily: fonts.black, color: colors.primary },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#6b6f8a59', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  dotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.supportMoss },
  stepTitle: { fontSize: 13, lineHeight: 18, color: colors.foreground },
  count: { borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: 8, paddingVertical: 2 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberName: { fontSize: 14, fontFamily: fonts.bold, color: colors.foreground },
  role: { borderRadius: radius.full, backgroundColor: colors.supportWash, paddingHorizontal: 8, paddingVertical: 2 },
  roleText: { fontSize: 10, fontFamily: fonts.bold, color: colors.supportMoss },
  fileIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.supportWash, alignItems: 'center', justifyContent: 'center' },
  privacy: { flexDirection: 'row', gap: 10, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: space.md },
});
