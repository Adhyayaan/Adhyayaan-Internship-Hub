import { Children, isValidElement, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, KeyRound, type LucideIcon } from 'lucide-react-native';
import { colors, fonts, inkShadow, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { Sheet } from '../games/Kit';
import { GuideHero, HeroStats, SearchBox } from '../guide/Parts';
import { TONE, type Tone } from './tones';

/** The navy workspace banner with up to three figures, shared with the guide pages. */
export function AdminHero({ kicker, title, sub, stats, children }: { kicker: string; title: string; sub?: string; stats?: [string, string | number][]; children?: ReactNode }) {
  return (
    <GuideHero kicker={kicker} title={title} sub={sub}>
      {stats?.length ? <HeroStats items={stats} /> : null}
      {children ? <View style={s.heroActions}>{children}</View> : null}
    </GuideHero>
  );
}

/** A small rounded label. Tone only adds colour: the text always carries the meaning. */
export function Badge({ text, tone = 'neutral', icon: Icon }: { text: string; tone?: Tone; icon?: LucideIcon }) {
  const t = TONE[tone];
  return (
    <View style={[s.badge, { backgroundColor: t.bg }]}>
      {Icon ? <Icon size={12} color={t.fg} /> : null}
      <T numberOfLines={1} style={[s.badgeText, { color: t.fg }]}>{text}</T>
    </View>
  );
}

/** A square icon in a tinted tile. */
export function IconTile({ icon: Icon, tone = 'navy', size = 40 }: { icon: LucideIcon; tone?: Tone; size?: number }) {
  const t = TONE[tone];
  return <View style={[s.iconTile, { width: size, height: size, backgroundColor: t.bg }]}><Icon size={size * 0.45} color={t.fg} /></View>;
}

/** One area of the workspace: a large tap target with an icon, a name and a short status. */
export function AreaTile({ icon, label, detail, href, tone }: { icon: LucideIcon; label: string; detail: string; href: Href; tone: Tone }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="link" accessibilityLabel={`${label}. ${detail}`} style={({ pressed }) => [s.area, pressed && s.pressed]}>
      <IconTile icon={icon} tone={tone} size={36} />
      <T numberOfLines={1} style={s.areaLabel}>{label}</T>
      <T numberOfLines={2} style={s.areaDetail}>{detail}</T>
    </Pressable>
  );
}

export function AreaGrid({ children }: { children: ReactNode }) {
  return <View style={s.areaGrid}>{children}</View>;
}

/** A section heading with an optional count and action, sitting outside the cards. */
export function Section({ title, kicker, count, action, children }: { title: string; kicker?: string; count?: number | string; action?: ReactNode; children?: ReactNode }) {
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <View style={s.flex}>
          {kicker ? <T style={s.sectionKicker}>{kicker.toUpperCase()}</T> : null}
          <View style={s.sectionTitleRow}>
            <T variant="h2" accessibilityRole="header">{title}</T>
            {count !== undefined ? <View style={s.count}><T style={s.countText}>{count}</T></View> : null}
          </View>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

/** A single card holding rows divided by hairlines: one surface for a list, not a card per item. */
export function ListPanel({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={s.panel}>
      {rows.map((row, i) => <View key={row.key ?? i} style={i ? s.divided : undefined}>{row}</View>)}
      {footer ? <View style={[s.divided, s.panelFoot]}>{footer}</View> : null}
    </View>
  );
}

/** A list row: leading avatar or icon, a title, up to two lines of detail, and a trailing badge or value. */
export function ListRow({ leading, title, meta, sub, trailing, onPress, label, chevron = !!onPress }: {
  leading?: ReactNode; title: string; meta?: string; sub?: ReactNode; trailing?: ReactNode; onPress?: () => void; label?: string; chevron?: boolean;
}) {
  const body = (
    <>
      {leading}
      <View style={s.flex}>
        <T numberOfLines={2} style={s.rowTitle}>{title}</T>
        {meta ? <T numberOfLines={2} style={s.rowMeta}>{meta}</T> : null}
        {sub}
      </View>
      {trailing}
      {chevron ? <ChevronRight size={18} color={colors.mutedForeground} /> : null}
    </>
  );
  if (!onPress) return <View style={s.row}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.secondary }]}>
      {body}
    </Pressable>
  );
}

/** Search above a single row of filter chips that scrolls sideways instead of wrapping. */
export function FilterBar<V extends string>({ search, onSearch, placeholder, searchLabel, value, options, onChange, filterLabel }: {
  search?: string; onSearch?: (v: string) => void; placeholder?: string; searchLabel?: string;
  value: V; options: { id: V; label: string }[]; onChange: (v: V) => void; filterLabel: string;
}) {
  return (
    <View style={s.filterBar}>
      {onSearch ? <SearchBox label={searchLabel ?? 'Search'} placeholder={placeholder ?? 'Search'} value={search ?? ''} onChange={(v) => onSearch(v.slice(0, 120))} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} accessibilityRole="radiogroup" accessibilityLabel={filterLabel}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.chip, on && s.chipOn]}>
              <T style={[s.chipText, on && s.chipTextOn]}>{o.label}</T>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Previous / next paging for the superadmin directories. */
export function Pager({ page, pages, onPage, busy }: { page: number; pages: number; onPage: (p: number) => void; busy?: boolean }) {
  if (pages <= 1) return null;
  return (
    <View style={s.pager}>
      <Button variant="outline" size="icon" icon={ChevronLeft} label="Previous page" disabled={page <= 1 || busy} onPress={() => onPage(page - 1)} />
      <T style={s.pagerText} accessibilityLiveRegion="polite">Page {page} of {pages}</T>
      <Button variant="outline" size="icon" icon={ChevronRight} label="Next page" disabled={page >= pages || busy} onPress={() => onPage(page + 1)} />
    </View>
  );
}

/** A status line: teal with a tick for success, red with an alert icon for errors. */
export function Notice({ tone, children }: { tone: 'ok' | 'error'; children: ReactNode }) {
  const ok = tone === 'ok';
  const Icon = ok ? CheckCircle2 : CircleAlert;
  const fg = ok ? colors.ledger : colors.destructive;
  return (
    <View accessibilityRole="alert" style={[s.notice, { borderColor: ok ? 'rgba(44,109,106,0.3)' : 'rgba(199,35,46,0.3)', backgroundColor: ok ? colors.ledgerSoft : 'rgba(199,35,46,0.06)' }]}>
      <Icon size={18} color={fg} />
      <T style={[s.noticeText, { color: fg }]}>{children}</T>
    </View>
  );
}

/** A one-time temporary password, with how to hand it over. */
export function CredentialCard({ name, email, password, note, onDismiss }: { name: string; email: string; password: string; note: string; onDismiss: () => void }) {
  return (
    <View style={s.credential}>
      <View style={s.credentialHead}>
        <IconTile icon={KeyRound} tone="coral" size={36} />
        <View style={s.flex}>
          <T style={s.rowTitle}>Temporary password for {name}</T>
          <T style={s.rowMeta} numberOfLines={1}>{email}</T>
        </View>
      </View>
      <T selectable style={s.password} accessibilityLabel={`Temporary password for ${name}`}>{password}</T>
      <T variant="small">{note} Long-press the password to copy it.</T>
      <Button variant="outline" size="sm" onPress={onDismiss} style={s.alignStart}>Dismiss and clear password</Button>
    </View>
  );
}

/** A sheet of tappable options (role pickers, course choices). The current option is marked. */
export function OptionSheet<V extends string>({ open, title, options, current, onPick, onClose, disabledValues = [] }: {
  open: boolean; title: string; options: { value: V; label: string; hint?: string }[]; current?: V; onPick: (v: V) => void; onClose: () => void; disabledValues?: V[];
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      <T variant="h3">{title}</T>
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        {options.map((o) => {
          const on = o.value === current;
          const off = disabledValues.includes(o.value);
          return (
            <Pressable key={o.value} disabled={off} onPress={() => onPick(o.value)} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={o.label}
              style={({ pressed }) => [s.option, on && s.optionOn, pressed && s.pressed, off && { opacity: 0.5 }]}>
              <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>
              <View style={s.flex}>
                <T style={s.rowTitle}>{o.label}</T>
                {o.hint ? <T style={s.rowMeta}>{o.hint}</T> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Button variant="ghost" onPress={onClose}>Close</Button>
    </Sheet>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
  alignStart: { alignSelf: 'flex-start' },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 3, maxWidth: 180 },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15 },
  iconTile: { borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  areaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  area: { flexGrow: 1, flexBasis: '30%', minWidth: 100, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md, gap: 6, ...inkShadow },
  areaLabel: { fontFamily: fonts.black, fontSize: 14, lineHeight: 18, color: colors.primary, marginTop: 2 },
  areaDetail: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  section: { gap: space.md, marginTop: space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  sectionKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, color: colors.accent, marginBottom: 2 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  count: { minWidth: 26, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.black, fontSize: 12, color: colors.primary },
  panel: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden', ...inkShadow },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.input },
  panelFoot: { padding: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 64 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.foreground },
  rowMeta: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  filterBar: { gap: space.sm },
  chips: { gap: 6, paddingRight: space.lg },
  chip: { minHeight: 36, justifyContent: 'center', borderRadius: radius.full, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.input, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.foreground },
  chipTextOn: { color: colors.primaryForeground },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingVertical: space.sm },
  pagerText: { fontFamily: fonts.bold, fontSize: 13, color: colors.mutedForeground },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, borderWidth: 1, borderRadius: radius.md, padding: space.md },
  noticeText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  credential: { gap: space.md, backgroundColor: colors.card, borderWidth: 1.5, borderColor: 'rgba(229,83,46,0.45)', borderRadius: radius.card, padding: space.lg },
  credentialHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  password: { fontFamily: fonts.mono, fontSize: 18, letterSpacing: 1, color: colors.primary, backgroundColor: colors.secondary, paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.md, textAlign: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.sm },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.secondary },
  radio: { height: 20, width: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.input, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { height: 10, width: 10, borderRadius: 5, backgroundColor: colors.primary },
});
