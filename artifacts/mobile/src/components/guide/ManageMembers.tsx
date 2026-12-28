import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import {
  getGetGuideSupportReviewQueryKey, getListSupportGroupMessagesQueryKey, getListSupportGroupsQueryKey, useGetGuideSupportReview,
  useUpdateGuideSupportGroupMembers, type SupportGroup, type SupportGroupMember,
} from '@workspace/api-client-react';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { CheckRow } from './Parts';

// MemberPanel in artifacts/adhyayaan/src/pages/support-groups.tsx: only the creating guide adds or removes learners.
export function ManageMembers({ group, members }: { group: SupportGroup; members: SupportGroupMember[] }) {
  const qc = useQueryClient();
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const manage = useUpdateGuideSupportGroupMembers();
  const review = useGetGuideSupportReview({ courseId: group.courseId }, { query: { enabled: group.canManageMembers, queryKey: getGetGuideSupportReviewQueryKey({ courseId: group.courseId }) } });
  const candidates = review.data?.learners.filter((l) => !members.some((m) => m.enrollmentId === l.enrollmentId)) ?? [];
  const flip = (list: string[], id: string, cap = Infinity) => list.includes(id) ? list.filter((x) => x !== id) : list.length < cap ? [...list, id] : list;
  const save = async () => {
    setError(''); setSaved(false);
    try {
      await manage.mutateAsync({ groupId: group.id, data: { ...(add.length ? { addEnrollmentIds: add } : {}), ...(remove.length ? { removeUserIds: remove } : {}) } });
      await Promise.all([qc.invalidateQueries({ queryKey: getListSupportGroupMessagesQueryKey(group.id) }), qc.invalidateQueries({ queryKey: getListSupportGroupsQueryKey() })]);
      setAdd([]); setRemove([]); setSaved(true);
    } catch (e) { setError(errMsg(e)); }
  };
  return (
    <View style={s.card}>
      <T variant="h3">Manage members</T>
      <T variant="small" style={s.tiny}>Only you, as the creating guide, can add or remove learners.</T>
      {members.map((m) => (
        <CheckRow key={m.userId} checked={remove.includes(m.userId)} onToggle={() => setRemove((c) => flip(c, m.userId))} label={`Remove ${m.name}`} color={colors.destructive}>
          <View style={s.between}><T numberOfLines={1} style={[s.flex, s.name]}>{m.name}</T><T variant="small" style={s.tiny}>Remove</T></View>
        </CheckRow>
      ))}
      <T style={s.label}>Add learners from this course</T>
      {review.isLoading ? <T variant="small" style={s.tiny}>Loading learners…</T>
        : review.isError ? <View style={s.between}><T variant="small" style={[s.tiny, { color: colors.destructive }]}>Learners could not load.</T><Button size="sm" variant="ghost" onPress={() => void review.refetch()}>Try again</Button></View>
          : candidates.length ? candidates.map((l) => (
            <CheckRow key={l.enrollmentId} checked={add.includes(l.enrollmentId)} onToggle={() => setAdd((c) => flip(c, l.enrollmentId, 20))} label={`Add ${l.name}`} color={colors.supportMoss}>
              <T numberOfLines={1} style={s.name}>{l.name}</T>
            </CheckRow>
          )) : <View style={s.plain}><T variant="small" style={s.tiny}>All assigned learners are already in this group.</T></View>}
      {error ? <T role="alert" style={s.error}>{error}</T> : null}
      {saved ? <View style={s.row} accessibilityLiveRegion="polite"><Check size={14} color={colors.supportMoss} /><T style={s.saved}>Member list updated.</T></View> : null}
      <Button variant="outline" icon={Check} onPress={save} loading={manage.isPending} disabled={(!add.length && !remove.length) || review.isLoading}>Save member changes</Button>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  tiny: { fontSize: 12, lineHeight: 17 },
  name: { fontSize: 14, fontFamily: fonts.bold, color: colors.foreground },
  label: { fontSize: 12, fontFamily: fonts.bold, color: colors.foreground, marginTop: space.sm },
  card: { borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: space.lg, gap: space.sm },
  plain: { borderRadius: radius.md, backgroundColor: colors.background, padding: space.md },
  error: { fontSize: 12, color: colors.destructive },
  saved: { fontSize: 12, fontFamily: fonts.bold, color: colors.supportMoss },
});
