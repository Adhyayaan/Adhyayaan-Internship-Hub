import { StyleSheet, View } from 'react-native';
import { ArrowDown, RotateCcw } from 'lucide-react-native';
import { parseVisual, type Step, type Visual } from '../../../../adhyayaan/src/components/app/answer-visual-parse';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';

// Port of components/app/answer-visual.tsx at phone width: the small diagrams inside AI answers.
// Anything malformed is left out; the answer text still explains it.

export function AnswerVisual({ source }: { source: string }) {
  const v = parseVisual(source);
  if (!v) return null;
  return (
    <View style={s.figure}>
      {v.title ? <T style={s.caption}>{v.title}</T> : null}
      {body(v)}
    </View>
  );
}

function body(v: Visual) {
  switch (v.type) {
    case 'flow': case 'cycle': return <Flow steps={v.steps} cycle={v.type === 'cycle'} />;
    case 'compare': return <Compare columns={v.columns} />;
    case 'tree': return <Tree root={v.root} branches={v.branches} />;
    case 'bars': return <Bars items={v.items} unit={v.unit} note={v.note} title={v.title} />;
  }
}

function Flow({ steps, cycle }: { steps: Step[]; cycle: boolean }) {
  return (
    <View>
      {steps.map((st, i) => (
        <View key={i}>
          <View style={s.step}>
            <View style={s.num}><T style={s.numText}>{i + 1}</T></View>
            <View style={s.flex}>
              <T style={s.label}>{st.label}</T>
              {st.detail ? <T style={s.detail}>{st.detail}</T> : null}
            </View>
          </View>
          {i < steps.length - 1 ? <View style={s.arrow}><ArrowDown size={16} color={colors.accent} /></View> : null}
        </View>
      ))}
      {cycle ? (
        <View style={s.cycle}><RotateCcw size={14} color={colors.accent} /><T style={s.detail}>Then back to step 1: the cycle repeats.</T></View>
      ) : null}
    </View>
  );
}

const COLUMN_TONE = [colors.primary, colors.ledger, '#e8b04a'];

function Compare({ columns }: { columns: { title: string; points: string[] }[] }) {
  return (
    <View style={s.gap}>
      {columns.map((c, i) => (
        <View key={i} style={[s.column, { borderTopColor: COLUMN_TONE[i] }]}>
          <T style={s.label}>{c.title}</T>
          {c.points.map((p, j) => <View key={j} style={s.point}><View style={s.dot} /><T style={[s.detail, s.flex]}>{p}</T></View>)}
        </View>
      ))}
    </View>
  );
}

function Tree({ root, branches }: { root: string; branches: { label: string; items?: string[] }[] }) {
  return (
    <View style={s.tree}>
      <T style={s.root}>{root}</T>
      <View style={s.stem} />
      <View style={[s.gap, s.branches]} accessibilityLabel={`Parts of ${root}`}>
        {branches.map((b, i) => (
          <View key={i} style={s.branch}>
            <T style={s.label}>{b.label}</T>
            {b.items?.map((it, j) => <T key={j} style={s.detail}>{it}</T>)}
          </View>
        ))}
      </View>
    </View>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { maximumFractionDigits: 2 }));

function Bars({ items, unit, note, title }: { items: { label: string; value: number }[]; unit?: string; note?: string; title: string }) {
  const max = Math.max(...items.map((i) => i.value)) || 1;
  const value = (n: number) => `${fmt(n)}${unit ? (unit === '%' ? '%' : ` ${unit}`) : ''}`;
  return (
    <View style={s.gap} accessibilityLabel={`${title}: ${items.map((it) => `${it.label} ${value(it.value)}`).join(', ')}`}>
      {items.map((it, i) => (
        <View key={i} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <T numberOfLines={1} style={s.barLabel}>{it.label}</T>
          <View style={s.barRow}>
            <View style={s.barTrack}><View style={[s.bar, { width: `${Math.max(1, (it.value / max) * 100)}%` }]} /></View>
            <T style={s.barValue}>{value(it.value)}</T>
          </View>
        </View>
      ))}
      {note ? <T style={s.note}>{note}</T> : null}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: 10 },
  figure: { marginVertical: space.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 16, padding: 14 },
  caption: { marginBottom: space.md, fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: radius.md, borderWidth: 1, borderColor: '#202b6f26', backgroundColor: '#eee7da80', padding: 10 },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.mono, fontSize: 11, fontWeight: '700', color: colors.primaryForeground },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
  detail: { marginTop: 2, fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
  arrow: { alignItems: 'center', paddingVertical: 4 },
  cycle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  column: { borderWidth: 1, borderTopWidth: 4, borderColor: colors.border, borderRadius: radius.md, backgroundColor: '#eee7da4d', padding: space.md, gap: 4 },
  point: { flexDirection: 'row', gap: space.sm },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#161b3b66', marginTop: 9 },
  tree: { alignItems: 'center' },
  root: { borderRadius: radius.full, backgroundColor: colors.primary, color: colors.primaryForeground, paddingHorizontal: space.lg, paddingVertical: 6, fontFamily: fonts.bold, fontSize: 14, textAlign: 'center', overflow: 'hidden' },
  stem: { width: 1, height: 12, backgroundColor: '#202b6f4d' },
  branches: { alignSelf: 'stretch', borderTopWidth: 1, borderTopColor: '#202b6f4d', paddingTop: space.md },
  branch: { borderRadius: radius.md, borderWidth: 1, borderColor: '#202b6f26', backgroundColor: '#eee7da80', padding: 10 },
  barLabel: { fontSize: 12, color: colors.foreground },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  barTrack: { flex: 1 },
  bar: { height: 16, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors.primary },
  barValue: { fontFamily: fonts.mono, fontSize: 12, color: colors.foreground, fontVariant: ['tabular-nums'] },
  note: { fontSize: 11, lineHeight: 15, color: colors.mutedForeground },
});
