import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { GameProgressPanel } from '../../src/components/games/GameProgressPanel';
import { Piece } from '../../src/components/games/Piece';
import { colors, fonts, radius, space } from '../../src/theme';
import { PageHeader } from '../../src/ui/bits';
import { Card } from '../../src/ui/Card';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';

const SUDOKU_PREVIEW = [5, 3, 0, 0, 7, 0, 6, 0, 0, 1, 9, 5, 0, 9, 8, 0, 0, 0];

function GameCard({ href, title, body, cta, preview }: { href: Href; title: string; body: string; cta: string; preview: ReactNode }) {
  return (
    <Card onPress={() => router.push(href)} label={`${title}. ${body}`} style={{ gap: space.md }}>
      <View style={styles.preview} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{preview}</View>
      <View>
        <T variant="h2">{title}</T>
        <T variant="small" style={{ marginTop: 4 }}>{body}</T>
      </View>
      <View style={styles.cta}><T variant="label" style={{ color: colors.accent }}>{cta}</T><ArrowRight size={16} color={colors.accent} /></View>
    </Card>
  );
}

export default function Games() {
  return (
    <Screen>
      <PageHeader kicker="Games" title="Take a thinking break" sub="Short games that train planning and focus. Nothing here counts toward your course progress." />
      <GameCard href="/games/chess" title="Chess" cta="Play chess"
        body="Play the computer at three levels, or pass and play with a friend. Optional clocks."
        preview={<View style={styles.row}>{(['r', 'n', 'b', 'q'] as const).map((p, i) => (
          <View key={p} style={[styles.square, { backgroundColor: i % 2 ? '#B4875F' : '#EEDCBF' }]}><Piece type={p} color={i % 2 ? 'w' : 'b'} size={52} /></View>
        ))}</View>} />
      <GameCard href="/games/sudoku" title="Sudoku" cta="Play Sudoku"
        body="Fresh puzzles at four levels, with notes, hints that explain themselves, and a timer."
        preview={<View style={styles.sudoku}>{SUDOKU_PREVIEW.map((d, i) => (
          <View key={i} style={[styles.sCell, !d && { backgroundColor: colors.secondary + '80' }, i % 6 !== 5 && styles.sRight, i % 6 === 2 && styles.sBox, i < 12 && styles.sBottom]}>
            <T style={styles.sDigit}>{d || ''}</T>
          </View>
        ))}</View>} />
      <GameCard href="/games/n-back" title="Dual N-Back" cta="Start training"
        body="Working-memory training: spot when a square or a spoken letter repeats from N steps back."
        preview={<View style={[styles.fill, styles.center, { flexDirection: 'row', gap: 20, backgroundColor: colors.secondary + '80' }]}>
          <View style={styles.grid3}>{Array.from({ length: 9 }, (_, i) => <View key={i} style={[styles.g3, i === 5 ? { backgroundColor: colors.ledger } : styles.g3Off]} />)}</View>
          <T style={styles.big}>K</T>
        </View>} />
      <GameCard href="/games/stroop" title="Stroop Color-Word" cta="Play Stroop"
        body="Pick the ink color under pressure. On Hard, the rule switches between color and word meaning."
        preview={<View style={[styles.fill, styles.center, { backgroundColor: colors.white }]}><T style={[styles.big, { color: '#1745ad', fontFamily: fonts.black }]}>RED</T></View>} />
      <GameCard href="/games/memory-matrix" title="Memory Matrix" cta="Play Memory Matrix"
        body="Recall a pattern or a sequence of flashes as the grid grows."
        preview={<View style={[styles.fill, styles.center, { backgroundColor: colors.secondary + '80' }]}>
          <View style={styles.grid3}>{Array.from({ length: 9 }, (_, i) => <View key={i} style={[styles.g3, { borderRadius: 6 }, [0, 4, 7].includes(i) ? { backgroundColor: '#334155' } : styles.g3Off]} />)}</View>
        </View>} />
      <GameCard href="/games/math-sprint" title="Mental Math Sprint" cta="Play Mental Math"
        body="Race the timer or solve 20 equations to beat your best time."
        preview={<View style={[styles.fill, styles.center, { backgroundColor: colors.secondary + '66' }]}><T style={styles.big}>12 × 7 = ?</T></View>} />
      <GameProgressPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { height: 112, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flex: 1, flexDirection: 'row' },
  square: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sudoku: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', borderWidth: 2, borderColor: colors.primary + 'b3', borderRadius: radius.lg, backgroundColor: colors.card },
  sCell: { width: `${100 / 6}%`, height: '33.33%', alignItems: 'center', justifyContent: 'center', borderColor: colors.primary + '26' },
  sRight: { borderRightWidth: 1 },
  sBox: { borderRightWidth: 2, borderRightColor: colors.primary + '99' },
  sBottom: { borderBottomWidth: 1 },
  sDigit: { fontFamily: fonts.bold, fontSize: 20, color: colors.primary },
  grid3: { width: 80, height: 80, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  g3: { width: 24, height: 24, borderRadius: 3 },
  g3Off: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  big: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 42, color: colors.primary },
});
