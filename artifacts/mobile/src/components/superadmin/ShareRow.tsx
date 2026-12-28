import { StyleSheet, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import { T } from '../../ui/Text';
import { Fill } from '../guide/Parts';

/** A name, a detail line, a value, and a bar showing its share of the total. */
export function ShareRow({ title, detail, value, share, color = colors.primary }: { title: string; detail?: string; value: string; share: number; color?: string }) {
  return (
    <View style={s.row}>
      <View style={s.head}>
        <View style={s.flex}>
          <T style={s.title} numberOfLines={1}>{title}</T>
          {detail ? <T style={s.detail} numberOfLines={1}>{detail}</T> : null}
        </View>
        <View style={s.right}>
          <T style={s.value}>{value}</T>
          <T style={s.detail}>{Math.round(share)}%</T>
        </View>
      </View>
      <Fill value={share} color={color} label={`${title}: ${value}, ${Math.round(share)} percent of the total`} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end' },
  title: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
  detail: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  value: { fontFamily: fonts.black, fontSize: 15, color: colors.primary },
});
