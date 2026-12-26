import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, ClipboardList, ExternalLink } from 'lucide-react-native';
import {
  getGetJobhuntInsightsQueryKey, getGetJobhuntJobQueryKey, getGetJobhuntJobSyllabusQueryKey, getListJobhuntApplicationsQueryKey,
  useCreateJobhuntApplication, useGetJobhuntJob, useGetJobhuntJobSyllabus, type CareerJob,
} from '@workspace/api-client-react';
import { STATUS_LABELS, dateFor, eligibilityLabel, labelFor, textOr } from '../../../../adhyayaan/src/components/jobhunt/format';
import { DeadlineChip, EligibilityChip, EmptyNotice, LifecycleChip, LoadingRows, MatchBadge, PageFrame, VerificationChip } from '../../../src/components/jobhunt/UI';
import { NoticeSyllabusView } from '../../../src/components/jobhunt/Syllabus';
import { openUrl, useStudiedTopics, useToggleSave } from '../../../src/components/jobhunt/hooks';
import { useAuth } from '../../../src/lib/auth';
import { errMsg } from '../../../src/shared';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { ErrorPanel } from '../../../src/ui/bits';
import { T } from '../../../src/ui/Text';

// Port of JobHuntJobDetail (pages/jobhunt.tsx): the aside comes first at phone width, as on the web's small screens.

const TABS = [['summary', 'Summary'], ['eligibility', 'Who can apply'], ['syllabus', 'Syllabus'], ['dates', 'Dates and links']] as const;
type Tab = typeof TABS[number][0];
const CATEGORY: Record<string, string> = { general: 'General (UR)', ews: 'EWS', obc: 'OBC', sc: 'SC', st: 'ST' };
const RESULT: Record<string, string> = { met: 'Meets', not_met: 'Does not meet', unknown: 'Add details', manual_review: 'Check the notice' };

export default function JobDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const query = useGetJobhuntJob(id, { query: { enabled: !!id, queryKey: getGetJobhuntJobQueryKey(id) } });
  const syllabus = useGetJobhuntJobSyllabus(id, { query: { enabled: !!id, queryKey: getGetJobhuntJobSyllabusQueryKey(id), refetchInterval: (q) => q.state.data?.status === 'preparing' ? 5000 : false } });
  const studied = useStudiedTopics(user?.id);
  const client = useQueryClient();
  const { toggle, pending } = useToggleSave();
  const addApplication = useCreateJobhuntApplication();
  const [tab, setTab] = useState<Tab>('summary');
  const job = query.data;
  const startTracking = async () => {
    if (!job) return;
    try {
      await addApplication.mutateAsync({ data: { jobId: job.id, status: 'interested' } });
      await Promise.all([getListJobhuntApplicationsQueryKey(), getGetJobhuntJobQueryKey(id), getGetJobhuntInsightsQueryKey()].map((queryKey) => client.invalidateQueries({ queryKey })));
    } catch (e) { Alert.alert('Could not add this notice', errMsg(e)); }
  };
  if (query.isLoading) return <PageFrame><LoadingRows count={2} /></PageFrame>;
  if (query.error) return <PageFrame><ErrorPanel error={query.error} onRetry={() => query.refetch()} /></PageFrame>;
  if (!job) return <PageFrame><EmptyNotice title="This notice could not be found" body="It may no longer be available in JobHunt." href="/jobhunt/jobs" action="Discover notices" /></PageFrame>;
  const eligibility = job.eligibility;
  const saving = pending === job.id;
  const date = job.lifecycle === 'upcoming' ? job.openDate : job.closeDate;
  const facts: [string, string][] = [['Last date', dateFor(job.closeDate)], ['Vacancies', job.vacancies?.toLocaleString('en-IN') || 'Not stated'], ['Pay', textOr(job.payRange)], ['Application fee', job.applicationFee === null ? 'See notice' : `₹${job.applicationFee}`]];

  return (
    <PageFrame onRefresh={() => { void query.refetch(); void syllabus.refetch(); }} refreshing={query.isRefetching}>
      <Pressable accessibilityRole="link" onPress={() => router.canGoBack() ? router.back() : router.replace('/jobhunt/jobs')} style={s.back} hitSlop={6}>
        <ArrowLeft size={16} color={colors.primary} /><T style={s.backText}>Back to notices</T>
      </Pressable>

      <View style={s.panel}>
        <View style={s.headPad}>
          <T style={s.authority}>{job.authority}<T style={s.muted}> · {job.state || 'All India'}</T></T>
          <T accessibilityRole="header" style={[s.h1, job.title.length > 90 && { fontSize: 20, lineHeight: 26 }]}>{job.title}</T>
          {job.department || job.sector ? <T variant="muted">{job.department || labelFor(job.sector)}</T> : null}
          <View style={s.chips}>
            {date || job.lifecycle === 'open' || job.lifecycle === 'upcoming' ? <DeadlineChip date={date} lifecycle={job.lifecycle} /> : null}
            <LifecycleChip lifecycle={job.lifecycle} />
            <EligibilityChip status={eligibility.status} />
            <VerificationChip job={job} />
          </View>
        </View>
        <View style={s.facts}>
          {facts.map(([k, v]) => <View key={k} style={s.fact}><T style={s.dt}>{k}</T><T style={s.dd}>{v}</T></View>)}
        </View>
      </View>

      <View style={[s.panel, s.pad]}>
        <T style={s.dt}>How this notice fits you</T>
        <MatchBadge match={job.match} size="lg" />
        {job.match.highlights.map((h) => <View key={h} style={s.bullet}><View style={s.dot} /><T variant="small" style={s.flex}>{h}</T></View>)}
        <T style={s.status}>{eligibilityLabel(eligibility.status)}</T>
        <View style={s.actions}>
          <Button variant={job.saved ? 'secondary' : 'default'} icon={job.saved ? BookmarkCheck : Bookmark} onPress={() => toggle(job)} disabled={saving} style={s.action}>
            {saving ? 'Saving…' : job.saved ? 'Saved' : 'Save notice'}
          </Button>
          <Button variant="outline" icon={ClipboardList} onPress={startTracking} disabled={addApplication.isPending || Boolean(job.applicationStatus)} style={s.action}>
            {job.applicationStatus ? `In tracker · ${STATUS_LABELS[job.applicationStatus] ?? labelFor(job.applicationStatus)}` : 'Track application'}
          </Button>
        </View>
        <Button variant="outline" icon={ExternalLink} onPress={() => openUrl(job.officialNoticeUrl)} label="Official notice, opens in the browser">Official notice</Button>
      </View>

      <View style={s.tabs} accessibilityRole="tablist">
        {TABS.map(([k, l]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]}>
            <T style={[s.tabText, tab === k && { color: colors.primary }]}>{l}</T>
          </Pressable>
        ))}
      </View>

      <View style={[s.panel, s.pad]}>
        {tab === 'summary' ? <>
          <T variant="h3">What the role involves</T>
          <T variant="muted">{job.description || 'Read the official notice for role details.'}</T>
          <T variant="label" style={s.mt}>Qualification</T>
          <T variant="small" style={{ color: colors.foreground }}>{job.qualificationSummary || 'Check the notice for the exact qualification wording.'}</T>
          {job.requiredSubjects.length ? <T variant="small">Required subjects: {job.requiredSubjects.join(', ')}</T> : null}
          {job.allowsPursuing ? <T variant="small" style={s.quote}>Students still completing their course may be allowed. Check the notice for the exact completion date and proof.</T> : null}
          <T style={s.note}>
            <T style={[s.note, { fontFamily: fonts.bold, color: colors.primary }]}>{job.sourceOrigin === 'official_portal' ? 'Found on an official portal' : 'Added to the reviewed catalogue'}</T>
            {job.sourceLastCheckedAt ? ` · last checked ${dateFor(job.sourceLastCheckedAt)}` : ''}.{' '}
            {job.verificationState === 'indexed' ? (job.noticeReading ? `Details were read from the official notice by AI on ${dateFor(job.noticeReading.readAt)} and are not checked by a person. ` : 'Details have not been verified. ') : ''}
            Confirm every date and requirement in the official notice before you act.
          </T>
        </> : tab === 'eligibility' ? <>
          <T variant="h3">How your details compare</T>
          <T variant="small">A guide to what the notice says, not a selection decision.</T>
          {eligibility.reasons.map((reason, i) => (
            <View key={`${reason.label}-${i}`} style={s.reason}>
              <T variant="label">{reason.label} · {RESULT[reason.result] ?? labelFor(reason.result)}</T>
              <T variant="small">{reason.detail}</T>
              {reason.sourceExcerpt ? <T style={[s.tiny, s.quote]}>{reason.sourceExcerpt}</T> : null}
            </View>
          ))}
          <WhoCanApply job={job} />
          <T style={s.tiny}>{eligibility.disclaimer}</T>
        </> : tab === 'syllabus' ? <>
          <View style={s.syllabusHead}>
            <T variant="h3" style={s.flex}>Syllabus</T>
            {job.saved ? <Button size="sm" variant="ghost" icon={ArrowRight} onPress={() => router.push('/jobhunt/syllabus' as Href)}>Combined study map</Button> : null}
          </View>
          {syllabus.isLoading ? <LoadingRows count={1} /> : syllabus.error ? <ErrorPanel error={syllabus.error} onRetry={() => syllabus.refetch()} /> : syllabus.data
            ? <NoticeSyllabusView syllabus={syllabus.data} officialNoticeUrl={job.officialNoticeUrl} studied={studied} onSave={() => toggle(job)} saving={saving} /> : null}
        </> : <>
          <T variant="h3">Dates and official links</T>
          {([['Notice published', dateFor(job.publishedAt)], ['Applications open', dateFor(job.openDate)], ['Last date', dateFor(job.closeDate)], ['Last source check', dateFor(job.sourceLastCheckedAt)], ['Selection stages', job.selectionStages.join(' → ') || 'See notice']] as const)
            .map(([k, v]) => <View key={k}><T variant="small">{k}</T><T variant="label">{v}</T></View>)}
          <Button icon={ExternalLink} onPress={() => openUrl(job.officialNoticeUrl)}>Official notice</Button>
          {job.applicationUrl ? <Button variant="secondary" icon={ExternalLink} onPress={() => openUrl(job.applicationUrl!)}>Official application page</Button> : null}
        </>}
      </View>
    </PageFrame>
  );
}

/** The notice's rules on who may apply, as read from it. */
function WhoCanApply({ job }: { job: CareerJob }) {
  const r = job.rules;
  if (!r.read) return null;
  const cats = ['general', 'ews', 'obc', 'sc', 'st'] as const;
  const vac = cats.filter((c) => r.vacanciesByCategory[c] != null);
  const ages = cats.filter((c) => r.maximumAgeByCategory[c] != null);
  const relax = ([['PwBD', r.ageRelaxation.pwbd], ['Ex-servicemen', r.ageRelaxation.exServiceman], ['Government employees', r.ageRelaxation.governmentEmployee], ['Women', r.ageRelaxation.women]] as const).filter(([, y]) => y);
  const feeNames: Record<string, string> = { female: 'women', sc: 'SC', st: 'ST', pwbd: 'PwBD', ews: 'EWS', obc: 'OBC', exServiceman: 'ex-servicemen' };
  const strong = (text: string) => <T variant="small" style={s.strong}>{text}</T>;
  const rows: [string, ReactNode][] = [];
  if (vac.length) rows.push(['Vacancies by category', vac.map((c) => `${CATEGORY[c]} ${r.vacanciesByCategory[c]}`).join(' · ')]);
  rows.push(['Who may apply', r.openToCategories.length ? strong(`Only ${r.openToCategories.map((c) => CATEGORY[c]).join(', ')} candidates`) : 'Candidates of every category']);
  if (r.pwbd) rows.push(['Persons with Benchmark Disabilities', r.pwbd === 'only' ? strong(`Only for PwBD${r.pwbdTypes.length ? ` (${r.pwbdTypes.join(', ')})` : ''}`) : r.pwbd === 'suitable' ? `Open to all; also suitable for PwBD${r.pwbdTypes.length ? ` with ${r.pwbdTypes.join(', ')}` : ''}` : 'Not identified as suitable for PwBD']);
  if (r.genders.length) rows.push(['Gender', strong(`Only ${r.genders.map((g) => g === 'female' ? 'women' : g === 'male' ? 'men' : 'transgender persons').join(', ')}`)]);
  if (r.unmarriedOnly) rows.push(['Marital status', 'Unmarried candidates only']);
  if (r.domicileState) rows.push(['Domicile', `Only domiciles of ${r.domicileState}`]);
  if (r.languages.length) rows.push(['Language', `Must know ${r.languages.join(' or ')}`]);
  if (r.experienceYears) rows.push(['Experience', `${r.experienceYears} years${r.experienceSummary ? `: ${r.experienceSummary}` : ''}`]);
  if (ages.length || relax.length) rows.push(['Upper age limit', `${ages.map((c) => `${CATEGORY[c]} ${r.maximumAgeByCategory[c]}`).join(' · ')}${relax.length ? `\nFurther relaxation: ${relax.map(([n, y]) => `${n} +${y} years`).join(', ')}` : ''}`]);
  if (r.physicalStandards) rows.push(['Physical standards', r.physicalStandards]);
  if (r.feeExempt.length) rows.push(['No application fee for', r.feeExempt.map((f) => feeNames[f] ?? f).join(', ')]);
  return (
    <View style={s.mt}>
      <T variant="label">The notice's rules</T>
      <View style={s.rules}>
        {rows.map(([k, v], i) => (
          <View key={k} style={[s.rule, i > 0 && s.ruleLine]}>
            <T variant="small">{k}</T>
            {typeof v === 'string' ? <T variant="small" style={{ color: colors.foreground }}>{v}</T> : v}
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  mt: { marginTop: space.md },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, alignSelf: 'flex-start' },
  backText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden' },
  pad: { padding: space.lg, gap: space.sm },
  headPad: { padding: space.lg, gap: 6 },
  authority: { fontFamily: fonts.bold, fontSize: 14, color: colors.accent },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.mutedForeground },
  h1: { fontFamily: fonts.black, fontSize: 24, lineHeight: 30, color: colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.sm },
  facts: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#efe9df59' },
  fact: { width: '50%', paddingHorizontal: space.lg, paddingVertical: space.md },
  dt: { fontSize: 12, color: colors.mutedForeground },
  dd: { fontFamily: fonts.bold, fontSize: 15, color: colors.foreground, marginTop: 2 },
  bullet: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#202b6f80', marginTop: 8 },
  status: { borderRadius: radius.md, backgroundColor: colors.secondary, paddingHorizontal: space.md, paddingVertical: space.sm, fontFamily: fonts.bold, fontSize: 14 },
  action: { flexGrow: 1, flexBasis: 150 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: radius.md, backgroundColor: colors.secondary },
  tab: { width: '49%', flexGrow: 1, minHeight: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.card },
  tabText: { fontFamily: fonts.bold, fontSize: 13, color: colors.mutedForeground },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: space.sm },
  note: { fontSize: 12, lineHeight: 18, color: colors.mutedForeground, marginTop: space.md, backgroundColor: colors.secondary, borderRadius: radius.md, padding: space.md, overflow: 'hidden' },
  reason: { gap: 2, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: space.md, marginTop: space.sm },
  tiny: { fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  syllabusHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rules: { marginTop: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg },
  rule: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 2 },
  ruleLine: { borderTopWidth: 1, borderTopColor: colors.border },
  strong: { fontFamily: fonts.bold, color: colors.primary },
});
