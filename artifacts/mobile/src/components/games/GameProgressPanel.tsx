import { StyleSheet, View } from 'react-native';
import { getGetGameProgressQueryKey, useGetGameProgress } from '@workspace/api-client-react';
import { useAuth } from '../../lib/auth';
import { formatIndiaDate } from '../../shared';
import { colors, fonts, space } from '../../theme';
import { Card } from '../../ui/Card';
import { T } from '../../ui/Text';
import { ErrorPanel, Skeleton } from '../../ui/bits';
import { results as R } from './engines';

/** The web's GameProgressPanel: totals and best for each level, then the latest games. */
export function GameProgressPanel() {
  const { user } = useAuth();
  const canPlay = !!user && !user.isGuide && !user.isAdmin;
  const query = useGetGameProgress({ query: { queryKey: getGetGameProgressQueryKey(), enabled: canPlay } });
  if (!canPlay) return null;
  return (
    <View style={{ gap: space.md }}>
      <T variant="h2" accessibilityRole="header">Your progress</T>
      {query.isLoading ? <Skeleton height={112} />
        : query.isError ? <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
        : !query.data?.levels.length ? <Card><T variant="small">No results yet. Finish a game and your best results will show here, in the app and on the web.</T></Card>
        : <>
          {R.progressByGame(query.data.levels).map(({ game, levels }) => (
            <Card key={game}>
              <T variant="label" style={styles.name}>{R.GAME_LABELS[game]}</T>
              {levels.map((l) => (
                <View key={`${l.difficulty}-${l.mode}`} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <T>{R.levelLabel(l)}</T>
                    <T variant="small">{l.played} played</T>
                  </View>
                  <T style={styles.best}>{R.bestText(l)}</T>
                </View>
              ))}
            </Card>
          ))}
          <Card>
            <T variant="label" style={styles.name}>Latest games</T>
            {query.data.recent.map((r) => (
              <View key={r.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <T>{R.GAME_LABELS[r.game]}</T>
                  <T variant="small">{R.levelLabel(r)} · {formatIndiaDate(r.createdAt)}</T>
                </View>
                <T style={styles.best}>{R.resultText(r)}</T>
              </View>
            ))}
          </Card>
        </>}
    </View>
  );
}

const styles = StyleSheet.create({
  name: { color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  best: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.bold, color: colors.primary },
});
