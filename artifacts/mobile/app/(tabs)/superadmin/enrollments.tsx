import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BookOpenText, GraduationCap, Hourglass, Layers3, Sprout, UserRound, UserRoundX } from 'lucide-react-native';
import { useListSuperadminEnrollments, type ListSuperadminEnrollmentsFilter, type SuperadminStudentCourse } from '@workspace/api-client-react';
import { errMsg, plural } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, inkShadow, radius, space } from '../../../src/theme';
import { T } from '../../../src/ui/Text';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { Avatar, Fill, Kpi, KpiGrid } from '../../../src/components/guide/Parts';
import { AdminHero, Badge, FilterBar, ListPanel, Notice, Pager, Section } from '../../../src/components/superadmin/Parts';
import { QUIET_DAYS, lastLogText, num, quietDays, share } from '../../../src/components/superadmin/format';

// Port of SuperadminStudentsPage in artifacts/adhyayaan/src/pages/superadmin-students.tsx.
// The web's "Progress & reports" link (learner pages under /admin) is not in the app yet.

const FILTERS: { id: ListSuperadminEnrollmentsFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'unassigned', label: 'Needs a guide' },
  { id: 'quiet', label: `Quiet ${QUIET_DAYS}+ days` },
  { id: 'completed', label: 'Completed' },
];
const isFilter = (v: unknown): v is ListSuperadminEnrollmentsFilter => FILTERS.some((f) => f.id === v);

function StatusBadge({ course }: { course: SuperadminStudentCourse }) {
  if (course.status === 'completed') return <Badge text="Completed" tone="teal" />;
  const quiet = quietDays(course);
  if (quiet !== null) return <Badge text={`Quiet ${quiet} days`} tone="turmeric" icon={Hourglass} />;
  return <Badge text={course.status.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())} tone="navy" />;
}

function Bar({ label, value, detail, color }: { label: string; value: number; detail: string; color: string }) {
  return (
    <View style={s.bar}>
      <View style={s.barHead}>
        <T style={s.barLabel}>{label}</T>
        <T style={s.barValue}>{detail}</T>
      </View>
      <Fill value={value} color={color} label={`${label}: ${detail}`} />
    </View>
  );
}

function EnrolmentBlock({ course }: { course: SuperadminStudentCourse }) {
  const modules = share(course.completedModules, course.totalModules);
  const hours = Math.min(100, share(course.loggedHours, course.hours));
  const noGuide = !course.guideName && course.status !== 'completed';
  return (
    <View style={s.block}>
      <View style={s.blockHead}>
        <T style={s.blockTitle} numberOfLines={2}>{course.courseTitle}</T>
        <StatusBadge course={course} />
      </View>
      <View style={s.guide}>
        {noGuide ? <UserRoundX size={14} color={colors.accent} /> : <UserRound size={14} color={colors.mutedForeground} />}
        <T style={[s.guideText, noGuide && s.guideMissing]} numberOfLines={1}>
          {course.guideName ? `Guide: ${course.guideName}` : noGuide ? 'Waiting for a guide' : 'No guide was assigned'}
        </T>
      </View>
      <View style={s.bars}>
        <Bar label="Modules" value={modules} detail={`${course.completedModules}/${course.totalModules}`} color={colors.primary} />
        <Bar label="Practical hours" value={hours} detail={`${num(course.loggedHours)}/${course.hours} h`} color={colors.ledger} />
      </View>
      <View style={s.blockFoot}>
        <T style={s.foot} numberOfLines={1}>{lastLogText(course.lastLogDate)}</T>
        <Pressable onPress={() => router.push(`/superadmin/courses/${course.courseId}` as never)} accessibilityRole="link" accessibilityLabel={`Open ${course.courseTitle}`} hitSlop={8} style={s.linkWrap}>
          <BookOpenText size={14} color={colors.ledger} />
          <T style={s.link}>Course</T>
        </Pressable>
      </View>
    </View>
  );
}

export default function SuperadminEnrolments() {
  const { user } = useAuth();
  const param = useLocalSearchParams<{ filter?: string }>().filter;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ListSuperadminEnrollmentsFilter>(isFilter(param) ? param : 'all');
  const [page, setPage] = useState(1);
  // The overview's "Review" opens this tab on a filter; the tab stays mounted, so follow later changes too.
  useEffect(() => { if (isFilter(param)) { setFilter(param); setPage(1); } }, [param]);
  const params = { search: search || undefined, page, filter: filter === 'all' ? undefined : filter };
  const query = useListSuperadminEnrollments(params, { query: { enabled: !!user?.isSuperadmin, placeholderData: (previous) => previous } });

  const data = query.data;
  const sum = data?.summary;
  const pages = data ? Math.max(1, Math.ceil(data.matchCount / Math.max(1, data.pageSize))) : 1;
  const narrowed = !!search || filter !== 'all';

  return (
    <Screen onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <AdminHero
        kicker="Learner oversight"
        title="Student enrolments"
        sub="Each learner’s pathways, their guide and how far they have come."
        stats={sum ? [['Students', num(sum.studentCount)], ['Enrolments', num(sum.enrollmentCount)], ['Progress', `${Math.round(sum.averageModuleCompletion)}%`]] : undefined}
      />

      {query.isLoading && !sum ? <CardSkeletons n={2} height={110} />
        : sum ? (
          <KpiGrid>
            <Kpi tone="navy" icon={GraduationCap} label="Active" value={num(sum.activeCount)} detail="enrolments in progress" />
            <Kpi tone="teal" icon={Sprout} label="Completed" value={num(sum.completedCount)} detail={`${share(sum.completedCount, sum.enrollmentCount)}% of all enrolments`} />
            <Kpi tone="coral" icon={UserRoundX} label="Need a guide" value={num(sum.unassignedCount)} detail="active, no guide yet" />
            <Kpi tone="turmeric" icon={Hourglass} label="Quiet" value={num(sum.quietCount)} detail={`no log for ${QUIET_DAYS}+ days`} />
          </KpiGrid>
        ) : null}

      {sum?.courses.length ? (
        <Section kicker="By course" title="Progress per pathway">
          <ListPanel>
            {sum.courses.map((c) => (
              <View key={c.courseId} style={s.courseRow}>
                <View style={s.courseHead}>
                  <View style={s.iconWrap}><Layers3 size={16} color={colors.primary} /></View>
                  <T style={s.courseTitle} numberOfLines={2}>{c.title}</T>
                  <T style={s.coursePct}>{Math.round(c.averageModuleCompletion)}%</T>
                </View>
                <Fill value={c.averageModuleCompletion} color={colors.primary} label={`${c.title}: ${Math.round(c.averageModuleCompletion)}% of modules done on average`} />
                <T style={s.foot}>{num(c.activeCount)} active · {num(c.completedCount)} completed · average modules done</T>
              </View>
            ))}
          </ListPanel>
        </Section>
      ) : null}

      <Section kicker="Directory" title="Students" count={data ? num(data.matchCount) : undefined}>
        <FilterBar
          search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder="Learner, course or guide" searchLabel="Search students, courses or guides"
          value={filter} options={FILTERS} onChange={(v) => { setFilter(v); setPage(1); }} filterLabel="Enrolment state"
        />

        {query.isError && !data ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} />
          : !data ? <CardSkeletons n={3} height={200} />
            : data.students.length === 0 ? <Empty title={narrowed ? 'No students match' : 'No enrolments yet'} body={narrowed ? 'Try another name, course or guide, or clear the filter.' : 'Students appear here after they enrol.'} />
              : <View style={{ gap: space.md, opacity: query.isFetching ? 0.6 : 1 }}>
                {data.students.map((student) => {
                  const needs = student.enrollments.filter((c) => (c.status !== 'completed' && !c.guideName) || quietDays(c) !== null).length;
                  return (
                    <View key={student.studentId} style={s.card} accessibilityLabel={student.studentName}>
                      <View style={s.cardHead}>
                        <Avatar name={student.studentName} size={44} />
                        <View style={s.flex}>
                          <T style={s.name} numberOfLines={2}>{student.studentName}</T>
                          <T style={s.meta} numberOfLines={1}>{student.studentEmail}</T>
                          <T style={s.meta} numberOfLines={1}>{student.college || 'College not added'}{student.discipline ? ` · ${student.discipline}` : ''}</T>
                        </View>
                      </View>
                      <View style={s.cardTags}>
                        <Badge text={plural(student.enrollments.length, 'pathway')} tone="navy" />
                        {needs > 0 ? <Badge text={`${needs} to follow up`} tone="coral" /> : <Badge text="Nothing to follow up" tone="teal" />}
                      </View>
                      <View style={s.blocks}>
                        {student.enrollments.map((c) => <EnrolmentBlock key={c.enrollmentId} course={c} />)}
                      </View>
                    </View>
                  );
                })}
                <Pager page={data.page} pages={pages} onPage={setPage} busy={query.isFetching} />
              </View>}
        {query.isError && data ? <Notice tone="error">The list could not be refreshed. {errMsg(query.error)}</Notice> : null}
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  courseRow: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 8 },
  courseHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconWrap: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#e4e6f1', alignItems: 'center', justifyContent: 'center' },
  courseTitle: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
  coursePct: { fontFamily: fonts.black, fontSize: 16, color: colors.primary },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md, ...inkShadow },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  cardTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  name: { fontFamily: fonts.black, fontSize: 17, lineHeight: 22, color: colors.foreground },
  meta: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  blocks: { gap: space.sm },
  block: { gap: 10, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.rule },
  blockHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  blockTitle: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.primary },
  guide: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  guideText: { flex: 1, fontSize: 13, color: colors.foreground },
  guideMissing: { fontFamily: fonts.bold, color: colors.accent },
  bars: { flexDirection: 'row', gap: space.md },
  bar: { flex: 1, minWidth: 0, gap: 4 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  barLabel: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 11, color: colors.mutedForeground },
  barValue: { fontFamily: fonts.bold, fontSize: 11, color: colors.foreground },
  blockFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  foot: { flex: 1, fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  linkWrap: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  link: { fontFamily: fonts.bold, fontSize: 13, color: colors.ledger },
});
