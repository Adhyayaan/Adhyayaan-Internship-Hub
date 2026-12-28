import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { Check, CheckCircle2, FileArchive, FileText, Search, X, type LucideIcon } from 'lucide-react-native';
import { errMsg, guideInitials, type Flag, type Pace } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { CHART } from '../dashboard/chart';
import { Measured } from '../dashboard/parts';
import { FLAG_ICON, FLAG_TONE, KPI_TONE, PACE } from './data';
import { mb, openDownload } from './files';

// Native ports of the pieces in artifacts/adhyayaan/src/components/guide/insights.tsx and pages/guide*.tsx.

/** The navy guide-workspace banner with the coral, turmeric and teal strip. */
export function GuideHero({ kicker, title, sub, children }: { kicker: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <View style={s.hero}>
      <View style={s.heroBody}>
        <T style={s.heroKicker}>{kicker.toUpperCase()}</T>
        <T style={s.heroTitle} accessibilityRole="header">{title}</T>
        {sub ? <T style={s.heroSub}>{sub}</T> : null}
        {children}
      </View>
      <View style={s.strip}><View style={[s.flex3, { backgroundColor: colors.accent }]} /><View style={[s.flex2, { backgroundColor: colors.turmeric }]} /><View style={[s.flex2, { backgroundColor: colors.ledger }]} /></View>
    </View>
  );
}

/** Three figures on the navy banner. */
export function HeroStats({ items }: { items: [string, string | number][] }) {
  return (
    <View style={s.heroStats}>
      {items.map(([k, v]) => (
        <View key={k} style={s.heroStat}>
          <T numberOfLines={1} style={s.heroStatLabel}>{k.toUpperCase()}</T>
          <T style={s.heroStatValue}>{v}</T>
        </View>
      ))}
    </View>
  );
}

export function SectionHead({ kicker, title, color = colors.accent, note }: { kicker: string; title: string; color?: string; note?: string }) {
  return (
    <View style={s.section}>
      <T style={[s.sectionKicker, { color }]}>{kicker.toUpperCase()}</T>
      <T variant="h2" accessibilityRole="header">{title}</T>
      {note ? <T variant="small">{note}</T> : null}
    </View>
  );
}

export function Avatar({ name, size = 40, selected = false }: { name: string; size?: number; selected?: boolean }) {
  const big = size > 48;
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: selected || big ? colors.turmeric : colors.primary }, big && s.avatarBig]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <T style={[s.avatarText, { fontSize: size * 0.34, lineHeight: size * 0.42, color: selected || big ? colors.primary : colors.primaryForeground }]}>{guideInitials(name)}</T>
    </View>
  );
}

export function PaceChip({ pace }: { pace: Pace }) {
  const p = PACE[pace];
  return (
    <View style={[s.chip, { backgroundColor: p.bg }]}>
      <p.icon size={12} color={p.fg} />
      <T style={[s.chipText, { color: p.fg }]}>{p.label}</T>
    </View>
  );
}

/** A small rounded label, coloured by tone. */
export function Pill({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return <View style={[s.chip, { backgroundColor: bg }]}><T numberOfLines={1} style={[s.chipText, { color: fg }]}>{text}</T></View>;
}

/** Completion bar with a navy marker where the plan expects the learner to be today. */
export function PlanBar({ completion, expected, small = false, behind }: { completion: number | null; expected: number | null; small?: boolean; behind?: boolean }) {
  const late = behind ?? (completion !== null && expected !== null && completion < expected);
  const h = small ? 6 : 10;
  return (
    <View style={{ height: h + 6, justifyContent: 'center' }} accessible
      accessibilityLabel={completion === null ? 'No pathway progress' : `${Math.round(completion)}% complete, ${Math.round(expected ?? 0)}% expected by now`}>
      <View style={[s.track, { height: h }]}><View style={{ height: '100%', borderRadius: 99, width: `${Math.max(0, Math.min(100, completion ?? 0))}%`, backgroundColor: late ? CHART.coral : CHART.teal }} /></View>
      {expected !== null ? <View style={[s.marker, { height: h + 6, left: `${Math.max(0, Math.min(100, expected))}%` }]} /> : null}
    </View>
  );
}

/** A plain filled bar, 0–100. */
export function Fill({ value, color = CHART.navy, label }: { value: number; color?: string; label?: string }) {
  return <View style={[s.track, { height: 8 }]} accessible={!!label} accessibilityLabel={label}><View style={{ height: '100%', borderRadius: 99, width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color }} /></View>;
}

export function Kpi({ icon: Icon, label, value, detail, tone }: { icon: LucideIcon; label: string; value: string | number; detail: ReactNode; tone: keyof typeof KPI_TONE }) {
  const t = KPI_TONE[tone];
  return (
    <View style={s.kpi}>
      <View style={[s.kpiBar, { backgroundColor: t.bar }]} />
      <View style={s.row}>
        <View style={[s.kpiIcon, { backgroundColor: t.bg }]}><Icon size={16} color={t.fg} /></View>
        <T style={s.kpiLabel}>{label}</T>
      </View>
      <T style={s.kpiValue}>{value}</T>
      {typeof detail === 'string' ? <T variant="small" style={s.tiny}>{detail}</T> : detail}
    </View>
  );
}

/** Two KPI cards per row. */
export function KpiGrid({ children }: { children: ReactNode }) {
  return <View style={s.kpiGrid}>{children}</View>;
}

/** A card section with a kicker, title, icon and an optional action. */
export function GPanel({ kicker, title, icon: Icon, action, children }: { kicker?: string; title: string; icon: LucideIcon; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <View style={s.panelIcon}><Icon size={16} color={colors.primary} /></View>
        <View style={s.flex}>
          {kicker ? <T style={s.panelKicker}>{kicker.toUpperCase()}</T> : null}
          <T variant="h3" accessibilityRole="header">{title}</T>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

/** "Open X →" in teal. */
export function FootLink({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="link" hitSlop={6} style={s.foot}><T style={s.footText}>{label} →</T></Pressable>;
}

/** Small label/value boxes in a row. */
export function StatRow({ items }: { items: [string, string | number][] }) {
  return (
    <View style={s.statRow}>
      {items.map(([k, v]) => (
        <View key={k} style={s.stat}>
          <T numberOfLines={1} style={s.statLabel}>{k.toUpperCase()}</T>
          <T numberOfLines={1} style={s.statValue}>{v}</T>
        </View>
      ))}
    </View>
  );
}

export function Muted({ children }: { children: string }) {
  return <View style={s.muted}><T variant="small" style={{ textAlign: 'center' }}>{children}</T></View>;
}

export function AllClear({ children }: { children: string }) {
  return <View style={s.clear}><CheckCircle2 size={16} color={colors.ledger} /><T style={s.clearText}>{children}</T></View>;
}

export function FlagList({ flags }: { flags: Flag[] }) {
  return (
    <View style={s.gap8} accessibilityLabel="Check-in prompts">
      {flags.map((f) => {
        const t = FLAG_TONE[f.tone];
        const Icon = FLAG_ICON[f.kind];
        return <View key={f.key} style={[s.flag, { backgroundColor: t.bg, borderColor: t.border }]}><Icon size={16} color={t.fg} /><T style={s.flagText}>{f.label}</T></View>;
      })}
    </View>
  );
}

/** Vertical bars of hours, labelled underneath. Values are also given in the accessible label. */
export function HourBars({ data, label, height = 170, every = 1 }: { data: { label: string; hours: number }[]; label: string; height?: number; every?: number }) {
  const max = Math.max(1, Math.ceil(Math.max(...data.map((d) => d.hours))));
  const LEFT = 26; const BOTTOM = 18;
  return (
    <Measured height={height}>
      {(w) => {
        const step = (w - LEFT) / data.length;
        const y = (v: number) => height - BOTTOM - (v / max) * (height - BOTTOM - 12);
        const ticks = max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : [0, Math.round(max / 2), max];
        return (
          <Svg width={w} height={height} accessible accessibilityLabel={label}>
            {ticks.map((v) => (
              <Line key={`g${v}`} x1={LEFT} x2={w} y1={y(v)} y2={y(v)} stroke={CHART.grid} strokeWidth={1} />
            ))}
            {ticks.map((v) => <SvgText key={`t${v}`} x={LEFT - 5} y={y(v) + 3} fontSize={9} fill={CHART.ink} textAnchor="end">{v}</SvgText>)}
            {data.map((d, i) => {
              const bw = Math.min(30, step * 0.7);
              const x = LEFT + i * step + (step - bw) / 2;
              return (
                <G key={i}>
                  {d.hours > 0 ? <Rect x={x} y={y(d.hours)} width={bw} height={height - BOTTOM - y(d.hours)} rx={3} fill={CHART.teal} /> : null}
                  {i % every === 0 ? <SvgText x={x + bw / 2} y={height - 4} fontSize={9} fill={CHART.ink} textAnchor="middle">{d.label}</SvgText> : null}
                </G>
              );
            })}
          </Svg>
        );
      }}
    </Measured>
  );
}

/** A rounded search field with a clear button. */
export function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <View style={s.search}>
      <Search size={16} color={colors.mutedForeground} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.mutedForeground} accessibilityLabel={label} style={s.searchInput} returnKeyType="search" />
      {value ? <Pressable onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel={`Clear ${label.toLowerCase()}`} hitSlop={8}><X size={16} color={colors.mutedForeground} /></Pressable> : null}
    </View>
  );
}

/** Pill-shaped radio chips. */
export function Chips<V extends string>({ value, options, onChange, label }: { value: V; options: { id: V; label: string }[]; onChange: (v: V) => void; label: string }) {
  return (
    <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.id === value;
        return <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.filter, on && s.filterOn]}><T style={[s.filterText, on && s.filterTextOn]}>{o.label}</T></Pressable>;
      })}
    </View>
  );
}

/** A learner's file: tap to download it and open the share sheet. */
export function FileLink({ id, url, name, size, archive = false }: { id: string; url: string; name: string; size: number; archive?: boolean }) {
  const [busy, setBusy] = useState(false);
  const Icon = archive ? FileArchive : FileText;
  const open = async () => {
    setBusy(true);
    try { await openDownload(url, id, name); } catch (e) { Alert.alert('This file could not be opened', errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Pressable onPress={open} disabled={busy} accessibilityRole="button" accessibilityLabel={`Open ${name}`} style={({ pressed }) => [s.file, pressed && { backgroundColor: colors.secondary }]}>
      {busy ? <ActivityIndicator size="small" color={colors.accent} /> : <Icon size={16} color={colors.accent} />}
      <T numberOfLines={1} style={[s.flex, s.fileName]}>{name}</T>
      <T variant="small" style={s.tiny}>{mb(size)}</T>
    </Pressable>
  );
}

/** A tappable row with a checkbox; `children` is the row's content. */
export function CheckRow({ checked, onToggle, label, children, color = colors.primary, disabled }: { checked: boolean; onToggle: () => void; label: string; children: ReactNode; color?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onToggle} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label}
      style={({ pressed }) => [s.check, checked && { borderColor: color, backgroundColor: colors.white }, pressed && { opacity: 0.85 }, disabled && { opacity: 0.5 }]}>
      <View style={[s.box, checked && { backgroundColor: color, borderColor: color }]}>{checked ? <Check size={14} strokeWidth={3} color={colors.white} /> : null}</View>
      <View style={s.flex}>{children}</View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, padding: space.md, minHeight: 48 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.input, alignItems: 'center', justifyContent: 'center', marginTop: 1, backgroundColor: colors.white },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.background, paddingHorizontal: space.md },
  fileName: { fontSize: 14 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, borderRadius: radius.full, borderWidth: 1, borderColor: colors.input, backgroundColor: colors.background, paddingHorizontal: space.lg },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filter: { minHeight: 36, justifyContent: 'center', borderRadius: radius.full, paddingHorizontal: 12, backgroundColor: colors.secondary },
  filterOn: { backgroundColor: colors.primary },
  filterText: { fontFamily: fonts.bold, fontSize: 12, color: colors.foreground },
  filterTextOn: { color: colors.primaryForeground },
  flex: { flex: 1, minWidth: 0 },
  flex3: { flex: 3 },
  flex2: { flex: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  gap8: { gap: 8 },
  tiny: { fontSize: 12, lineHeight: 17 },
  hero: { backgroundColor: colors.primary, borderRadius: 22, overflow: 'hidden' },
  heroBody: { padding: space.xl, gap: 8 },
  heroKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, color: colors.turmeric },
  heroTitle: { fontFamily: fonts.black, fontSize: 28, lineHeight: 33, color: colors.primaryForeground },
  heroSub: { fontSize: 14, lineHeight: 21, color: 'rgba(252,249,243,0.8)' },
  strip: { flexDirection: 'row', height: 6 },
  heroStats: { flexDirection: 'row', gap: 8, marginTop: space.sm },
  heroStat: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: 'rgba(252,249,243,0.15)', backgroundColor: 'rgba(252,249,243,0.06)', borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 8 },
  heroStatLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: 'rgba(252,249,243,0.7)' },
  heroStatValue: { fontFamily: fonts.black, fontSize: 22, lineHeight: 28, color: colors.primaryForeground },
  section: { gap: 4, marginTop: space.sm },
  sectionKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarBig: { borderWidth: 4, borderColor: colors.card },
  avatarText: { fontFamily: fonts.black },
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15 },
  track: { borderRadius: 99, backgroundColor: colors.secondary, overflow: 'hidden' },
  marker: { position: 'absolute', width: 3, marginLeft: -1.5, borderRadius: 2, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.card },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  kpi: { flexGrow: 1, flexBasis: '45%', minWidth: 140, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, paddingTop: space.lg + 2, overflow: 'hidden', gap: 6 },
  kpiBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  kpiIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  kpiLabel: { flex: 1, fontFamily: fonts.bold, fontSize: 12, lineHeight: 15, color: colors.mutedForeground },
  kpiValue: { fontFamily: fonts.black, fontSize: 28, lineHeight: 32, color: colors.primary, marginTop: 4 },
  panel: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md },
  panelHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  panelIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  panelKicker: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.4, color: colors.ledger },
  foot: { minHeight: 32, justifyContent: 'center' },
  footText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ledger },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, backgroundColor: 'rgba(238,231,216,0.6)', borderRadius: radius.md, paddingHorizontal: 6, paddingVertical: 8, alignItems: 'center' },
  statLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.5, color: colors.mutedForeground },
  statValue: { fontFamily: fonts.black, fontSize: 18, lineHeight: 24, color: colors.primary },
  muted: { backgroundColor: 'rgba(238,231,216,0.5)', borderRadius: radius.md, padding: space.lg },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(228,242,241,0.6)', borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.lg },
  clearText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  flag: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 },
  flagText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.foreground },
});
