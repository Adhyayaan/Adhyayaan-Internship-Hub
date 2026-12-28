import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BookOpenText, CheckCircle2, Clock3, GraduationCap, Target, UserRoundX } from 'lucide-react-native';
import { useGetSuperadminAnalytics, useListCourses, getGetSuperadminAnalyticsQueryKey } from '@workspace/api-client-react';
import { plural } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { GPanel, Kpi, KpiGrid } from '../../../src/components/guide/Parts';
import { AdminHero, Badge, ListPanel, Section } from '../../../src/components/superadmin/Parts';
import { num } from '../../../src/components/superadmin/format';

// Port of SuperadminCoursePage (superadmin-courses.tsx). The book itself is read in the study reader, which
// gives superadmins the shared published edition.

export default function SuperadminCourse() {
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();
  const { user } = useAuth();
  const courses = useListCourses();
  const analytics = useGetSuperadminAnalytics({ query: { enabled: !!user?.isSuperadmin, queryKey: getGetSuperadminAnalyticsQueryKey() } });
  const course = courses.data?.find((c) => c.id === courseId);
  const totals = analytics.data?.courseTotals.find((t) => t.courseId === courseId);

  return (
    <Screen onRefresh={() => { courses.refetch(); analytics.refetch(); }} refreshing={courses.isRefetching}>
      <BackLink label="Course library" fallback={'/superadmin/courses' as never} />
      {courses.isError && !courses.data ? <ErrorPanel error={courses.error} onRetry={() => courses.refetch()} />
        : !course ? (courses.data ? <Empty title="Course not found" body="It may have been removed from the catalogue." /> : <CardSkeletons n={2} height={120} />)
          : <>
            <AdminHero
              kicker={course.category}
              title={course.title}
              stats={[['Hours', course.hours], ['Modules', course.modules.length], ['Enrolled', totals ? num(totals.enrollmentCount) : '—']]}
            >
              <Button variant="accent" icon={BookOpenText} onPress={() => router.push(`/study/${course.id}` as never)}>Read the course book</Button>
            </AdminHero>
            {course.draft ? <Badge text="Draft: not shown to students yet" tone="turmeric" /> : null}

            {totals ? (
              <KpiGrid>
                <Kpi tone="navy" icon={GraduationCap} label="Active" value={num(totals.activeEnrollmentCount)} detail="enrolments in progress" />
                <Kpi tone="teal" icon={CheckCircle2} label="Completed" value={num(totals.completedEnrollmentCount)} detail="pathways finished" />
                <Kpi tone="turmeric" icon={Clock3} label="Practical hours" value={num(totals.loggedHours)} detail="logged by learners" />
                <Kpi tone="coral" icon={UserRoundX} label="Without a guide" value={num(totals.unassignedActiveCount)} detail="active enrolments" />
              </KpiGrid>
            ) : analytics.isLoading ? <CardSkeletons n={1} height={100} /> : null}

            <GPanel kicker="About" title="What learners do" icon={Target}>
              <T variant="body">{course.description}</T>
              {course.deliverable ? <T variant="small"><T style={s.strong}>Final deliverable: </T>{course.deliverable}</T> : null}
              <T variant="small">{course.mode} · {course.disciplines.join(' · ') || 'All disciplines'}</T>
            </GPanel>

            <Section kicker="Structure" title="Modules" count={course.modules.length}>
              <ListPanel>
                {course.modules.map((m, i) => (
                  <View key={m.id || `${i}-${m.title}`} style={s.module}>
                    <View style={s.num}><T style={s.numText}>{i + 1}</T></View>
                    <View style={s.flex}>
                      <T style={s.moduleTitle}>{m.title}</T>
                      <T style={s.meta}>{m.type ? `${m.type} · ` : ''}{plural(course.hours >= 120 ? m.hours120 : m.hours60, 'hour')}</T>
                    </View>
                  </View>
                ))}
              </ListPanel>
            </Section>
          </>}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  strong: { fontFamily: fonts.bold, color: colors.foreground },
  module: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  num: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.black, fontSize: 13, color: colors.primaryForeground },
  moduleTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
  meta: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, textTransform: 'capitalize' },
});
