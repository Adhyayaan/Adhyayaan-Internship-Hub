import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { getGetLearningReportQueryKey, useGetLearningReport } from '@workspace/api-client-react';
import { Screen } from '../../../src/ui/Screen';
import { Button } from '../../../src/ui/Button';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, ErrorPanel } from '../../../src/ui/bits';
import { ReportHeading, ReportView, SharingNote } from '../../../src/components/assessment/ReportView';
import { colors, radius, space } from '../../../src/theme';

// Port of LearningReportPage in pages/assessment.tsx.
export default function LearningReport() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const q = useGetLearningReport(id, { query: { enabled: !!id, queryKey: getGetLearningReportQueryKey(id) } });
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <BackLink label="Profile" fallback="/profile" />
      {q.isLoading ? <CardSkeletons n={3} /> : q.isError || !q.data ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <ReportHeading report={q.data} kicker="Your report" />
          <View style={s.note}><T variant="small" style={{ color: colors.foreground }}>This report shows where you are today. Use it to choose your next step. You can grow every part.</T></View>
          <ReportView report={q.data} />
          <SharingNote />
          <Button icon={ArrowRight} onPress={() => router.replace('/')}>Continue to Today</Button>
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  note: { borderLeftWidth: 4, borderLeftColor: colors.accent, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
});
