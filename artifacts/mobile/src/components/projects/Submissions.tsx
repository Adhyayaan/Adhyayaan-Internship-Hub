import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { AlertCircle, ArrowUpRight, Check, ChevronDown, Crosshair, ExternalLink, Info, MessageCircleQuestion, Sparkles, type LucideIcon } from 'lucide-react-native';
import { keyFocus, scoreBand, type AiEvaluation, type ScoreBand, type SubmissionRow } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { T } from '../../ui/Text';
import { FileRow } from './FileBits';

// Port of components/projects/submissions.tsx.

// RN's URL has no protocol getter, so the check is a pattern; the server validated the link when it was saved.
export const validUrl = (v: string) => /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(v);
const shortDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
};

function Chip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'muted' | 'accent' }) {
  return (
    <View style={[s.chip, tone === 'accent' && s.chipAccent]}>
      {typeof children === 'string' ? <T style={[s.chipText, tone === 'muted' && s.muted, tone === 'accent' && { color: colors.accent }]}>{children}</T> : children}
    </View>
  );
}

function ReviewChip({ review }: { review: SubmissionRow['review'] }) {
  if (!review) return <Chip tone="muted">Mentor review</Chip>;
  if (review.status === 'pending') return <Chip><View style={s.rowCenter}><ActivityIndicator size="small" color={colors.primary} /><T style={s.chipText}>Reviewing…</T></View></Chip>;
  if (review.status === 'failed') return <Chip><View style={s.rowCenter}><AlertCircle size={14} color={colors.accent} /><T style={[s.chipText, s.muted]}>Not available</T></View></Chip>;
  if (!review.evaluation) return <Chip tone="muted">Pull to refresh</Chip>;
  const score = review.evaluation.overallScore;
  return <Chip tone="accent">{score === null ? 'Not scored' : `${score}/100`}</Chip>;
}

function ScoreRing({ score }: { score: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={128} height={128} viewBox="0 0 112 112" accessibilityLabel={`AI review score ${score} out of 100`}>
      <Circle cx="56" cy="56" r={r} fill="none" stroke={colors.secondary} strokeWidth="10" />
      {score > 0 && <Circle cx="56" cy="56" r={r} fill="none" stroke={colors.accent} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} rotation={-90} origin="56, 56" />}
      <SvgText x="56" y="62" textAnchor="middle" fill={colors.primary} fontSize="30" fontFamily={fonts.bold}>{score}</SvgText>
      <SvgText x="56" y="80" textAnchor="middle" fill={colors.mutedForeground} fontSize="12" fontFamily={fonts.regular}>/ 100</SvgText>
    </Svg>
  );
}

const bandStyle: Record<ScoreBand, { bar: string; label: string | null; bg: string; fg: string }> = {
  strong: { bar: colors.ledger, label: null, bg: '', fg: '' },
  fair: { bar: colors.turmeric, label: null, bg: '', fg: '' },
  attention: { bar: colors.accent, label: 'Needs attention', bg: '#e5532e1a', fg: colors.accent },
  focus: { bar: colors.accent, label: 'Focus area', bg: '#c7232e1a', fg: colors.destructive },
};

/** A bar in five equal segments, so a score reads at a glance in fifths. */
function SegmentedBar({ score, max, band }: { score: number; max: number; band: ScoreBand }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (score / max) * 100)) : 0;
  return (
    <View style={s.segments} importantForAccessibility="no-hide-descendants">
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={s.segment}><View style={{ height: '100%', width: `${Math.max(0, Math.min(100, (pct - i * 20) * 5))}%`, backgroundColor: bandStyle[band].bar }} /></View>
      ))}
    </View>
  );
}

const feedbackTabs: Array<{ id: 'improve' | 'strengths' | 'questions' | 'limits'; label: string; Icon: LucideIcon; tone: string; empty: string }> = [
  { id: 'improve', label: 'To improve', Icon: ArrowUpRight, tone: colors.accent, empty: 'No improvements were listed.' },
  { id: 'strengths', label: 'Strengths', Icon: Check, tone: colors.ledger, empty: 'No strengths were listed.' },
  { id: 'questions', label: 'Guide questions', Icon: MessageCircleQuestion, tone: colors.primary, empty: 'No questions were suggested.' },
  { id: 'limits', label: 'Not checked', Icon: Info, tone: colors.mutedForeground, empty: 'The AI did not report any limits.' },
];

function FeedbackTabs({ ev }: { ev: AiEvaluation }) {
  const [tab, setTab] = useState<(typeof feedbackTabs)[number]['id']>('improve');
  const lists = { improve: ev.improvements, strengths: ev.strengths, questions: ev.guideQuestions, limits: ev.limitations };
  const current = feedbackTabs.find((t) => t.id === tab)!;
  const items = lists[tab];
  return (
    <Card style={s.gapMd}>
      <View accessibilityRole="tablist" style={s.wrapRow}>
        {feedbackTabs.map(({ id, label, Icon, tone }) => {
          const selected = id === tab;
          return (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => setTab(id)} style={[s.tab, selected && s.tabOn]}>
              <Icon size={16} color={tone} />
              <T style={[s.tabText, selected && { color: colors.primary }]}>{label}</T>
              <View style={s.count}><T style={s.countText}>{lists[id].length}</T></View>
            </Pressable>
          );
        })}
      </View>
      {tab === 'questions' && items.length > 0 ? <T variant="small">Your guide may ask questions like these. Practise explaining your answers in your own words.</T> : null}
      {items.length ? items.map((item, i) => (
        <View key={i} style={s.feedItem}>
          <View style={s.feedIcon}><current.Icon size={16} color={current.tone} /></View>
          <T style={s.feedText}>{item}</T>
        </View>
      )) : <T variant="small">{current.empty}</T>}
    </Card>
  );
}

function Criterion({ c }: { c: AiEvaluation['criteria'][number] }) {
  const [open, setOpen] = useState(false);
  const band = scoreBand(c.score, c.maxScore);
  const pct = c.maxScore > 0 ? Math.round((c.score / c.maxScore) * 100) : 0;
  const { label, bg, fg } = bandStyle[band];
  return (
    <View style={s.criterion}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`${c.criterion}, ${c.score} of ${c.maxScore}, ${pct}%${label ? `, ${label}` : ''}`} style={s.critHead}>
        <View style={s.critTop}>
          <T style={s.critName}>{c.criterion}</T>
          {label ? <View style={[s.band, { backgroundColor: bg }]}><T style={[s.bandText, { color: fg }]}>{label}</T></View> : null}
          <ChevronDown size={16} color={colors.mutedForeground} style={open ? s.flip : undefined} />
        </View>
        <SegmentedBar score={c.score} max={c.maxScore} band={band} />
        <T variant="small" style={s.tiny}>{c.score}/{c.maxScore} · {pct}%</T>
      </Pressable>
      {open ? (
        <View style={s.critBody}>
          <T style={s.feedText}>{c.feedback}</T>
          {c.evidence ? <T variant="small" style={s.evidence}><T variant="small" style={s.bold}>Evidence · </T>{c.evidence}</T> : null}
        </View>
      ) : null}
    </View>
  );
}

function AiReview({ review }: { review: NonNullable<SubmissionRow['review']> }) {
  if (review.status === 'pending') return <View accessibilityRole="progressbar" style={s.note}><ActivityIndicator size="small" color={colors.accent} /><T variant="small" style={s.flex}>The AI review is being prepared. This page updates by itself.</T></View>;
  if (review.status === 'failed') return <View style={s.note}><AlertCircle size={16} color={colors.accent} /><T variant="small" style={s.flex}>The AI review could not be completed. Your guide can run it again. Your files are saved.</T></View>;
  if (!review.evaluation) return <View style={s.note}><AlertCircle size={16} color={colors.accent} /><T variant="small" style={s.flex}>Your AI review is ready, but this page could not load it. Pull down to refresh.</T></View>;
  const ev = review.evaluation;
  const focus = keyFocus(ev.criteria);
  return (
    <View style={s.gapLg}>
      <Card style={s.scoreCard}>
        {ev.overallScore === null ? <T variant="h3" style={s.notScored}>Not scored</T> : <ScoreRing score={ev.overallScore} />}
        <View style={s.rowCenter}><Sparkles size={16} color={colors.accent} /><T variant="h3">AI review score</T></View>
        <T variant="small" style={s.centerText}>A draft to learn from, not an official grade. Your guide makes the final decision.</T>
      </Card>
      <Card style={s.gapMd}>
        <T variant="mono" style={s.overline}>SUMMARY</T>
        <View style={s.summary}><T style={s.summaryText}>{ev.summary}</T></View>
        {focus ? (
          <View style={s.focus}><Crosshair size={14} color={colors.ledger} /><T style={s.focusText}>Key focus: {focus.criterion}</T></View>
        ) : null}
      </Card>
      {ev.criteria.length > 0 ? (
        <Card style={s.gapSm}>
          <T variant="h3">Scores by rubric criterion</T>
          <T variant="small">Open a criterion to read its feedback and evidence.</T>
          {ev.criteria.map((c, i) => <Criterion key={i} c={c} />)}
        </Card>
      ) : null}
      <FeedbackTabs ev={ev} />
    </View>
  );
}

function SubmissionDetail({ row }: { row: SubmissionRow }) {
  const [showReflection, setShowReflection] = useState(false);
  return (
    <View style={s.detail}>
      <View style={s.wrapRow}>
        <T style={s.bold}>Your submission <T variant="small">· {row.files.length} {row.files.length === 1 ? 'file' : 'files'}</T></T>
        {row.projectUrl && validUrl(row.projectUrl) ? (
          <Pressable onPress={() => Linking.openURL(row.projectUrl)} accessibilityRole="link" style={s.link} hitSlop={6}>
            <ExternalLink size={16} color={colors.primary} /><T style={s.linkText}>Open project link</T>
          </Pressable>
        ) : null}
      </View>
      {/* shortcut: files are listed but not opened; downloading needs authenticated saving (expo-file-system + sharing), add it with Mentorship attachments */}
      {row.files.length ? row.files.map((f) => <FileRow key={f.id} name={f.fileName} size={f.size} archive={f.isArchive} />) : <T variant="small">No files were attached.</T>}
      {row.reflection ? (
        <View style={s.reflection}>
          <Pressable onPress={() => setShowReflection((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showReflection }} style={s.reflectionHead}>
            <T style={s.bold}>Your reflection</T><ChevronDown size={16} color={colors.mutedForeground} style={showReflection ? s.flip : undefined} />
          </Pressable>
          {showReflection ? <T style={s.feedText}>{row.reflection}</T> : null}
        </View>
      ) : null}
      {!row.review ? <T variant="small">Your mentor will review this work. This is a submission, not approval or certification.</T> : <AiReview review={row.review} />}
    </View>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return <View style={s.meta}><T variant="small" style={s.tiny}>{label}</T>{children}</View>;
}

export function SubmissionsList({ rows, openRow, onToggle }: { rows: SubmissionRow[]; openRow: string | null; onToggle: (key: string) => void }) {
  const ready = rows.filter((r) => r.review?.status === 'ready' && r.review.evaluation).length;
  const pending = rows.filter((r) => r.review?.status === 'pending').length;
  return (
    <Card style={s.list}>
      <View style={s.listHead}>
        <T variant="h2" accessibilityRole="header">Your submissions</T>
        <T variant="small">{rows.length} submitted · {ready} AI {ready === 1 ? 'review' : 'reviews'} ready{pending ? ` · ${pending} in progress` : ''}</T>
      </View>
      {rows.map((row) => {
        const open = openRow === row.key;
        return (
          <View key={row.key} style={s.item}>
            <View style={[s.itemHead, open && { backgroundColor: colors.card }]}>
              <T style={s.kind}>{row.kind === 'guide' ? 'GUIDE PROJECT' : 'PATHWAY REFLECTION'}</T>
              <T style={s.bold}>{row.title}</T>
              <T variant="small">{row.course} · {row.status}</T>
              <View style={s.metaRow}>
                <Meta label="Submitted"><Chip>{`${row.submittedAt ? shortDate(row.submittedAt) : '—'}${row.version > 1 ? ` · v${row.version}` : ''}`}</Chip></Meta>
                <Meta label="Files"><Chip>{String(row.files.length)}</Chip></Meta>
                <Meta label="AI review score"><ReviewChip review={row.review} /></Meta>
              </View>
              <Button variant="outline" size="sm" onPress={() => onToggle(row.key)} style={[s.toggle, open && s.toggleOn]} label={`${open ? 'Hide' : 'View'} ${row.title}`}>
                <View style={s.rowCenter}><T style={s.toggleText}>{open ? 'Hide' : 'View'}</T><ChevronDown size={16} color={colors.foreground} style={open ? s.flip : undefined} /></View>
              </Button>
            </View>
            {open ? <SubmissionDetail row={row} /> : null}
          </View>
        );
      })}
    </Card>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  muted: { color: colors.mutedForeground },
  bold: { fontFamily: fonts.bold, color: colors.primary },
  tiny: { fontSize: 11, lineHeight: 15 },
  flip: { transform: [{ rotate: '180deg' }] },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  gapSm: { gap: space.sm },
  gapMd: { gap: space.md },
  gapLg: { gap: space.lg },
  centerText: { textAlign: 'center' },
  chip: { minHeight: 28, justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: 10 },
  chipAccent: { backgroundColor: '#e5532e1a' },
  chipText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.primary },
  list: { padding: 0, overflow: 'hidden' },
  listHead: { gap: 2, paddingHorizontal: space.lg, paddingVertical: space.lg, backgroundColor: '#2c6d6a12', borderBottomWidth: 1, borderBottomColor: colors.border },
  item: { borderBottomWidth: 1, borderBottomColor: colors.border },
  itemHead: { padding: space.lg, gap: 2 },
  kind: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 0.5, color: colors.accent },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginTop: space.md },
  meta: { gap: 4, alignItems: 'flex-start' },
  toggle: { alignSelf: 'flex-end', marginTop: space.md, minHeight: 40, backgroundColor: colors.card },
  toggleOn: { borderColor: '#f0a91980', backgroundColor: '#f0a9191a' },
  toggleText: { fontFamily: fonts.bold, fontSize: 13 },
  detail: { gap: space.md, padding: space.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#eee7d840' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto', minHeight: 36 },
  linkText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  reflection: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: space.md, paddingBottom: space.sm },
  reflectionHead: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, borderRadius: radius.lg, backgroundColor: colors.card, padding: space.lg },
  scoreCard: { alignItems: 'center', gap: space.sm },
  notScored: { height: 128, textAlignVertical: 'center' },
  overline: { fontSize: 11, letterSpacing: 1.8, color: colors.mutedForeground },
  summary: { borderLeftWidth: 4, borderLeftColor: '#e5532e80', backgroundColor: '#eee7d866', borderTopRightRadius: radius.lg, borderBottomRightRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.md },
  summaryText: { fontSize: 15, lineHeight: 26 },
  focus: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#2c6d6a40', backgroundColor: '#2c6d6a0f', borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: 4 },
  focusText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, lineHeight: 17, color: colors.ledger },
  criterion: { borderTopWidth: 1, borderTopColor: colors.border },
  critHead: { gap: 6, paddingVertical: space.md },
  critTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  critName: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.primary },
  band: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  bandText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15 },
  segments: { flexDirection: 'row', height: 8, gap: 2 },
  segment: { flex: 1, overflow: 'hidden', borderRadius: 2, backgroundColor: colors.secondary },
  critBody: { gap: space.sm, marginBottom: space.md, borderRadius: radius.lg, backgroundColor: '#eee7d866', paddingHorizontal: space.lg, paddingVertical: space.md },
  evidence: { borderLeftWidth: 2, borderLeftColor: '#e5532e66', paddingLeft: space.md },
  tab: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.full, paddingHorizontal: space.md },
  tabOn: { borderColor: '#e5532e66', backgroundColor: '#e5532e1a' },
  tabText: { fontFamily: fonts.bold, fontSize: 12, color: colors.mutedForeground },
  count: { borderRadius: radius.full, backgroundColor: colors.background, paddingHorizontal: 6 },
  countText: { fontSize: 10, lineHeight: 14, color: colors.mutedForeground },
  feedItem: { flexDirection: 'row', gap: space.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md },
  feedIcon: { width: 28, height: 28, borderRadius: radius.sm, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  feedText: { flex: 1, fontSize: 14, lineHeight: 22, color: '#161b3bd9' },
});
