import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { DisciplineColors, DisciplineKey } from '../../shared';

// Ports of the web's DisciplineGlyph and DisciplineArtwork (components/explore/disciplines.tsx).
// shortcut: the web animates glyph parts on card hover; phones have no hover, so they stay still.

const st = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.25, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Glyph({ k }: { k: DisciplineKey }) {
  switch (k) {
    case 'tech':
      return <>
        <Path {...st} d="M9 39h30" />
        <Rect x="12" y="28" width="5.5" height="11" rx="1.5" fill="currentColor" />
        <Rect x="21.25" y="21" width="5.5" height="18" rx="1.5" fill="currentColor" />
        <Rect x="30.5" y="14" width="5.5" height="25" rx="1.5" fill="currentColor" opacity={0.55} />
        <Path {...st} strokeWidth={1.75} d="M13 21l9-6 7 3 8-7" opacity={0.7} />
      </>;
    case 'education':
      return <>
        <Path {...st} d="M24 15c-4-3-10-4-15-3v24c5-1 11 0 15 3" />
        <Path {...st} d="M24 15c4-3 10-4 15-3v24c-5-1-11 0-15 3" />
        <Path {...st} d="M24 15v24" />
        <Path d="M31 12v9l2.5-2 2.5 2v-9.6" fill="currentColor" opacity={0.55} />
      </>;
    case 'business':
      return <>
        <Rect {...st} x="12" y="8" width="24" height="32" rx="4" />
        <Rect x="16" y="12.5" width="16" height="7" rx="1.5" fill="currentColor" opacity={0.25} />
        <Rect x="18" y="15" width="9" height="2" rx="1" fill="currentColor" />
        {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <Circle key={`${r}${c}`} cx={18 + c * 6} cy={25 + r * 5.5} r="1.6" fill="currentColor" />))}
      </>;
    case 'environment':
      return <>
        <Circle {...st} cx="24" cy="24" r="15" />
        <Path {...st} d="M9.5 24h29" opacity={0.7} />
        <Ellipse {...st} cx="24" cy="24" rx="6.5" ry="15" />
        <Path d="M35 8.5c-2.6 0-4.5 1.9-4.5 4.4 0 3 4.5 7.1 4.5 7.1s4.5-4.1 4.5-7.1c0-2.5-1.9-4.4-4.5-4.4z" fill="currentColor" opacity={0.6} />
      </>;
    case 'arts':
      return <>
        <Path {...st} d="M8 18l16-9 16 9z" />
        <Path {...st} d="M10 39h28M12 35h24" />
        <Path {...st} d="M14 21v11M21.5 21v11M26.5 21v11M34 21v11" />
        <Circle cx="24" cy="14.5" r="1.8" fill="currentColor" />
      </>;
    case 'languages':
      return <>
        <Path {...st} d="M9 11h22a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H19l-6 5v-5H9a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3z" />
        <Path {...st} d="M12 18h14M12 23h9" opacity={0.7} />
        <Path d="M30 32h8a3 3 0 0 0 3-3v-6a3 3 0 0 0-3-3h-1v6a5 5 0 0 1-5 5h-2z" fill="currentColor" opacity={0.55} />
      </>;
    case 'health':
      return <>
        <Path {...st} d="M24 39S9 30 9 19a7.5 7.5 0 0 1 15-2 7.5 7.5 0 0 1 15 2c0 11-15 20-15 20z" />
        <Path {...st} d="M12 25h6l3-6 4 11 3-5h8" />
      </>;
    case 'science':
      return <>
        <Path {...st} d="M19 8h10M21 8v11L11 36a3 3 0 0 0 2.6 4.5h20.8A3 3 0 0 0 37 36L27 19V8" />
        <Path d="M15.5 31h17l2.6 4.6a1.6 1.6 0 0 1-1.4 2.4H14.3a1.6 1.6 0 0 1-1.4-2.4z" fill="currentColor" opacity={0.25} />
        <Circle cx="21" cy="33" r="1.8" fill="currentColor" />
        <Circle cx="27" cy="29.5" r="1.4" fill="currentColor" />
      </>;
    case 'social':
      return <>
        <Circle {...st} cx="24" cy="16" r="5" />
        <Path {...st} d="M15 36c0-5 4-9 9-9s9 4 9 9" />
        <G opacity={0.65}><Circle {...st} cx="11.5" cy="21" r="3.6" /><Path {...st} d="M5 35c0-3.6 2.8-6.5 6.5-6.5" /></G>
        <G opacity={0.65}><Circle {...st} cx="36.5" cy="21" r="3.6" /><Path {...st} d="M43 35c0-3.6-2.8-6.5-6.5-6.5" /></G>
      </>;
    default:
      return <>
        <Circle {...st} cx="24" cy="24" r="15" />
        <Path d="M29.5 18.5l-3.6 7.4-7.4 3.6 3.6-7.4z" fill="currentColor" />
      </>;
  }
}

/** Pastel artwork: soft circles, thin orbits, and the glyph in a rounded white tile. Fills its parent. */
export function DisciplineArtwork({ theme, size = 'card' }: { theme: DisciplineColors; size?: 'card' | 'mini' }) {
  const mini = size === 'mini';
  const tile = mini ? 44 : 64;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox={mini ? '0 0 120 120' : '0 0 320 150'} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        {mini ? <>
          <Circle cx="60" cy="60" r="46" fill="#fff" opacity={0.45} />
          <Ellipse cx="60" cy="60" rx="52" ry="20" fill="none" stroke={theme.orbit} strokeWidth="1.25" transform="rotate(-20 60 60)" />
        </> : <>
          <Circle cx="160" cy="75" r="62" fill="#fff" opacity={0.42} />
          <Circle cx="160" cy="75" r="40" fill="#fff" opacity={0.35} />
          <Circle cx="282" cy="132" r="46" fill={theme.orbit} opacity={0.25} />
          <Ellipse cx="160" cy="75" rx="124" ry="38" fill="none" stroke={theme.orbit} strokeWidth="1.25" transform="rotate(-14 160 75)" />
          <Ellipse cx="160" cy="75" rx="84" ry="56" fill="none" stroke={theme.orbit} strokeWidth="1" strokeDasharray="2 5" transform="rotate(24 160 75)" />
          <Circle cx="40" cy="104" r="4" fill={theme.accent} />
          <Circle cx="278" cy="46" r="3" fill={theme.icon} opacity={0.55} />
          <Circle cx="228" cy="128" r="2.5" fill={theme.accent} />
          <Circle cx="64" cy="30" r="2" fill={theme.icon} opacity={0.35} />
          <Circle cx="250" cy="22" r="1.6" fill={theme.icon} opacity={0.3} />
        </>}
      </Svg>
      <View style={styles.center}>
        <View style={[styles.tile, { width: tile, height: tile, borderRadius: mini ? 12 : 16 }]}>
          <Svg width={mini ? 28 : 40} height={mini ? 28 : 40} viewBox="0 0 48 48" color={theme.icon}><Glyph k={theme.key} /></Svg>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  tile: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.75)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)' },
});
