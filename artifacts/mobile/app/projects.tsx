import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Check, FileText, UploadCloud, type LucideIcon } from 'lucide-react-native';
import { keepPreviousData } from '@tanstack/react-query';
import {
  getListEnrollmentsQueryKey, getListStudentProjectAssignmentsPageQueryKey, useListEnrollments, useListStudentProjectAssignmentsPage,
} from '@workspace/api-client-react';
import { Screen } from '../src/ui/Screen';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { T } from '../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel, PageHeader } from '../src/ui/bits';
import { useAuth } from '../src/lib/auth';
import { isPathwaySubmitted, projectStages, submissionRows } from '../src/shared';
import { colors, fonts, radius, space } from '../src/theme';
import { AssignedProjectCard, ProjectCard } from '../src/components/projects/Cards';
import { SubmissionsList } from '../src/components/projects/Submissions';
import { ProjectStages } from '../src/components/projects/Visuals';
import { Pager } from '../src/components/superadmin/Parts';
import { pageCount } from '../../adhyayaan/src/lib/paging';

type Tab = 'work' | 'submissions';

function TabButton({ id, active, label, count, Icon, onPress }: { id: Tab; active: Tab; label: string; count: number; Icon: LucideIcon; onPress: (t: Tab) => void }) {
  const on = id === active;
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onPress(id)} style={[s.tab, on && s.tabOn]}>
      <Icon size={16} color={on ? colors.primary : colors.mutedForeground} />
      <T numberOfLines={1} style={[s.tabText, on && { color: colors.primary }]}>{label}</T>
      <View style={s.count}><T style={s.countText}>{count}</T></View>
    </Pressable>
  );
}

// Port of pages/projects.tsx.
export default function Projects() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('work');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const student = !!user && !user.isGuide && !user.isAdmin;
  const q = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  // Guide projects come a page at a time: open briefs in "Project work", submitted ones in "Project submissions".
  const [openPage, setOpenPage] = useState(1);
  const [donePage, setDonePage] = useState(1);
  const openQ = useListStudentProjectAssignmentsPage({ page: openPage, state: 'open' }, { query: {
    enabled: student, queryKey: getListStudentProjectAssignmentsPageQueryKey({ page: openPage, state: 'open' }), placeholderData: keepPreviousData,
  } });
  const doneQ = useListStudentProjectAssignmentsPage({ page: donePage, state: 'submitted' }, { query: {
    enabled: student, queryKey: getListStudentProjectAssignmentsPageQueryKey({ page: donePage, state: 'submitted' }), placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.assignments.some((p) => p.latestSubmission?.evaluationStatus === 'pending') ? 12_000 : false),
  } });
  const assigned = {
    data: openQ.data && doneQ.data ? [...openQ.data.assignments, ...doneQ.data.assignments] : undefined,
    isLoading: openQ.isLoading || doneQ.isLoading,
    isRefetching: openQ.isRefetching || doneQ.isRefetching,
    error: openQ.error ?? doneQ.error,
    refetch: () => { void openQ.refetch(); void doneQ.refetch(); },
  };
  const openAssignments = openQ.data?.assignments ?? [];
  const openPathways = q.data?.filter((e) => !isPathwaySubmitted(e)) ?? [];
  // Pathway reflections (one per enrolment) sit on the first page of submissions.
  const rows = submissionRows(doneQ.data?.assignments ?? [], donePage === 1 ? q.data ?? [] : []);
  const submittedTotal = (doneQ.data?.total ?? 0) + (q.data?.filter(isPathwaySubmitted).length ?? 0);
  const workCount = (openQ.data?.total ?? 0) + openPathways.length;
  const showSubmission = (key: string) => { setActiveTab('submissions'); setOpenRow(key); };

  return (
    <Screen onRefresh={() => { q.refetch(); assigned.refetch(); }} refreshing={q.isRefetching || assigned.isRefetching}>
      <BackLink label="Back" fallback="/" />
      <PageHeader kicker="Projects" title="Show the work, then say what you learned"
        sub="Finish your project work, then see your submissions and their AI reviews in one place. AI reviews are drafts to learn from, not official grades." />
      {student && assigned.data ? <ProjectStages {...projectStages(assigned.data)} /> : null}
      {!user || q.isLoading ? <CardSkeletons n={1} height={320} /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty title="No project yet" body="Projects belong to a pathway. Enroll first, then return here." action={<Button onPress={() => router.push('/explore')}>Explore internships</Button>} />
      ) : (
        <>
          <View accessibilityRole="tablist" style={s.tabs}>
            <TabButton id="work" active={activeTab} label="Project work" count={workCount} Icon={UploadCloud} onPress={setActiveTab} />
            <TabButton id="submissions" active={activeTab} label="Submissions" count={submittedTotal} Icon={FileText} onPress={setActiveTab} />
          </View>

          {activeTab === 'work' ? (
            !assigned.isLoading && !assigned.error && workCount === 0 ? (
              <Card style={s.allDone}>
                <View style={s.row}>
                  <Check size={20} color={colors.ledger} />
                  <T variant="small" style={s.flex}><T variant="small" style={s.bold}>Everything here is submitted.</T> Files, reflections and AI reviews are in Project submissions.</T>
                </View>
                <Button variant="outline" size="sm" onPress={() => setActiveTab('submissions')}>View submissions</Button>
              </Card>
            ) : (
              <>
                <View style={s.section}>
                  <View style={s.sectionHead}>
                    <View style={s.flex}>
                      <T style={s.kicker}>ASSIGNED BY YOUR GUIDE</T>
                      <T variant="h2">Project briefs</T>
                    </View>
                    {openQ.data?.total ? <T variant="small">{openQ.data.total} to submit</T> : null}
                  </View>
                  {assigned.isLoading ? <CardSkeletons n={1} height={280} /> : assigned.error ? <ErrorPanel error={assigned.error} onRetry={() => assigned.refetch()} /> : openAssignments.length ? (
                    <>
                      {openAssignments.map((a) => <AssignedProjectCard key={a.targetId} assignment={a} onSubmitted={(id) => showSubmission(`guide:${id}`)} />)}
                      <Pager page={openPage} pages={pageCount(openQ.data)} onPage={setOpenPage} busy={openQ.isFetching} />
                    </>
                  ) : (
                    <Card style={s.row}>
                      <FileText size={20} color={colors.accent} />
                      <View style={s.flex}>
                        <T style={s.bold}>{doneQ.data?.total ? 'All guide projects are submitted' : 'No guide-assigned projects yet'}</T>
                        <T variant="small">{doneQ.data?.total ? 'You can see them, and their AI reviews, in Project submissions.' : 'When your guide assigns work, the brief and file submission form will appear here.'}</T>
                      </View>
                    </Card>
                  )}
                </View>
                {openPathways.length > 0 ? (
                  <View style={s.section}>
                    <View>
                      <T style={[s.kicker, { color: colors.mutedForeground }]}>PORTFOLIO</T>
                      <T variant="h3">Pathway reflection</T>
                    </View>
                    {openPathways.map((e) => <ProjectCard key={e.id} e={e} onSubmitted={(id) => showSubmission(`pathway:${id}`)} />)}
                  </View>
                ) : null}
              </>
            )
          ) : assigned.isLoading ? <CardSkeletons n={1} height={220} /> : assigned.error ? <ErrorPanel error={assigned.error} onRetry={() => assigned.refetch()} /> : rows.length ? (
            <>
              <SubmissionsList rows={rows} openRow={openRow} onToggle={(key) => setOpenRow((cur) => (cur === key ? null : key))} />
              <Pager page={donePage} pages={pageCount(doneQ.data)} onPage={setDonePage} busy={doneQ.isFetching} />
            </>
          ) : (
            <Empty title="No project submissions yet" body="When you submit a guide-assigned project or a pathway reflection, you can see it and its AI review here."
              action={<Button variant="outline" onPress={() => setActiveTab('work')}>Go to project work</Button>} />
          )}
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: fonts.bold, color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  tabs: { flexDirection: 'row', gap: 4, borderRadius: radius.lg, backgroundColor: '#eee7d8b3', padding: 4 },
  tab: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.md, paddingHorizontal: 6 },
  tabOn: { backgroundColor: colors.card, elevation: 1 },
  tabText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.mutedForeground },
  count: { borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: 8, paddingVertical: 1 },
  countText: { fontSize: 10, lineHeight: 14 },
  allDone: { gap: space.md },
  section: { gap: space.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  kicker: { fontFamily: fonts.mono, fontSize: 10, lineHeight: 14, letterSpacing: 1.8, color: colors.accent },
});
