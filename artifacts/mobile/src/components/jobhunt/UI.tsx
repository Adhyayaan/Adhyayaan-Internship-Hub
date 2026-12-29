import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import {
  ArrowRight, Bookmark, BookmarkCheck, BookOpenCheck, CalendarClock, Check, ClipboardList, ExternalLink, GraduationCap,
  IndianRupee, LayoutDashboard, MapPin, Search, ShieldCheck, UserRound, Users, X, type LucideIcon,
} from 'lucide-react-native';
import {
  getListJobhuntApplicationsQueryKey, getListJobhuntSavedJobsQueryKey, useListJobhuntApplications, useListJobhuntSavedJobs, type CareerJob,
} from '@workspace/api-client-react';
import { authorityInitials, daysUntil, eligibilityLabel, labelFor, lifecycleLabel, shortDate } from '../../../../adhyayaan/src/components/jobhunt/format';
import { openUrl } from './hooks';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { BackLink, Skeleton } from '../../ui/bits';
import { Screen } from '../../ui/Screen';
import { T } from '../../ui/Text';

// Port of components/jobhunt/ui.tsx at phone width.

const NAV: { href: string; label: string; icon: LucideIcon; match: (loc: string) => boolean; count?: 'saved' | 'tracked' }[] = [
  { href: '/jobhunt', label: 'Overview', icon: LayoutDashboard, match: (loc) => loc === '/jobhunt' },
  { href: '/jobhunt/jobs', label: 'Discover', icon: Search, match: (loc) => loc.startsWith('/jobhunt/jobs') || loc === '/jobhunt/recommended' },
  { href: '/jobhunt/saved', label: 'Saved', icon: Bookmark, match: (loc) => loc === '/jobhunt/saved', count: 'saved' },
  { href: '/jobhunt/syllabus', label: 'Syllabus', icon: BookOpenCheck, match: (loc) => loc.startsWith('/jobhunt/syllabus') || loc.startsWith('/jobhunt/exams') },
  { href: '/jobhunt/applications', label: 'Tracker', icon: ClipboardList, match: (loc) => loc === '/jobhunt/applications', count: 'tracked' },
  { href: '/jobhunt/profile', label: 'Profile', icon: UserRound, match: (loc) => loc.startsWith('/jobhunt/profile') || loc === '/jobhunt/onboarding' },
];

/** JobHunt's own section tabs, so every page is one tap from the others. */
function JobHuntNav() {
  const loc = usePathname();
  const saved = useListJobhuntSavedJobs({ query: { queryKey: getListJobhuntSavedJobsQueryKey(), staleTime: 30_000 } });
  const tracked = useListJobhuntApplications({ query: { queryKey: getListJobhuntApplicationsQueryKey(), staleTime: 30_000 } });
  const counts = { saved: saved.data?.savedJobs.length, tracked: tracked.data?.applications.length };
  return (
    <View style={s.nav} accessibilityLabel="JobHunt sections">
      {NAV.map((item) => {
        const active = item.match(loc);
        const count = item.count ? counts[item.count] : undefined;
        return (
          <Pressable key={item.href} accessibilityRole="link" accessibilityState={{ selected: active }} accessibilityLabel={`${item.label}${count ? `, ${count}` : ''}`}
            onPress={() => { if (!active) router.replace(item.href as Href); }} style={s.navItem}>
            <View>
              <item.icon size={18} color={active ? colors.primary : colors.mutedForeground} />
              {count ? <T style={s.navCount}>{count}</T> : null}
            </View>
            <T numberOfLines={1} style={[s.navText, active && { color: colors.primary }]}>{item.label}</T>
            {active ? <View style={s.navBar} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A JobHunt page: back to the menu, the section tabs, then the page. The home is a tab root, so it has no Back (`back={false}`). */
export function PageFrame({ children, onRefresh, refreshing, scrollRef, back = true }: { children: ReactNode; onRefresh?: () => void; refreshing?: boolean; scrollRef?: React.Ref<ScrollViewInstance>; back?: boolean }) {
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} scrollRef={scrollRef}>
      {back ? <BackLink label="Back" fallback="/" /> : null}
      <JobHuntNav />
      {children}
    </Screen>
  );
}

export function SectionTitle({ kicker, title, sub, aside }: { kicker: string; title: string; sub?: string; aside?: ReactNode }) {
  return (
    <View style={s.title}>
      <T style={s.kicker}>{kicker}</T>
      <T accessibilityRole="header" style={s.h1}>{title}</T>
      {sub ? <T variant="small">{sub}</T> : null}
      {aside ? <View style={s.aside}>{aside}</View> : null}
    </View>
  );
}

export function SectionHeading({ title, sub, aside }: { title: string; sub?: string; aside?: ReactNode }) {
  return (
    <View style={s.headingRow}>
      <View style={s.flex}><T variant="h3" accessibilityRole="header">{title}</T>{sub ? <T variant="small">{sub}</T> : null}</View>
      {aside}
    </View>
  );
}

export function LoadingRows({ count = 3 }: { count?: number }) {
  return <View style={s.gap}>{Array.from({ length: count }, (_, i) => <Skeleton key={i} height={128} />)}</View>;
}

export function EmptyNotice({ title, body, href, action }: { title: string; body: string; href?: string; action?: string }) {
  return (
    <View style={[s.panel, s.empty]}>
      <T variant="h2">{title}</T>
      <T variant="small">{body}</T>
      {href && action ? <Button icon={ArrowRight} onPress={() => router.push(href as Href)} style={s.start}>{action}</Button> : null}
    </View>
  );
}

/** A panel, as the web's jobhunt-panel. */
export function JPanel({ title, sub, aside, children }: { title?: string; sub?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <View style={[s.panel, s.panelPad]}>
      {title ? <View style={s.headingRow}><View style={s.flex}><T variant="label">{title}</T>{sub ? <T style={s.tiny}>{sub}</T> : null}</View>{aside}</View> : null}
      {children}
    </View>
  );
}

/** Days left to apply. Urgency is said in words and an icon, never by colour alone. */
export function DeadlineChip({ date, lifecycle }: { date?: string | null; lifecycle?: CareerJob['lifecycle'] }) {
  if (!date) return <View style={[s.chip, { backgroundColor: colors.secondary }]}><CalendarClock size={14} color={colors.mutedForeground} /><T style={[s.chipText, { color: colors.mutedForeground }]}>{lifecycle === 'upcoming' ? 'Opening date not stated' : 'Last date not stated'}</T></View>;
  const left = daysUntil(date);
  const urgent = left >= 0 && left <= 7;
  const text = left < 0 ? `Closed ${shortDate(date)}` : left === 0 ? 'Closes today' : left === 1 ? 'Closes tomorrow' : `${left} days left · ${shortDate(date)}`;
  const [bg, fg] = urgent ? ['#e5532e1a', '#a33a1d'] : left < 0 ? [colors.secondary, colors.mutedForeground] : ['#e4f2f1', colors.ledger];
  return <View style={[s.chip, { backgroundColor: bg }]}><CalendarClock size={14} color={fg} /><T style={[s.chipText, { color: fg }]}>{text}</T></View>;
}

const MATCH_TONE: Record<CareerJob['match']['label'], { ring: string; bg: string; fg: string }> = {
  'Excellent match': { ring: colors.ledger, bg: '#e4f2f1', fg: colors.ledger },
  'Good match': { ring: colors.ledger, bg: '#e4f2f1', fg: colors.ledger },
  'Fair match': { ring: '#e8b04a', bg: '#e8b04a26', fg: colors.foreground },
  'Low match': { ring: colors.mutedForeground, bg: colors.secondary, fg: colors.mutedForeground },
  'Not eligible': { ring: colors.destructive, bg: '#dc26261a', fg: colors.destructive },
};

/** The profile match score as a ring with its label. */
export function MatchBadge({ match, size = 'md', showCaption = true }: { match: CareerJob['match']; size?: 'sm' | 'md' | 'lg'; showCaption?: boolean }) {
  const tone = MATCH_TONE[match.label];
  const r = size === 'lg' ? 26 : size === 'md' ? 20 : 15, w = size === 'sm' ? 4 : size === 'lg' ? 6 : 5, box = (r + w) * 2, c = 2 * Math.PI * r;
  return (
    <View style={s.row}>
      <View style={{ width: box, height: box }} accessibilityRole="image" accessibilityLabel={`${match.checked ? 'Profile match' : 'Estimated profile match'} ${match.score} out of 100: ${match.label}`}>
        <Svg width={box} height={box} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke={colors.secondary} strokeWidth={w} />
          <Circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke={tone.ring} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${(match.score / 100) * c} ${c}`} strokeOpacity={match.checked ? 1 : 0.55} />
        </Svg>
        <View style={s.ringCenter}><T style={[s.ringScore, { fontSize: size === 'lg' ? 18 : size === 'md' ? 14 : 11 }]}>{match.score}</T></View>
      </View>
      {showCaption ? (
        <View>
          <T style={[s.chipText, s.matchLabel, { backgroundColor: tone.bg, color: tone.fg }]}>{match.label}</T>
          <T style={s.tiny}>{match.checked ? 'Profile match' : 'Estimated · not read yet'}</T>
        </View>
      ) : null}
    </View>
  );
}

export function VerificationChip({ job }: { job: CareerJob }) {
  return job.verificationState === 'verified'
    ? <View style={[s.chip, { backgroundColor: '#e4f2f1' }]}><ShieldCheck size={14} color={colors.ledger} /><T style={[s.chipText, { color: colors.ledger }]}>Reviewed</T></View>
    : <View style={[s.chip, { backgroundColor: colors.secondary }]}><T style={[s.chipText, { color: colors.mutedForeground }]}>{job.noticeReading ? 'Read by AI' : 'Indexed'}</T></View>;
}

/** The student's eligibility for a notice, in words and an icon. */
export function EligibilityChip({ status }: { status: CareerJob['eligibility']['status'] }) {
  const [bg, fg] = status === 'eligible' ? ['#e4f2f1', colors.ledger] : status === 'not_eligible' ? ['#dc26261a', colors.destructive] : [colors.secondary, colors.foreground];
  return (
    <View style={[s.chip, { backgroundColor: bg }]}>
      {status === 'not_eligible' ? <X size={14} color={fg} /> : status === 'eligible' ? <Check size={14} color={fg} /> : null}
      <T style={[s.chipText, { color: fg }]}>{eligibilityLabel(status)}</T>
    </View>
  );
}

export function LifecycleChip({ lifecycle }: { lifecycle: CareerJob['lifecycle'] }) {
  return <View style={[s.chip, s.outline]}><T style={[s.chipText, { color: colors.mutedForeground }]}>{lifecycleLabel(lifecycle)}</T></View>;
}

function Fact({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <View style={s.fact}><Icon size={14} color={colors.mutedForeground} /><T numberOfLines={1} style={s.factText}>{children}</T></View>;
}

/** One notice in a list: who is hiring, the post, the facts a student scans for, then the actions. */
export function JobCard({ job, onSave, saving = false, footer }: { job: CareerJob; onSave?: () => void; saving?: boolean; footer?: ReactNode }) {
  const date = job.lifecycle === 'upcoming' ? job.openDate : job.closeDate;
  const place = job.locations.length ? job.locations.slice(0, 2).join(', ') + (job.locations.length > 2 ? ` +${job.locations.length - 2}` : '') : job.state || 'All India';
  const qualification = job.requiredQualificationLevels.length ? job.requiredQualificationLevels.map(labelFor).join(' or ') : '';
  return (
    <View style={[s.panel, s.panelPad]}>
      <Pressable accessibilityRole="link" accessibilityLabel={job.title} onPress={() => router.push(`/jobhunt/jobs/${job.id}` as Href)} style={s.cardHead}>
        <View style={s.initials}><T style={s.initialsText}>{authorityInitials(job.authority)}</T></View>
        <View style={s.flex}>
          <T numberOfLines={2} style={s.cardTitle}>{job.title}</T>
          <T numberOfLines={1} style={s.authority}>{job.authority}</T>
        </View>
        <View style={s.cardMatch}>
          <MatchBadge match={job.match} size="sm" showCaption={false} />
          <T style={s.matchCaption}>{job.match.label}</T>
        </View>
      </Pressable>
      <View style={s.facts}>
        <Fact icon={MapPin}>{place}</Fact>
        {job.vacancies ? <Fact icon={Users}>{`${job.vacancies.toLocaleString('en-IN')} ${job.vacancies === 1 ? 'vacancy' : 'vacancies'}`}</Fact> : null}
        {qualification ? <Fact icon={GraduationCap}>{qualification}</Fact> : null}
        {job.payRange ? <Fact icon={IndianRupee}>{job.payRange.replace(/^₹\s*/, '')}</Fact> : null}
      </View>
      <View style={s.chips}>
        {date || job.lifecycle === 'open' || job.lifecycle === 'upcoming' ? <DeadlineChip date={date} lifecycle={job.lifecycle} /> : null}
        <LifecycleChip lifecycle={job.lifecycle} />
        <EligibilityChip status={job.eligibility.status} />
      </View>
      <View style={s.cardFoot}>
        <View style={s.footLeft}>
          <View style={s.row}>
            {job.verificationState === 'verified' ? <ShieldCheck size={14} color={colors.ledger} /> : null}
            <T style={s.tiny}>{job.verificationState === 'verified' ? 'Reviewed by our team' : job.noticeReading ? 'Details read by AI' : 'Details not checked yet'}</T>
          </View>
          <Pressable accessibilityRole="link" accessibilityLabel="Official notice, opens in the browser" onPress={() => openUrl(job.officialNoticeUrl)} hitSlop={6} style={s.row}>
            <T style={s.link}>Official notice</T><ExternalLink size={14} color={colors.primary} />
          </Pressable>
        </View>
        <View style={s.row}>
          {footer}
          {onSave ? (
            <Button variant={job.saved ? 'secondary' : 'outline'} size="sm" icon={job.saved ? BookmarkCheck : Bookmark} onPress={onSave} disabled={saving}
              label={job.saved ? `Remove ${job.title} from saved` : `Save ${job.title}`}>{saving ? 'Saving…' : job.saved ? 'Saved' : 'Save'}</Button>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export type BarDatum = { key: string; label: string; value: number; detail: string };

/** Vertical bars over ordered buckets; the label carries every value for screen readers. */
export function ColumnChart({ data, label, height = 140 }: { data: BarDatum[]; label: string; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View accessibilityRole="image" accessibilityLabel={`${label}: ${data.map((d) => `${d.label} ${d.detail}`).join(', ')}`}>
      <View style={[s.columns, { height }]}>
        {data.map((d) => (
          <View key={d.key} style={s.column}>
            {d.value ? <T style={s.columnValue}>{d.value}</T> : null}
            <View style={[s.columnBar, { height: `${(d.value / max) * 80}%`, minHeight: d.value ? 3 : 0 }]} />
          </View>
        ))}
      </View>
      <View style={s.columnLabels}>{data.map((d, i) => <T key={d.key} numberOfLines={1} style={s.columnLabel}>{i % 2 === 0 || data.length <= 6 ? d.label : ''}</T>)}</View>
    </View>
  );
}

/** Horizontal bars for a ranked or ordered list, labelled directly with their values. */
export function BarList({ rows, label, total }: { rows: BarDatum[]; label: string; total?: number }) {
  const max = total ?? Math.max(1, ...rows.map((row) => row.value));
  return (
    <View style={s.gap} accessibilityLabel={label}>
      {rows.map((row) => (
        <View key={row.key} accessibilityLabel={`${row.label}: ${row.detail}`}>
          <View style={s.barHead}><T numberOfLines={1} style={[s.factText, s.flex]}>{row.label}</T><T style={s.barValue}>{row.value.toLocaleString('en-IN')}</T></View>
          <View style={s.barTrack}><View style={[s.barFill, { width: `${max ? (row.value / max) * 100 : 0}%` }]} /></View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gap: { gap: space.md },
  tiny: { fontSize: 11, color: colors.mutedForeground },
  nav: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border },
  navItem: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  navText: { fontSize: 10, fontFamily: fonts.bold, color: colors.mutedForeground },
  navCount: { position: 'absolute', right: -10, top: -6, minWidth: 16, borderRadius: 8, backgroundColor: colors.accent, color: colors.white, fontSize: 10, fontFamily: fonts.bold, lineHeight: 16, textAlign: 'center', paddingHorizontal: 3, overflow: 'hidden' },
  navBar: { position: 'absolute', left: 6, right: 6, bottom: 0, height: 3, borderRadius: 2, backgroundColor: colors.accent },
  title: { gap: 6 },
  kicker: { fontSize: 12, fontFamily: fonts.bold, color: colors.accent },
  h1: { fontFamily: fonts.black, fontSize: 27, lineHeight: 32, color: colors.primary },
  aside: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  headingRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card },
  panelPad: { padding: space.lg, gap: space.md },
  empty: { padding: space.xl + 4, gap: space.sm },
  start: { alignSelf: 'flex-start', marginTop: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  outline: { borderWidth: 1, borderColor: colors.border },
  chipText: { fontSize: 12, fontFamily: fonts.bold, fontVariant: ['tabular-nums'] },
  matchLabel: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 2, overflow: 'hidden', alignSelf: 'flex-start' },
  ringCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ringScore: { fontFamily: fonts.bold, color: colors.foreground, fontVariant: ['tabular-nums'] },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  initials: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: '#202b6f12', alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, color: colors.primary },
  authority: { marginTop: 2, fontSize: 14, color: '#161b3bcc' },
  cardMatch: { alignItems: 'center', maxWidth: 72 },
  matchCaption: { marginTop: 4, fontSize: 11, lineHeight: 13, fontFamily: fonts.bold, color: colors.mutedForeground, textAlign: 'center' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  factText: { fontSize: 13, color: '#161b3bcc' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cardFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, borderTopWidth: 1, borderTopColor: '#e0d9ccb3', paddingTop: 10 },
  footLeft: { gap: 4, flexShrink: 1 },
  link: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  columnValue: { fontSize: 10, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  columnBar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.primary },
  columnLabels: { flexDirection: 'row', gap: 6, marginTop: 6 },
  columnLabel: { flex: 1, fontSize: 10, color: colors.mutedForeground, textAlign: 'center' },
  barHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  barValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, fontVariant: ['tabular-nums'] },
  barTrack: { height: 8, marginTop: 4, borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.primary, opacity: 0.85 },
});
