import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { BOXES, useBookStyle } from './design';
import { parseHtml, studyImageName, textOf, type HElement, type HNode } from './html-parse';
import { StudyImage } from './StudyImage';

// Native rendering of authored lesson HTML (the web's AuthoredStudySection). The fieldbook's meaningful styles are
// ported from survey-html.css: coloured boxes, section accents, wrong/right marks, ledger debit/credit colours.
// shortcut: decorative CSS (box icons, ruled paper, stage chips) is not ported, add it if readers miss it.

const has = (node: HElement, cls: string) => node.cls.split(/\s+/).includes(cls);
const LEDGER = { dr: '#1d4e89', cr: '#a3361f' };

const INLINE = new Set(['span', 'strong', 'em', 'small', 'sup', 'sub', 'br']);
const isInline = (n: HNode) => typeof n === 'string' || INLINE.has(n.tag);

function Inline({ node }: { node: HNode }): ReactNode {
  if (typeof node === 'string') return node.replace(/[ \t\r\n]+/g, ' ');
  if (node.tag === 'br') return '\n';
  const kids = node.children.map((c, i) => <Inline key={i} node={c} />);
  if (node.tag === 'strong') return <T style={s.bold}>{kids}</T>;
  if (node.tag === 'em') return <T style={s.italic}>{kids}</T>;
  if (node.tag === 'small' || node.tag === 'sup' || node.tag === 'sub') return <T style={s.small}>{kids}</T>;
  if (has(node, 'fieldbook-wrong')) return <T style={s.wrong}>✗ {kids}</T>;
  if (has(node, 'fieldbook-right')) return <T style={s.right}>{'\n'}✓ {kids}</T>;
  if (INLINE.has(node.tag)) return <>{kids}</>;
  return textOf(node);
}

/** Children in order: runs of inline content become one paragraph; block elements render as blocks. */
function Flow({ nodes, style }: { nodes: HNode[]; style?: StyleProp<TextStyle> }) {
  const out: ReactNode[] = [];
  let run: HNode[] = [];
  const flush = () => {
    if (run.some((n) => textOf(n).trim())) out.push(<T key={`t${out.length}`} style={[s.p, style]}>{run.map((n, i) => <Inline key={i} node={n} />)}</T>);
    run = [];
  };
  nodes.forEach((n) => { if (isInline(n)) run.push(n); else { flush(); out.push(<Block key={`b${out.length}`} node={n} />); } });
  flush();
  return <>{out}</>;
}

function Details({ node }: { node: HElement }) {
  const [open, setOpen] = useState('open' in node.attrs);
  const summary = node.children.find((c): c is HElement => typeof c !== 'string' && c.tag === 'summary');
  const rest = node.children.filter((c) => c !== summary);
  return (
    <View style={s.details}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.summary}>
        <T style={[s.bold, s.flex, { color: colors.primary }]}>{summary ? textOf(summary).trim() : 'Details'}</T>
        <ChevronDown size={18} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? <View style={s.gap}><Flow nodes={rest} /></View> : null}
    </View>
  );
}

function Picture({ node }: { node: HElement }) {
  const name = studyImageName(node.attrs.src ?? '');
  if (!name) return null;
  const w = Number(node.attrs.width), h = Number(node.attrs.height);
  return <StudyImage name={name} alt={node.attrs.alt ?? ''} ratio={w > 0 && h > 0 ? w / h : 16 / 9} style={s.img} />;
}

function Table({ node }: { node: HElement }) {
  const rows: HElement[] = [];
  let caption = '';
  const walk = (n: HNode) => {
    if (typeof n === 'string') return;
    if (n.tag === 'caption') caption = textOf(n).trim();
    else if (n.tag === 'tr') rows.push(n);
    else n.children.forEach(walk);
  };
  node.children.forEach(walk);
  return (
    <View style={s.tableWrap}>
      {caption ? <T style={[s.bold, { color: colors.primary }]}>{caption}</T> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View>
          {rows.map((row, ri) => (
            <View key={ri} style={[s.tr, ri > 0 && s.trRule, has(row, 'fieldbook-total') && s.trTotal]}>
              {row.children.filter((c): c is HElement => typeof c !== 'string').map((cell, ci) => (
                <View key={ci} style={s.td}><Flow nodes={cell.children} style={[cell.tag === 'th' || has(row, 'fieldbook-total') ? s.th : s.cell,
                  has(cell, 'fieldbook-dr') && { color: LEDGER.dr }, has(cell, 'fieldbook-cr') && { color: LEDGER.cr }, has(cell, 'fieldbook-amt') && s.amt]} /></View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function List({ node }: { node: HElement }) {
  const accent = useBookStyle()?.accent ?? colors.primary;
  const items = node.children.filter((c): c is HElement => typeof c !== 'string' && c.tag === 'li');
  return (
    <View style={s.list}>
      {items.map((li, i) => (
        <View key={i} style={s.li}>
          <T style={[s.marker, { color: accent }]}>{node.tag === 'ol' ? `${i + 1}.` : '•'}</T>
          <View style={[s.flex, s.gapSm]}><ListItem nodes={li.children} /></View>
        </View>
      ))}
    </View>
  );
}

// A leading <strong> sits on its own line, as the website's stylesheet shows it.
function ListItem({ nodes }: { nodes: HNode[] }) {
  const start = nodes.findIndex((n) => typeof n !== 'string' || n.trim() !== '');
  const lead = nodes[start];
  const rest = nodes.slice(start + 1);
  if (!lead || typeof lead === 'string' || lead.tag !== 'strong' || !rest.some((n) => typeof n !== 'string' || n.trim())) {
    return <Flow nodes={nodes} />;
  }
  const [first, ...more] = rest;
  return <><Flow nodes={[lead]} /><Flow nodes={typeof first === 'string' ? [first.trimStart(), ...more] : rest} /></>;
}

function Box({ node, box }: { node: HElement; box: (typeof BOXES)[string] }) {
  return (
    <View style={[s.box, { backgroundColor: box.bg, borderColor: box.line }]}>
      <T style={[s.boxKicker, { color: box.accent }]}>{box.kicker.toUpperCase()}</T>
      <Flow nodes={node.children} />
    </View>
  );
}

function Block({ node }: { node: HNode }): ReactNode {
  const book = useBookStyle();
  if (typeof node === 'string') return null;
  const kids = node.children;
  const box = Object.keys(BOXES).find((cls) => has(node, cls));
  if (box) return <Box node={node} box={BOXES[box]!} />;
  if (has(node, 'fieldbook-section') && book) {
    return <View style={s.gap}><View style={[s.sectionBar, { backgroundColor: book.accent }]} /><Flow nodes={kids} /></View>;
  }
  if (has(node, 'fieldbook-brief') && book) return <View style={[s.brief, { borderColor: book.accent }]}><Flow nodes={kids} /></View>;
  if (has(node, 'fieldbook-label')) return <T style={[s.label, { color: book?.accent ?? colors.accent }]}>{textOf(node).trim().toUpperCase()}</T>;
  switch (node.tag) {
    case 'h2': return <T variant="h2" accessibilityRole="header">{textOf(node).trim()}</T>;
    case 'h3': return <T variant="h3" accessibilityRole="header">{textOf(node).trim()}</T>;
    case 'h4': return <T variant="label" accessibilityRole="header" style={{ color: colors.primary }}>{textOf(node).trim()}</T>;
    case 'p': return <Flow nodes={kids} />;
    case 'hr': return <View style={s.hr} />;
    case 'img': return <Picture node={node} />;
    case 'ul': case 'ol': return <List node={node} />;
    case 'table': return <Table node={node} />;
    case 'details': return <Details node={node} />;
    case 'blockquote': return <View style={s.quote}><Flow nodes={kids} style={s.italic} /></View>;
    case 'aside': return <View style={s.aside}><Flow nodes={kids} /></View>;
    case 'figcaption': return <Flow nodes={kids} style={s.caption} />;
    case 'dl': return (
      <View style={s.gap}>
        {kids.flatMap((c) => typeof c !== 'string' && c.tag === 'div' ? c.children : [c]).map((c, i) => typeof c === 'string' ? null : c.tag === 'dt'
          ? <T key={i} style={[s.bold, { color: book?.accent ?? colors.primary }]}>{textOf(c).trim()}</T>
          : <View key={i} style={s.dd}><Flow nodes={c.children} style={s.cell} /></View>)}
      </View>
    );
    default: return <View style={s.gap}><Flow nodes={kids} /></View>;
  }
}

export function AuthoredSection({ html }: { html: string }) {
  const nodes = useMemo(() => parseHtml(html), [html]);
  return <View style={s.gap}><Flow nodes={nodes} /></View>;
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.md },
  gapSm: { gap: 6 },
  p: { fontSize: 16, lineHeight: 26 },
  bold: { fontFamily: fonts.bold },
  italic: { fontStyle: 'italic' },
  small: { fontSize: 13 },
  caption: { fontSize: 13, lineHeight: 19, color: colors.mutedForeground },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: space.sm },
  img: { borderRadius: radius.md },
  wrong: { fontFamily: fonts.bold, color: '#991b1b' },
  right: { color: '#14532d' },
  box: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  boxKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2 },
  sectionBar: { width: 44, height: 5, borderRadius: 3 },
  brief: { borderTopWidth: 4, borderRadius: radius.card, backgroundColor: '#fffdf8', borderWidth: 1, borderLeftColor: colors.border, borderRightColor: colors.border, borderBottomColor: colors.border, padding: space.lg, gap: space.md },
  label: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2 },
  trTotal: { borderTopWidth: 2, borderColor: colors.foreground },
  amt: { textAlign: 'right', fontFamily: fonts.mono },
  list: { gap: 8 },
  li: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 18, fontFamily: fonts.bold, color: colors.primary, lineHeight: 26 },
  quote: { borderLeftWidth: 3, borderColor: colors.border, paddingLeft: space.md },
  aside: { borderLeftWidth: 4, borderColor: colors.accent, backgroundColor: 'rgba(238,231,216,0.7)', borderRadius: radius.md, padding: space.lg, gap: space.sm },
  details: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.card, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  tableWrap: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.card, padding: space.md, gap: space.sm },
  tr: { flexDirection: 'row' },
  trRule: { borderTopWidth: 1, borderColor: colors.border },
  td: { width: 170, paddingHorizontal: 8, paddingVertical: 8 },
  th: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.primary },
  cell: { fontSize: 14, lineHeight: 20 },
  dd: { borderLeftWidth: 2, borderColor: colors.border, paddingLeft: space.md, marginBottom: 4 },
});
