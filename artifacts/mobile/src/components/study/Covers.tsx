import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Pattern, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { ArrowRight, BookOpen, BookOpenCheck, CheckCircle2, ClipboardList, Clock3, FileText, Footprints, Glasses, Hand, LockKeyhole, MapPin, ShieldAlert, Shirt, type LucideIcon } from 'lucide-react-native';
import type { Enrollment } from '@workspace/api-client-react';
import type { StudyText } from '../../shared';
import { fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import type { Book, coverStats } from './book';
import { serif, stageColors } from './design';
import { Intro } from './Parts';
import { StudyImage } from './StudyImage';

// Ports of the web's design covers (components/study/designs/*.tsx and their CSS), laid out as the web does
// below 640px: the artwork sits above the copy. The default design's cover stays in Reader.tsx.
// shortcut: the design fonts (Kalam, Source Serif, IBM Plex, JetBrains Mono) are not bundled; the system serif and
// monospace stand in. Bundle them with @expo-google-fonts if the books must match the website exactly.

export type DesignCoverProps = {
  book: Book; st: ReturnType<typeof coverStats>; t: StudyText; enrollment?: Enrollment; previewMode: boolean; onOpen: (lessonId: string) => void;
};

function pacingNote({ t, enrollment, previewMode }: DesignCoverProps) {
  if (previewMode) return null;
  return enrollment ? t.pacingEnrolled(enrollment.hours) : `${t.readFreely} ${t.joinPathway} ${t.joinPathwayTail}`;
}

export function Primary({ props, bg, fg, rounded = 8, mono }: { props: DesignCoverProps; bg: string; fg: string; rounded?: number; mono?: boolean }) {
  const { st, t, onOpen } = props;
  if (!st.resume) return null;
  return (
    <Pressable onPress={() => onOpen(st.resume!.lesson.id)} accessibilityRole="button"
      style={({ pressed }) => [s.primary, { backgroundColor: bg, borderRadius: rounded }, pressed && { opacity: 0.85 }]}>
      <T style={[s.primaryText, { color: fg }, mono && { fontFamily: fonts.mono }]}>{st.latest ? t.resumeReading : t.startReading}</T>
      <ArrowRight size={16} color={fg} />
    </Pressable>
  );
}

function Gradient({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none">
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="0.6" y2="1"><Stop offset="0" stopColor={from} /><Stop offset="0.75" stopColor={to} /></LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const Detail = ({ icon: Icon, color, children }: { icon: LucideIcon; color: string; children: ReactNode }) =>
  <View style={s.detail}><Icon size={16} color={color} /><T style={s.detailText}>{children}</T></View>;

// ---------- Survey fieldbook and business ledger ----------

const FIELD = {
  'survey-fieldbook': { from: '#20406a', to: '#132840', gold: '#f5d591', btnFg: '#172c42', icon: '#8f3f2d', overline: MapPin },
  'business-ledger': { from: '#7a1d18', to: '#4a0f0c', gold: '#e9cf8f', btnFg: '#3b0c09', icon: '#a3361f', overline: BookOpenCheck },
} as const;

function LedgerPage({ t }: { t: StudyText }) {
  const rows: [string, string, string, string][] = [
    ['01 Apr', 'Balance b/d', '1,48,500', ''], ['06 Apr', 'Green Valley School', '18,000', ''], ['07 Apr', 'Rent', '', '15,000'],
    ['08 Apr', 'Sales (UPI)', '14,160', ''], ['20 Apr', 'GST paid, March', '', '18,400'], ['24 Apr', 'Salary', '', '18,000'],
  ];
  return (
    <View style={s.ledgerPage} accessible accessibilityRole="image" accessibilityLabel={t.ledgerArt}>
      <View style={s.ledgerMargin} />
      <View style={s.ledgerTitle}><T style={s.ledgerTitleText}>Bank account</T><T style={s.ledgerMonth}>April 2026</T></View>
      {[['Date', 'Particulars', 'Dr ₹', 'Cr ₹'], ...rows].map((row, i) => (
        <View key={i} style={s.ledgerRow}>
          <T style={[s.ledgerCell, s.ledgerDate, i === 0 && s.ledgerHead]}>{row[0]}</T>
          <T style={[s.ledgerCell, s.flex, i === 0 && s.ledgerHead]}>{row[1]}</T>
          <T style={[s.ledgerCell, s.ledgerAmt, { color: i === 0 ? '#4d5d57' : '#1d4e89' }, i === 0 && s.ledgerHead]}>{row[2]}</T>
          <T style={[s.ledgerCell, s.ledgerAmt, { color: i === 0 ? '#4d5d57' : '#a3361f' }, i === 0 && s.ledgerHead]}>{row[3]}</T>
        </View>
      ))}
      <View style={s.stamp}><T style={s.stampText}>BALANCED</T></View>
    </View>
  );
}

export function FieldbookCover(props: DesignCoverProps & { layoutId: keyof typeof FIELD }) {
  const { book, st, t, layoutId, previewMode } = props;
  const look = FIELD[layoutId];
  const ledger = layoutId === 'business-ledger';
  const stripe = stageColors(layoutId);
  const [title, ...subtitle] = book.title.split(': ');
  const level = book.frontMatter?.level === 'from_scratch' ? t.startsFromScratch : book.frontMatter ? t.someBackground : null;
  const pacing = pacingNote(props);
  const Over = look.overline;
  return (
    <View style={[s.fieldCover, ledger && { borderColor: '#d6d2c2', borderRadius: 14 }]}>
      <View style={s.hero}>
        <Gradient id={`fb-${layoutId}`} from={look.from} to={look.to} />
        {ledger ? <><View style={[s.gilt, { left: 18, width: 2 }]} /><View style={[s.gilt, { left: 24, width: 1 }]} /></> : null}
        {ledger ? <LedgerPage t={t} /> : <StudyImage name="community-survey-fieldwork.webp" alt={t.fieldworkAlt} ratio={2} fit="cover" style={{ backgroundColor: '#7f9074' }} />}
        <View style={[s.heroCopy, ledger && { paddingLeft: 38 }]}>
          <View style={s.overline}><Over size={16} color={look.gold} /><T style={[s.overlineText, { color: look.gold }]}>{ledger ? t.ledgerOverline : t.fieldbookOverline}</T></View>
          <T style={s.display} accessibilityRole="header">{title}</T>
          {subtitle.length ? <T style={[s.subtitle, { color: look.gold }]}>{subtitle.join(': ')}</T> : null}
          <Intro text={book.introduction} t={t} color="#e4ebf4" linkColor={look.gold} />
          <Primary props={props} bg={look.gold} fg={look.btnFg} />
        </View>
        {stripe && !ledger ? <View style={s.stripe}>{stripe.map((c) => <View key={c} style={[s.flex, { backgroundColor: c }]} />)}</View> : null}
      </View>
      <View style={s.details}>
        <Detail icon={BookOpen} color={look.icon}><T style={s.bold}>{st.chapters}</T> {t.chapterWord(st.chapters)}</Detail>
        <Detail icon={FileText} color={look.icon}><T style={s.bold}>{st.lessons}</T> {t.lessonWord(st.lessons)}</Detail>
        <Detail icon={Clock3} color={look.icon}>{t.readingTime(st.minutes)}</Detail>
        {level ? <Detail icon={CheckCircle2} color={look.icon}>{level}</Detail> : null}
      </View>
      {!previewMode ? (
        <View style={[s.details, s.progressRow]}>
          <T style={s.detailText}>{t.readOfTotal(st.read, st.lessons)}</T>
          {st.nextUnread ? <Pressable onPress={() => props.onOpen(st.nextUnread!.lesson.id)} accessibilityRole="link" hitSlop={8}><T style={[s.detailText, s.link]}>{t.nextLesson}</T></Pressable> : null}
          {pacing ? <Detail icon={ClipboardList} color={look.icon}>{pacing}</Detail> : null}
          {book.scope === 'guide' ? <Detail icon={LockKeyhole} color={look.icon}>{t.guideCurated}</Detail> : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------- Python notebook ----------

const NB = { bg: '#0F1B2A', chrome: '#0A1420', line: '#22364D', text: '#D7E1EC', muted: '#7F93A8', amber: '#F2A93B', teal: '#16A394', prompt: '#5B7590' };

function Cell({ n, out, children }: { n: number; out?: boolean; children: ReactNode }) {
  return (
    <View style={s.cell}>
      <T style={[s.prompt, out && { color: NB.amber }]} importantForAccessibility="no">{out ? 'Out' : 'In'} [{n}]:</T>
      <View style={s.flex}>{children}</View>
    </View>
  );
}

export function NotebookCover(props: DesignCoverProps) {
  const { book, st, t, previewMode } = props;
  const bar = 24;
  const filled = Math.round((st.pct / 100) * bar);
  const level = book.frontMatter?.level === 'from_scratch' ? 'beginner · no coding needed' : book.frontMatter ? 'some background' : 'self-paced';
  const pacing = pacingNote(props);
  const heads = ['chapters', 'lessons', 'videos', 'reading'];
  const values = [String(st.chapters), String(st.lessons), String(st.videos), t.readingTime(st.minutes)];
  return (
    <View style={s.nb}>
      <View style={s.nbChrome}>
        {['#ff5f57', '#febc2e', '#28c840'].map((c) => <View key={c} style={[s.dot, { backgroundColor: c }]} />)}
        <T numberOfLines={1} style={s.nbTab}>course_{book.courseId}_study_book.ipynb</T>
      </View>
      <View style={s.nbBody}>
        <Cell n={1}>
          <T style={[s.mono, { color: NB.muted }]}># Study book · {level}</T>
          <T style={s.nbTitle} accessibilityRole="header">{book.title}</T>
        </Cell>
        <Cell n={1} out><Intro text={book.introduction} t={t} color="#C3D0DD" linkColor="#7FD8CC" /></Cell>
        <Cell n={2}><T style={[s.mono, { color: NB.text }]}><T style={[s.mono, { color: NB.amber }]}>book</T>.summary()</T></Cell>
        <Cell n={2} out>
          <View style={s.df}>
            {heads.map((h, i) => (
              <View key={h} style={s.dfCol}>
                <T style={[s.dfCell, s.dfHead]}>{h}</T>
                <T style={[s.dfCell, { color: NB.text }]}>{values[i]}</T>
              </View>
            ))}
          </View>
        </Cell>
        {previewMode ? <Cell n={3} out><T style={[s.mono, { color: NB.muted }]}># read-only learner preview: progress is not recorded</T></Cell> : (
          <>
            <Cell n={3}><T style={[s.mono, { color: NB.text }]}>progress = <T style={[s.mono, { color: NB.amber }]}>read</T> / <T style={[s.mono, { color: NB.amber }]}>lessons</T></T></Cell>
            <Cell n={3} out>
              <T style={[s.mono, { color: NB.text }]} accessibilityLabel={`${st.pct}% read: ${st.read} of ${st.lessons} lessons`}>
                <T style={[s.mono, { color: NB.teal }]}>{'█'.repeat(filled)}</T><T style={[s.mono, { color: '#2A3F57' }]}>{'░'.repeat(bar - filled)}</T> {st.pct}%
                <T style={[s.mono, { color: NB.muted }]}> ({st.read}/{st.lessons} lessons, {st.chaptersDone}/{st.chapters} chapters)</T>
              </T>
              {st.nextUnread ? (
                <Pressable onPress={() => props.onOpen(st.nextUnread!.lesson.id)} accessibilityRole="link" style={{ marginTop: 6 }}>
                  <T style={[s.mono, { color: NB.muted }]}># next: <T style={[s.mono, s.link, { color: '#7FD8CC' }]}>{st.nextUnread.lesson.title}</T></T>
                </Pressable>
              ) : null}
            </Cell>
          </>
        )}
        <View style={s.nbIndent}>
          <Primary props={props} bg={NB.teal} fg="#04221F" mono />
          {pacing ? <T style={[s.small, { color: NB.text, opacity: 0.8 }]}>{pacing}</T> : null}
          {book.scope === 'guide' ? <View style={s.detail}><LockKeyhole size={16} color={NB.text} /><T style={[s.small, { color: NB.text }]}>Guide-curated edition</T></View> : null}
        </View>
      </View>
    </View>
  );
}

// ---------- Lab SOP ----------

const SOP = { ink: '#102A33', accent: '#146C94', hazard: '#E8772E', rule: '#C9D6DC', soft: '#F3F7F8', label: '#4B6470' };
const PPE: { icon: LucideIcon; label: string }[] = [
  { icon: Shirt, label: 'Lab coat' }, { icon: Hand, label: 'Gloves' }, { icon: Glasses, label: 'Eye protection' }, { icon: Footprints, label: 'Closed shoes' },
];

/** One colony appears for each lesson read, placed by a fixed pattern so it never jumps (web lab-sop.tsx). */
function PetriDish({ read, total }: { read: number; total: number }) {
  const colonies = Array.from({ length: total }, (_, i) => {
    const angle = i * 2.39996;
    const r = 14 + 46 * Math.sqrt((i + 0.5) / Math.max(total, 1));
    return { x: 80 + r * Math.cos(angle), y: 80 + r * Math.sin(angle), r: 3.2 + ((i * 7) % 5) * 0.55 };
  });
  return (
    <Svg viewBox="0 0 160 160" width={144} height={144} accessibilityLabel={`${read} of ${total} lessons read`}>
      <Circle cx={80} cy={80} r={76} fill="#fff" stroke="#9FB8C2" strokeWidth={3} />
      <Circle cx={80} cy={80} r={69} fill="#F7EED3" stroke="#E6D8AE" strokeWidth={1} />
      {colonies.map((c, i) => i < read
        ? <Circle key={i} cx={c.x} cy={c.y} r={c.r} fill="#E9A15A" stroke="#B86B2A" strokeWidth={1} />
        : <Circle key={i} cx={c.x} cy={c.y} r={c.r} fill="none" stroke="#E2D3A6" strokeWidth={0.8} strokeDasharray="1.5 1.5" />)}
      <SvgText x={80} y={152} textAnchor="middle" fontSize={10} fill={SOP.label} fontFamily={fonts.mono}>{read}/{total}</SvgText>
    </Svg>
  );
}

function Hazard() {
  return (
    <Svg width="100%" height={10} importantForAccessibility="no-hide-descendants">
      <Defs>
        <Pattern id="hazard" width={24} height={24} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <Rect width={12} height={24} fill={SOP.hazard} /><Rect x={12} width={12} height={24} fill="#1F2328" />
        </Pattern>
      </Defs>
      <Rect width="100%" height={10} fill="url(#hazard)" />
    </Svg>
  );
}

export function SopCover(props: DesignCoverProps) {
  const { book, st, previewMode } = props;
  const prerequisites = book.frontMatter?.prerequisites.length ?? 0;
  const pacing = pacingNote(props);
  const control: [string, string][] = [
    ['Document', `SOP-${book.courseId}`], ['Revision', `v${book.version}`], ['Biosafety', 'BSL-1 · supervised'],
    ['Scope', `${st.chapters} protocols · ${st.lessons} steps`], ['Prerequisites', prerequisites ? `${prerequisites} listed below` : 'None'], ['Approval', 'Your guide and host lab'],
  ];
  const record: [string, string][] = [
    ['Steps read', `${st.read} / ${st.lessons}`], ['Protocols done', `${st.chaptersDone} / ${st.chapters}`], ['Videos', String(st.videos)],
    ['Time left', st.minutesLeft ? props.t.readingTime(st.minutesLeft) : 'None'],
  ];
  return (
    <View style={s.sop}>
      <Hazard />
      {control.map(([k, v]) => (
        <View key={k} style={s.ctrlRow}><T style={s.ctrlKey}>{k.toUpperCase()}</T><T style={s.ctrlVal}>{v}</T></View>
      ))}
      <View style={s.sopBody}>
        <T style={s.sopEyebrow}>STANDARD OPERATING PROCEDURE · LABORATORY STUDY BOOK</T>
        <T style={s.sopTitle} accessibilityRole="header">{book.title}</T>
        <T style={s.sopEyebrow}>1. PURPOSE</T>
        <Intro text={book.introduction} t={props.t} color={SOP.ink} linkColor={SOP.accent} />
        <T style={s.sopEyebrow}>2. REQUIRED PPE</T>
        <View style={s.ppeRow}>
          {PPE.map(({ icon: Icon, label }) => <View key={label} style={s.ppe}><Icon size={16} color={SOP.accent} /><T style={s.ppeText}>{label}</T></View>)}
        </View>
        <View style={s.warning}>
          <ShieldAlert size={16} color={SOP.hazard} />
          <T style={[s.small, s.flex, { color: SOP.ink }]}>Read each protocol before you enter the lab. Practical work happens only under your supervisor, in an approved facility.</T>
        </View>
        <Primary props={props} bg={SOP.accent} fg="#fff" rounded={6} />
        {pacing ? <T style={[s.small, { color: SOP.ink }]}>{pacing}</T> : null}
        {book.scope === 'guide' ? <View style={s.detail}><LockKeyhole size={16} color={SOP.ink} /><T style={[s.small, { color: SOP.ink }]}>Guide-curated edition</T></View> : null}
        <View style={s.sopRecord} accessibilityLabel="Reading progress">
          <T style={s.sopEyebrow}>CULTURE RECORD</T>
          <PetriDish read={previewMode ? 0 : st.read} total={st.lessons} />
          {previewMode ? <T style={[s.small, { color: SOP.ink }]}>Read-only preview. Progress is not recorded.</T> : (
            <>
              {record.map(([k, v]) => <View key={k} style={s.recordRow}><T style={[s.small, { color: SOP.ink }]}>{k}</T><T style={[s.small, s.bold, { color: SOP.ink }]}>{v}</T></View>)}
              {st.nextUnread ? (
                <Pressable onPress={() => props.onOpen(st.nextUnread!.lesson.id)} accessibilityRole="link" style={s.sopNext}>
                  <T style={[s.sopEyebrow, { fontSize: 11 }]}>NEXT STEP</T>
                  <T numberOfLines={2} style={[s.small, s.bold, { color: SOP.ink }]}>{st.nextUnread.lesson.title}</T>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: fonts.bold },
  small: { fontSize: 14, lineHeight: 21 },
  link: { fontFamily: fonts.bold, textDecorationLine: 'underline' },
  mono: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 20 },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 48, paddingHorizontal: 18 },
  primaryText: { fontFamily: fonts.bold, fontSize: 15 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  detailText: { fontSize: 14, lineHeight: 20, color: '#29445a', flexShrink: 1 },
  // fieldbook
  fieldCover: { overflow: 'hidden', borderWidth: 1, borderColor: '#d7ceba', borderRadius: 20, backgroundColor: '#fffdf6' },
  hero: { overflow: 'hidden', paddingBottom: 6 },
  heroCopy: { padding: space.xl, gap: space.md },
  overline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  overlineText: { flex: 1, fontFamily: fonts.black, fontSize: 12.5, lineHeight: 18, letterSpacing: 0.7 },
  display: { fontFamily: serif, fontWeight: '700', fontSize: 32, lineHeight: 36, color: '#fffdf6', letterSpacing: -0.6 },
  subtitle: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 23, marginTop: -4 },
  stripe: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, flexDirection: 'row' },
  gilt: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#d4b26a' },
  details: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20, rowGap: 10, paddingHorizontal: space.lg, paddingVertical: 14 },
  progressRow: { borderTopWidth: 1, borderColor: '#e1d9c6', backgroundColor: '#f6f1e5' },
  ledgerPage: { margin: 16, marginLeft: 36, marginBottom: 0, padding: 14, paddingBottom: 40, borderRadius: 5, backgroundColor: '#fffef6', overflow: 'hidden' },
  ledgerMargin: { position: 'absolute', top: 0, bottom: 0, left: 58, width: 1, backgroundColor: '#e2a39c' },
  ledgerTitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 3, borderColor: '#1d2f2a', paddingBottom: 5, marginBottom: 4 },
  ledgerTitleText: { fontFamily: serif, fontWeight: '700', fontSize: 16, color: '#1d2f2a' },
  ledgerMonth: { fontFamily: fonts.mono, fontSize: 12, color: '#4d5d57' },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderColor: '#cfe0d4', minHeight: 26 },
  ledgerCell: { fontSize: 11, color: '#1d2f2a' },
  ledgerHead: { fontFamily: fonts.bold, color: '#4d5d57' },
  ledgerDate: { width: 40, color: '#4d5d57' },
  ledgerAmt: { width: 54, textAlign: 'right', fontFamily: fonts.mono, fontSize: 10.5 },
  stamp: { position: 'absolute', right: 16, bottom: 9, borderWidth: 2, borderColor: '#2f6b4f', borderRadius: 5, paddingHorizontal: 9, paddingVertical: 2, transform: [{ rotate: '-8deg' }], opacity: 0.85 },
  stampText: { fontFamily: fonts.mono, fontWeight: '700', fontSize: 12, letterSpacing: 1.7, color: '#2f6b4f' },
  // notebook
  nb: { overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: NB.line, backgroundColor: NB.bg },
  nbChrome: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingTop: 10, backgroundColor: NB.chrome, borderBottomWidth: 1, borderColor: NB.line },
  dot: { width: 12, height: 12, borderRadius: 6, marginBottom: 10 },
  nbTab: { flexShrink: 1, marginLeft: 8, fontFamily: fonts.mono, fontSize: 12, color: NB.text, backgroundColor: NB.bg, borderTopWidth: 2, borderColor: NB.teal, borderTopLeftRadius: 6, borderTopRightRadius: 6, paddingHorizontal: 10, paddingVertical: 5 },
  nbBody: { paddingHorizontal: 12, paddingVertical: 22, gap: 18 },
  cell: { flexDirection: 'row', gap: 10 },
  prompt: { width: 56, textAlign: 'right', fontFamily: fonts.mono, fontSize: 11, lineHeight: 20, color: NB.prompt },
  nbTitle: { fontFamily: fonts.bold, fontSize: 27, lineHeight: 31, color: '#fff', letterSpacing: -0.5, marginTop: 4 },
  df: { flexDirection: 'row', flexWrap: 'wrap', paddingRight: 1, paddingBottom: 1 },
  dfCol: { borderWidth: 1, borderColor: NB.line, marginRight: -1, marginBottom: -1 },
  dfCell: { fontFamily: fonts.mono, fontSize: 12.5, lineHeight: 18, paddingHorizontal: 9, paddingVertical: 5, textAlign: 'right' },
  dfHead: { color: '#9FB3C8', fontFamily: fonts.bold, borderBottomWidth: 1, borderColor: NB.line },
  nbIndent: { paddingLeft: 66, gap: 10 },
  // lab SOP
  sop: { overflow: 'hidden', borderRadius: 8, borderWidth: 1, borderColor: SOP.rule, backgroundColor: '#fff' },
  ctrlRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: SOP.rule },
  ctrlKey: { width: 118, backgroundColor: SOP.soft, paddingHorizontal: 10, paddingVertical: 8, fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 1.2, color: SOP.label },
  ctrlVal: { flex: 1, paddingHorizontal: 10, paddingVertical: 8, fontFamily: fonts.mono, fontSize: 12.5, color: SOP.ink },
  sopBody: { padding: space.xl, gap: space.md },
  sopEyebrow: { fontFamily: fonts.black, fontSize: 11.5, lineHeight: 16, letterSpacing: 1.6, color: SOP.accent },
  sopTitle: { fontFamily: fonts.black, fontSize: 30, lineHeight: 33, color: SOP.ink, marginTop: -4 },
  ppeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ppe: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#9fc3d6', backgroundColor: '#EAF3F8', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  ppeText: { fontFamily: fonts.bold, fontSize: 13.5, color: SOP.accent },
  warning: { flexDirection: 'row', gap: 8, backgroundColor: '#FFF3E8', borderLeftWidth: 4, borderColor: SOP.hazard, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10 },
  sopRecord: { alignItems: 'center', gap: 10, backgroundColor: SOP.soft, borderWidth: 1, borderStyle: 'dashed', borderColor: SOP.rule, borderRadius: radius.lg, padding: space.lg, marginTop: space.sm },
  recordRow: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  sopNext: { alignSelf: 'stretch', backgroundColor: '#fff', borderWidth: 1, borderColor: SOP.rule, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
});
