import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AlertTriangle, BookOpenCheck, CheckCircle2, ChevronDown, ChevronUp, Circle, ExternalLink, Sparkles } from 'lucide-react-native';
import type { NoticeSyllabus } from '@workspace/api-client-react';
import { openUrl } from './hooks';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';

// Port of components/jobhunt/syllabus.tsx.

type Studied = { isStudied: (topic: string) => boolean; toggle: (topic: string) => void };

/** Where a syllabus came from, said plainly: the notice itself, or an AI outline to confirm. */
export function SyllabusSourceBadge({ source }: { source: NoticeSyllabus['source'] }) {
  if (source === 'official_notice') return <View style={[s.chip, { backgroundColor: '#e4f2f1' }]}><BookOpenCheck size={14} color={colors.ledger} /><T style={[s.chipText, { color: colors.ledger }]}>From the official notice</T></View>;
  if (source === 'ai_outline') return <View style={[s.chip, { backgroundColor: '#e8b04a26' }]}><Sparkles size={14} color={colors.foreground} /><T style={s.chipText}>AI-prepared outline</T></View>;
  return null;
}

/** A topic the student can tick off; ticked topics count in every notice that includes them. */
export function TopicCheck({ topic, studied, trailing }: { topic: string; studied: Studied; trailing?: ReactNode }) {
  const done = studied.isStudied(topic);
  return (
    <Pressable onPress={() => studied.toggle(topic)} accessibilityRole="checkbox" accessibilityState={{ checked: done }} style={s.topic}>
      {done ? <CheckCircle2 size={16} color={colors.ledger} /> : <Circle size={16} color={colors.mutedForeground} />}
      <T style={[s.topicText, done && s.done]}>{topic}</T>
      {trailing}
    </Pressable>
  );
}

export function StudyProgress({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <View accessibilityRole="image" accessibilityLabel={`${label}: ${done} of ${total} topics studied`}>
      <View style={s.between}><T style={s.tiny}>{done} of {total} studied</T><T style={s.percent}>{percent}%</T></View>
      <View style={s.track}><View style={[s.fill, { width: `${percent}%` }]} /></View>
    </View>
  );
}

/** One notice's syllabus: its status, exam pattern and topics. */
export function NoticeSyllabusView({ syllabus, officialNoticeUrl, studied, onSave, saving }: {
  syllabus: NoticeSyllabus; officialNoticeUrl: string; studied: Studied; onSave?: () => void; saving?: boolean;
}) {
  const [evidence, setEvidence] = useState(false);
  if (syllabus.status === 'not_saved') return (
    <View style={s.dashed}>
      <T variant="label">Save this notice to get its syllabus.</T>
      <T variant="small">We read the official notice and prepare its syllabus for every notice you save. It also joins your combined study map.</T>
      {onSave ? <Button onPress={onSave} disabled={saving} style={s.start}>{saving ? 'Saving…' : 'Save and prepare syllabus'}</Button> : null}
    </View>
  );
  if (syllabus.status === 'preparing') return (
    <View style={s.row} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.mutedForeground} />
      <T variant="small" style={s.flex}>Reading the official notice for its syllabus. This usually takes under a minute.</T>
    </View>
  );
  if (syllabus.status !== 'ready') return (
    <View style={s.warn}>
      <AlertTriangle size={16} color={colors.accent} />
      <View style={s.flex}>
        <T variant="label">{syllabus.status === 'failed' ? 'The syllabus could not be prepared from this notice.' : 'Syllabus preparation is not available right now.'}</T>
        <T variant="small">Check the syllabus in the <T style={s.link} onPress={() => openUrl(officialNoticeUrl)}>official notice</T> or on the authority's website.</T>
      </View>
    </View>
  );

  const topics = syllabus.sections.flatMap((section) => section.topics);
  const done = topics.filter((topic) => studied.isStudied(topic)).length;
  return (
    <View style={s.body}>
      <View style={s.wrap}>
        <SyllabusSourceBadge source={syllabus.source} />
        {syllabus.examName ? <T variant="label">{syllabus.examName}</T> : null}
      </View>
      {syllabus.source === 'ai_outline' ? (
        <T style={s.aiNote}>This notice does not print a syllabus, so the AI prepared this outline from the posts and the usual pattern of this exam. Use it to start preparing, and confirm the syllabus with the recruiting authority.</T>
      ) : null}
      <StudyProgress done={done} total={topics.length} label="This notice" />
      {syllabus.stages.length > 0 ? (
        <View style={s.gap}>
          <T variant="label">Selection stages and exam pattern</T>
          {syllabus.stages.map((stage, i) => (
            <View key={`${i}-${stage.name}`} style={s.stage}>
              <T style={s.stageNo}>STAGE {i + 1}</T>
              <T variant="label">{stage.name}</T>
              {stage.detail ? <T style={s.tiny}>{stage.detail}</T> : null}
            </View>
          ))}
        </View>
      ) : null}
      {syllabus.sections.map((section) => {
        const sectionDone = section.topics.filter((topic) => studied.isStudied(topic)).length;
        return (
          <View key={section.title} style={s.section}>
            <View style={s.between}><T variant="label" style={s.flex}>{section.title}</T><T style={s.tiny}>{sectionDone}/{section.topics.length}</T></View>
            {section.topics.map((topic) => <TopicCheck key={topic} topic={topic} studied={studied} />)}
          </View>
        );
      })}
      {syllabus.evidence.length > 0 ? (
        <View style={s.evidence}>
          <Pressable onPress={() => setEvidence((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: evidence }} style={s.row}>
            <T style={s.link}>What the notice says</T>{evidence ? <ChevronUp size={14} color={colors.primary} /> : <ChevronDown size={14} color={colors.primary} />}
          </Pressable>
          {evidence ? syllabus.evidence.map((quote) => <T key={quote} style={s.quote}>{quote}</T>) : null}
        </View>
      ) : null}
      {syllabus.note ? <T style={s.tiny}>{syllabus.note}</T> : null}
      <Pressable onPress={() => openUrl(syllabus.documentUrl ?? officialNoticeUrl)} accessibilityRole="link" style={s.row}>
        <T style={s.link}>Open the official notice</T><ExternalLink size={14} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  gap: { gap: space.sm },
  body: { gap: space.lg },
  tiny: { fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 12, fontFamily: fonts.bold, color: colors.foreground },
  topic: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: 40, paddingHorizontal: space.sm, paddingVertical: 8, borderRadius: 6 },
  topicText: { flex: 1, fontSize: 14, lineHeight: 19, color: colors.foreground },
  done: { color: colors.mutedForeground, textDecorationLine: 'line-through' },
  percent: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary, fontVariant: ['tabular-nums'] },
  track: { height: 6, marginTop: 4, borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.ledger },
  dashed: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.md, padding: space.lg, gap: 6 },
  start: { alignSelf: 'flex-start', marginTop: space.sm },
  warn: { flexDirection: 'row', gap: space.md, borderRadius: radius.md, backgroundColor: '#eee7da99', padding: space.lg },
  link: { fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
  aiNote: { borderRadius: radius.sm, borderWidth: 1, borderColor: '#e8b04a66', backgroundColor: '#e8b04a1a', paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 12, lineHeight: 18 },
  stage: { borderRadius: radius.sm, backgroundColor: '#eee7da99', padding: space.md, gap: 2 },
  stageNo: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1, color: colors.accent },
  section: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md, gap: 2 },
  evidence: { borderRadius: radius.sm, backgroundColor: '#eee7da80', padding: space.md, gap: space.sm },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: space.sm, fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
});
