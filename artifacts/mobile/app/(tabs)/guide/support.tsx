import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, CircleAlert, Plus, UsersRound } from 'lucide-react-native';
import {
  getGetGuideSupportReviewQueryKey, getListSupportGroupsQueryKey, useCreateGuideSupportGroup, useGetGuideSupportReview, useListSupportGroups,
  type GuideSupportLearner, type SupportGroup,
} from '@workspace/api-client-react';
import { initials, stamp } from '../../../../adhyayaan/src/components/support/format';
import { errMsg } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Field } from '../../../src/ui/Input';
import { T } from '../../../src/ui/Text';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { FilterSelect } from '../../../src/components/explore/Filters';
import { CheckRow, GuideHero, SearchBox, SectionHead } from '../../../src/components/guide/Parts';
import { Pager } from '../../../src/components/superadmin/Parts';
import { pageCount } from '../../../../adhyayaan/src/lib/paging';

// Port of GuideSupportPage in artifacts/adhyayaan/src/pages/support-groups.tsx: review course signals, then a
// guide creates a group in three steps. No one is added automatically.

const moss = colors.supportMoss;

function LearnerChoice({ learner, checked, onToggle }: { learner: GuideSupportLearner; checked: boolean; onToggle: () => void }) {
  const lc = learner.learningChecks;
  return (
    <CheckRow checked={checked} onToggle={onToggle} label={`Invite ${learner.name}`} color={moss}>
      <T style={s.name}>{learner.name}</T>
      <T variant="small" style={s.tiny}>{learner.completedPercent}% complete · {learner.expectedPercent}% expected</T>
      <T variant="small" style={s.tiny}>{learner.email} · {learner.hours} hours</T>
      <View style={s.tags}>
        {learner.pace.triggered ? <T style={[s.tag, { backgroundColor: '#fbe6e0' }]}>Pace: {Math.abs(learner.pace.deltaDays)} days behind plan</T> : null}
        {lc.count < lc.minimumChecks ? <T style={[s.tag, { backgroundColor: colors.secondary, color: colors.mutedForeground }]}>Learning checks: not enough evidence ({lc.count}/{lc.minimumChecks})</T>
          : lc.triggered ? <T style={[s.tag, { backgroundColor: colors.supportWash, color: moss }]}>Learning checks: {lc.securePercent ?? 0}% secure</T> : null}
      </View>
      {learner.reasons.length ? <T variant="small" style={s.tiny}>{learner.reasons.join(' · ')}</T> : null}
    </CheckRow>
  );
}

function GroupCard({ group }: { group: SupportGroup }) {
  return (
    <Pressable onPress={() => router.push(`/support-groups/${encodeURIComponent(group.id)}` as Href)} accessibilityRole="link" style={({ pressed }) => [s.card, pressed && { opacity: 0.9 }]}>
      <View style={s.between}>
        <View style={s.groupIcon}><UsersRound size={20} color={moss} /></View>
        <View style={s.row}>
          {group.unreadCount > 0 ? <View style={s.unread}><T style={s.unreadText}>{group.unreadCount}</T></View> : null}
          <T variant="small" style={s.tiny}>{group.memberCount} members</T>
          <ChevronRight size={16} color={colors.mutedForeground} />
        </View>
      </View>
      <T style={s.kicker}>{group.courseTitle.toUpperCase()}</T>
      <T variant="h3">{group.name}</T>
      <T numberOfLines={2} variant="small">{group.purpose}</T>
      <View style={[s.between, s.cardFoot]}>
        <T numberOfLines={1} variant="small" style={[s.tiny, s.flex]}>{group.lastMessagePreview || 'A new shared space'}</T>
        <T variant="small" style={s.tiny}>{stamp(group.lastMessageAt)}</T>
      </View>
    </Pressable>
  );
}

export default function GuideSupport() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [courseId, setCourseId] = useState('');
  // Whole learner records, so choices made on other pages stay listed in the preview.
  const [selected, setSelected] = useState<GuideSupportLearner[]>([]);
  const selectedIds = selected.map((l) => l.enrollmentId);
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [createError, setCreateError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchDraft.trim().slice(0, 120)); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [searchDraft]);
  const params = { page, ...(courseId ? { courseId } : {}), ...(search ? { search } : {}) };
  const query = useGetGuideSupportReview(params, { query: { enabled: !!user?.isGuide, queryKey: getGetGuideSupportReviewQueryKey(params), placeholderData: keepPreviousData } });
  const groups = useListSupportGroups({ query: { enabled: !!user?.isGuide, queryKey: getListSupportGroupsQueryKey() } });
  const create = useCreateGuideSupportGroup();
  const review = query.data;
  useEffect(() => { if (review?.selectedCourseId && !courseId) setCourseId(review.selectedCourseId); }, [review?.selectedCourseId, courseId]);
  const members = selected;
  const courseTitle = review?.supportedCourses.find((c) => c.id === courseId)?.title;
  const toggle = (learner: GuideSupportLearner) => setSelected((prev) => prev.some((l) => l.enrollmentId === learner.enrollmentId)
    ? prev.filter((l) => l.enrollmentId !== learner.enrollmentId) : prev.length < 20 ? [...prev, learner] : prev);
  const pager = <Pager page={page} pages={pageCount(review)} onPage={setPage} busy={query.isFetching} />;
  const searchBox = <SearchBox value={searchDraft} onChange={setSearchDraft} placeholder="Search by name or email" label="Search learners in this course" />;

  const submit = async () => {
    setCreateError(''); setNotice('');
    if (!review?.selectedCourseId || selected.length < 2 || selected.length > 20) { setCreateError('Choose a course and 2 to 20 learners. You decide who to invite.'); return; }
    if (name.trim().length < 2 || purpose.trim().length < 10) { setCreateError('Give the group a name and a purpose of at least 10 characters.'); return; }
    try {
      const chosen = review.selectedCourseId;
      const group = await create.mutateAsync({ data: { courseId: chosen, name: name.trim(), purpose: purpose.trim(), enrollmentIds: selectedIds } });
      await Promise.all([qc.invalidateQueries({ queryKey: getListSupportGroupsQueryKey() }), qc.invalidateQueries({ queryKey: [getGetGuideSupportReviewQueryKey()[0]] })]);
      setSelected([]); setName(''); setPurpose(''); setFormOpen(false); setNotice(`“${group.name}” is ready. The selected learners were invited.`);
    } catch (e) { setCreateError(errMsg(e)); }
  };
  if (!user) return null;
  const courses = [{ k: '', l: 'Choose a course' }, ...(review?.supportedCourses ?? []).map((c) => ({ k: c.id, l: c.title }))];

  return (
    <Screen onRefresh={() => { void query.refetch(); void groups.refetch(); }} refreshing={query.isRefetching || groups.isRefetching}>
      <GuideHero kicker="Guide workspace" title="A timely check-in can help."
        sub="Review course activity, then decide whether a shared group would be useful. These signals describe course activity, not a learner’s ability." />
      <View style={s.card}>
        <T variant="label">Course to review</T>
        <FilterSelect value={courseId} onChange={(v) => { setCourseId(v); setSelected([]); setPage(1); setStep(1); setCreateError(''); }} options={courses} label="Course to review" />
        <Button icon={Plus} onPress={() => { setFormOpen(!formOpen); setStep(1); }} disabled={!review?.supportedCourses.length}>{formOpen ? 'Close group form' : 'Create a group'}</Button>
      </View>
      {notice ? <View style={s.notice} accessibilityLiveRegion="polite"><Check size={16} color={moss} /><T style={[s.flex, { color: moss, fontSize: 14 }]}>{notice}</T></View> : null}

      {formOpen ? (
        <View style={s.form}>
          <View style={s.row}>
            <View style={s.groupIcon}><UsersRound size={20} color={moss} /></View>
            <View style={s.flex}><T variant="h3">Create a course group</T><T variant="small">You choose the course, every member and the shared purpose. No one is added automatically.</T></View>
          </View>
          <View style={s.steps} accessibilityLabel="Group creation steps">
            {(['Course', 'Learners', 'Details'] as const).map((label, i) => {
              const on = step === i + 1;
              return <View key={label} style={[s.step, on && { backgroundColor: colors.primary }, step > i + 1 && { backgroundColor: colors.card }]}><T style={[s.stepText, on && { color: colors.primaryForeground }, step > i + 1 && { color: moss }]}>{i + 1}. {label}</T></View>;
            })}
          </View>
          {step === 1 ? (
            <View style={s.gap}>
              <T style={s.stepTitle}>Step 1 · Confirm the course</T>
              <T variant="small" style={s.tiny}>Use the course selector above. Group members must be assigned to the same course.</T>
              <View style={s.plain}><T style={s.name}>{courseTitle || 'Choose a course above to continue'}</T></View>
            </View>
          ) : step === 2 ? (
            <View style={s.gap}>
              <View style={s.between}><T style={s.stepTitle}>Step 2 · Choose learners</T><T style={[s.tiny, { color: moss, fontFamily: fonts.bold }]}>{selected.length} selected</T></View>
              <T variant="small" style={s.tiny}>Select 2–20 learners. Review the course evidence, then make your own decision.</T>
              {searchBox}
              {review?.learners.map((l) => <LearnerChoice key={l.enrollmentId} learner={l} checked={selectedIds.includes(l.enrollmentId)} onToggle={() => toggle(l)} />)}
              {pager}
              <View style={s.plain}><T variant="small" style={s.tiny}><T style={[s.tiny, { fontFamily: fonts.bold, color: colors.primary }]}>Reading the evidence: </T>Pace compares progress with the course plan. Learning checks show recorded course work only. Fewer than {review?.learners[0]?.learningChecks.minimumChecks ?? 3} checks is insufficient evidence, not a support flag.</T></View>
            </View>
          ) : (
            <View style={s.gap}>
              <T style={s.stepTitle}>Step 3 · Give the group a name and purpose</T>
              <T variant="small" style={s.tiny}>{selected.length} learners invited · {courseTitle}</T>
              <Field label="Group name" value={name} onChangeText={setName} maxLength={100} placeholder="For example, Project planning circle" />
              <Field label="Shared purpose" value={purpose} onChangeText={setPurpose} maxLength={500} placeholder="What could the group work through together?" />
              <View style={s.plain}>
                <T style={s.stepTitle}>Confirm invited learners</T>
                {members.map((l) => (
                  <View key={l.enrollmentId} style={s.member}>
                    <View style={s.mInit}><T style={s.mInitText}>{initials(l.name)}</T></View>
                    <View style={s.flex}><T numberOfLines={1} style={s.name}>{l.name}</T><T numberOfLines={1} variant="small" style={s.tiny}>{l.email}</T></View>
                  </View>
                ))}
                <Button size="sm" variant="ghost" onPress={() => setStep(2)} style={s.left}>Edit learner selection</Button>
              </View>
            </View>
          )}
          {createError ? <T role="alert" style={s.error}>{createError}</T> : null}
          <View style={[s.between, s.formFoot]}>
            <Button variant="outline" onPress={() => { if (step === 1) { setFormOpen(false); setCreateError(''); } else setStep((step - 1) as 1 | 2); }}>{step === 1 ? 'Cancel' : 'Back'}</Button>
            {step < 3
              ? <Button style={s.shrink} disabled={step === 1 ? !courseId || query.isLoading || review?.selectedCourseId !== courseId : selected.length < 2} onPress={() => { setCreateError(''); setStep((step + 1) as 2 | 3); }}>{step === 1 ? 'Choose learners' : 'Review group details'}</Button>
              : <Button style={s.shrink} onPress={submit} loading={create.isPending} disabled={selected.length < 2 || review?.selectedCourseId !== courseId}>{create.isPending ? 'Creating group…' : 'Create group and invite'}</Button>}
          </View>
        </View>
      ) : null}

      <SectionHead kicker="Course review" title="Support signals" color={moss}
        note="A review prompt appears when one or both signals apply: pace is at least 7 days behind, or at least 3 recorded study checks are fewer than 50% secure. This is a prompt for a human check-in, not a diagnosis or fixed label." />
      {review ? <T variant="small" style={s.tiny}>{review.reviewCount ?? review.learners.filter((l) => l.needsSupportReview).length} learners marked for review</T> : null}
      {courseId && !formOpen ? searchBox : null}
      {query.isLoading ? <CardSkeletons n={3} height={120} />
        : query.isError ? <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
          : !courseId ? <View style={[s.card, s.center]}><CircleAlert size={20} color={moss} /><T style={s.name}>Choose a course to review</T><T variant="small">The course list will appear after the review loads.</T></View>
            : !review?.learners.length ? <Empty title={search ? 'No learners match this search' : 'No learners in this course view'} body={search ? 'Try a different name or email.' : 'There are no learner records to review for this course.'} />
              : [...review.learners.map((l) => (
                <View key={l.enrollmentId} style={s.card}>
                  <View style={s.row}>
                    <View style={s.mInit}><T style={s.mInitText}>{initials(l.name)}</T></View>
                    <View style={s.flex}><T style={s.name}>{l.name}</T><T variant="small" style={s.tiny}>{l.email} · {l.hours} hour pathway</T></View>
                  </View>
                  <T style={[s.signal, l.needsSupportReview ? { backgroundColor: '#fbe6e0', color: colors.foreground } : { backgroundColor: colors.supportWash, color: moss }]}>{l.needsSupportReview ? 'Review may help' : 'No current review signal'}</T>
                  <View style={s.split}>
                    <T style={s.label}>Progress against course plan</T>
                    <T variant="small">{l.completedPercent}% complete · {l.expectedPercent}% expected · {l.pace.status.replace(/_/g, ' ')}</T>
                    {l.pace.triggered ? <T variant="small" style={s.tiny}>The current pace is {Math.abs(l.pace.deltaDays)} days behind the plan threshold of {l.pace.thresholdDays} days. Ask about timing or barriers before deciding what support fits.</T> : null}
                    <T style={[s.label, { marginTop: space.sm }]}>Learning checks</T>
                    <T variant="small">{l.learningChecks.count} checks · {l.learningChecks.secureCount} secure · {l.learningChecks.nonSecureCount} still developing</T>
                    <T variant="small" style={s.tiny}>{l.learningChecks.count < l.learningChecks.minimumChecks
                      ? `Insufficient evidence: the sample is below ${l.learningChecks.minimumChecks} checks. This is not a support flag.`
                      : `${l.learningChecks.securePercent ?? 0}% secure against a ${l.learningChecks.requiredSecurePercent}% review threshold. This describes checks, not ability.`}</T>
                  </View>
                  {l.reasons.length ? <View style={s.reasons}><T variant="small" style={[s.tiny, { color: colors.foreground }]}><T style={[s.tiny, { fontFamily: fonts.bold }]}>Observed reasons: </T>{l.reasons.join(' · ')}</T></View> : null}
                </View>
              )), formOpen ? null : <View key="pager">{pager}</View>]}

      <View style={s.between}>
        <SectionHead kicker="Private spaces" title="Groups you guide" />
        <Button variant="link" size="sm" onPress={() => router.push('/support-groups')}>View all</Button>
      </View>
      {groups.isLoading ? <CardSkeletons n={2} height={140} />
        : groups.isError ? <ErrorPanel error={groups.error} onRetry={() => void groups.refetch()} />
          : !groups.data?.length ? <View style={s.plain}><T variant="small">Groups you create will appear here. A guide creates each group after reviewing the course context and choosing its members.</T></View>
            : groups.data.map((g) => <GroupCard key={g.id} group={g} />)}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  left: { alignSelf: 'flex-start' },
  gap: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  center: { alignItems: 'center' },
  tiny: { fontSize: 12, lineHeight: 17 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  kicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: moss, marginTop: space.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  tag: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  cardFoot: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space.sm, marginTop: space.sm },
  groupIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.supportWash, alignItems: 'center', justifyContent: 'center' },
  unread: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: moss, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  unreadText: { fontFamily: fonts.bold, fontSize: 10, color: colors.white },
  notice: { flexDirection: 'row', gap: 8, borderWidth: 1, borderColor: 'rgba(52,106,92,0.25)', backgroundColor: 'rgba(229,240,237,0.7)', borderRadius: radius.md, padding: space.md },
  form: { borderWidth: 1, borderColor: 'rgba(52,106,92,0.3)', backgroundColor: 'rgba(229,240,237,0.35)', borderRadius: radius.card, padding: space.lg, gap: space.md },
  steps: { flexDirection: 'row', gap: 4 },
  step: { flex: 1, borderRadius: 8, paddingVertical: 8, backgroundColor: 'rgba(253,251,247,0.6)', alignItems: 'center' },
  stepText: { fontFamily: fonts.bold, fontSize: 11, color: colors.mutedForeground },
  stepTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  plain: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, gap: space.sm },
  member: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.background, borderRadius: 8, paddingHorizontal: space.md, paddingVertical: 8 },
  mInit: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.supportWash, alignItems: 'center', justifyContent: 'center' },
  mInitText: { fontFamily: fonts.bold, fontSize: 12, color: moss },
  error: { color: colors.destructive, fontSize: 14 },
  formFoot: { borderTopWidth: 1, borderColor: 'rgba(52,106,92,0.15)', paddingTop: space.md },
  signal: { alignSelf: 'flex-start', fontFamily: fonts.bold, fontSize: 12, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  split: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space.sm, gap: 2 },
  reasons: { backgroundColor: 'rgba(238,231,216,0.45)', borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 },
});
