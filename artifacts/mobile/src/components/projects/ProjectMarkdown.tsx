import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { isLongMarkdown, toPreview } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { AnswerVisual } from '../app/AnswerVisual';
import { T } from '../../ui/Text';
import { markdownBlocks, type Inline } from './markdown';

// Port of components/app/project-markdown.tsx: guide-written text, collapsed when long.

function Runs({ parts }: { parts: Inline[] }) {
  return <>{parts.map((p, i) => <T key={i} style={p.code ? s.code : p.bold ? s.bold : undefined}>{p.text}</T>)}</>;
}

/** Renders parsed Markdown blocks in full (also used for coach answers). */
export function MarkdownBody({ blocks }: { blocks: ReturnType<typeof markdownBlocks> }) {
  return (
    <View style={s.body}>
      {blocks.map((b, i) => {
        if (b.kind === 'heading') return <T key={i} accessibilityRole="header" style={[s.heading, b.level <= 1 ? s.h1 : b.level === 2 ? s.h2 : s.h3]}><Runs parts={b.inline} /></T>;
        if (b.kind === 'item') return <View key={i} style={s.item}><T style={s.text}>{b.marker}</T><T style={[s.text, s.flex]}><Runs parts={b.inline} /></T></View>;
        if (b.kind === 'quote') return <T key={i} style={[s.text, s.quote]}><Runs parts={b.inline} /></T>;
        if (b.kind === 'code') return b.lang === 'visual' ? <AnswerVisual key={i} source={b.text} /> : <View key={i} style={s.pre}><T style={s.preText}>{b.text}</T></View>;
        if (b.kind === 'row') return (
          <View key={i} style={[s.row, b.header && s.rowHead]}>
            {b.cells.map((c, j) => <T key={j} style={[s.cell, b.header && s.bold]}><Runs parts={c} /></T>)}
          </View>
        );
        return <T key={i} style={s.text}><Runs parts={b.inline} /></T>;
      })}
    </View>
  );
}

export function ProjectMarkdown({ content, label = 'Description', hidePreview = false }: { content: string; label?: string; hidePreview?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const markdown = content.trim();
  const blocks = useMemo(() => markdownBlocks(markdown), [markdown]);
  if (!markdown) return null;
  const collapsible = hidePreview || isLongMarkdown(markdown);

  return (
    <View>
      {expanded || !collapsible ? (
        <MarkdownBody blocks={blocks} />
      ) : hidePreview ? null : (
        <T numberOfLines={3} style={s.text}>{toPreview(markdown)}</T>
      )}
      {collapsible ? (
        <Pressable onPress={() => setExpanded((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded }} style={s.toggle} hitSlop={4}>
          {expanded ? <ChevronUp size={16} color={colors.accent} /> : <ChevronDown size={16} color={colors.accent} />}
          <T style={s.toggleText}>{expanded ? `Collapse ${label.toLowerCase()}` : `Show full ${label.toLowerCase()}`}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: space.sm },
  text: { fontSize: 14, lineHeight: 22, color: '#161b3bd9' },
  bold: { fontFamily: fonts.bold, color: colors.primary },
  code: { fontFamily: fonts.mono, fontSize: 13, color: colors.primary },
  heading: { fontFamily: fonts.bold, color: colors.primary, marginTop: 4 },
  h1: { fontSize: 20, lineHeight: 26 },
  h2: { fontSize: 18, lineHeight: 24 },
  h3: { fontSize: 16, lineHeight: 22 },
  item: { flexDirection: 'row', gap: space.sm, paddingLeft: 4 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: space.md, color: colors.mutedForeground },
  pre: { backgroundColor: colors.primary, borderRadius: radius.sm, padding: space.md },
  preText: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 18, color: colors.primaryForeground },
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6, gap: space.sm },
  rowHead: { borderBottomColor: colors.input },
  cell: { flex: 1, fontSize: 12, lineHeight: 18 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, alignSelf: 'flex-start', paddingHorizontal: 4 },
  toggleText: { fontFamily: fonts.bold, fontSize: 13, color: colors.accent },
});
