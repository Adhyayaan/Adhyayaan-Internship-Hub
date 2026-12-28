import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { getGetGuideLearningReportQueryKey, useGetGuideLearningReport } from '@workspace/api-client-react';
import { useAuth } from '../../../../../src/lib/auth';
import { colors, fonts, radius, space } from '../../../../../src/theme';
import { T } from '../../../../../src/ui/Text';
import { BackLink, CardSkeletons, ErrorPanel } from '../../../../../src/ui/bits';
import { Screen } from '../../../../../src/ui/Screen';
import { ReportHeading, ReportView } from '../../../../../src/components/assessment/ReportView';

// GuideLearningReportPage in artifacts/adhyayaan/src/pages/guide.tsx. Opening the report is recorded by the server.
export default function GuideLearnerReport() {
  const { learnerId = '', reportId = '' } = useLocalSearchParams<{ learnerId: string; reportId: string }>();
  const { user } = useAuth();
  const q = useGetGuideLearningReport(learnerId, reportId, { query: { enabled: !!user?.isGuide && !!learnerId && !!reportId, queryKey: getGetGuideLearningReportQueryKey(learnerId, reportId) } });
  return (
    <Screen>
      <BackLink label="Learner profile" fallback={`/guide/students/${learnerId}`} />
      {q.isLoading ? <CardSkeletons n={3} /> : q.isError || !q.data ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <ReportHeading report={q.data} kicker="Learner report" />
          <View style={s.note}>
            <ShieldCheck size={20} color={colors.ledger} />
            <T style={s.text}><T style={[s.text, { fontFamily: fonts.bold }]}>Audited guide access. </T>Opening this report is recorded. Use it to support the learner, not to rank or label them.</T>
          </View>
          <ReportView report={q.data} audience="guide" />
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  note: { flexDirection: 'row', gap: space.md, borderLeftWidth: 4, borderLeftColor: colors.ledger, backgroundColor: colors.ledgerSoft, borderRadius: radius.lg, padding: space.lg },
  text: { flex: 1, fontSize: 14, lineHeight: 21, color: colors.foreground },
});
