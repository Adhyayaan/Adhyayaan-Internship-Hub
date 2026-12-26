import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, CheckCircle2, ClipboardCheck, ListChecks, X, XCircle } from 'lucide-react-native';
import type { StudyBookBlock } from '@workspace/api-client-react';
import type { DesignWords, StudyText } from '../../shared';
import { apiUrl, authHeaders } from '../../lib/api';
import { VideoPlayer } from '../../ui/VideoPlayer';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { useBookStyle } from './design';
import { AuthoredSection } from './Html';
import { studyImageName } from './html-parse';
import { StudyImage } from './StudyImage';

// Port of ContentBlock (pages/study.tsx) and components/study/blocks.tsx.

// shortcut: checklist ticks last for this app session only (the web keeps them in localStorage), move to AsyncStorage if learners ask.
const ticks = new Map<string, boolean[]>();

function Heading({ text }: { text?: string }) {
  return text ? <T variant="h2" accessibilityRole="header">{text}</T> : null;
}

function Paragraphs({ text, style }: { text: string; style?: object }) {
  return <>{text.split(/\n{2,}/).map((p, i) => <T key={i} style={[s.p, style]}>{p}</T>)}</>;
}

function Kicker({ children, icon, color }: { children: ReactNode; icon?: ReactNode; color?: string }) {
  const book = useBookStyle();
  color ??= book?.accent ?? colors.accent;
  return <View style={s.kickerRow}>{icon}<T style={[s.kicker, { color }]}>{children}</T></View>;
}

function Quiz({ block, label, t }: { block: StudyBookBlock; label: string; t: StudyText }) {
  const questions = block.questions ?? [];
  const [chosen, setChosen] = useState<(number | null)[]>(() => questions.map(() => null));
  useEffect(() => setChosen((block.questions ?? []).map(() => null)), [block.questions]);
  const answered = chosen.filter((v) => v !== null).length;
  const correct = chosen.filter((v, i) => v !== null && v === questions[i]?.answer).length;
  return (
    <View style={s.card}>
      <Kicker icon={<ListChecks size={16} color={colors.accent} />}>{label}</Kicker>
      <Heading text={block.heading} />
      {questions.map((q, qi) => {
        const pick = chosen[qi];
        const done = pick !== null && pick !== undefined;
        return (
          <View key={qi} style={s.gapSm}>
            <T style={s.question}>{qi + 1}. {q.prompt}</T>
            {q.options.map((option, oi) => {
              const state = !done ? 'idle' : oi === q.answer ? 'right' : oi === pick ? 'wrong' : 'idle';
              return (
                <Pressable key={oi} disabled={done} accessibilityRole="button" accessibilityState={{ selected: pick === oi, disabled: done }}
                  onPress={() => setChosen((all) => all.map((v, i) => (i === qi ? oi : v)))}
                  style={[s.option, state === 'right' && s.optRight, state === 'wrong' && s.optWrong]}>
                  <View style={[s.box, state === 'right' && { borderColor: colors.ledger }, state === 'wrong' && { borderColor: colors.destructive }]}>
                    {state === 'right' ? <Check size={14} strokeWidth={3} color={colors.ledger} /> : state === 'wrong' ? <X size={14} strokeWidth={3} color={colors.destructive} /> : <T style={s.boxText}>{String.fromCharCode(65 + oi)}</T>}
                  </View>
                  <T style={[s.optText, s.flex]}>{option}</T>
                </Pressable>
              );
            })}
            {done ? (
              <View style={s.feedback} accessibilityLiveRegion="polite">
                {pick === q.answer ? <CheckCircle2 size={16} color={colors.ledger} /> : <XCircle size={16} color={colors.destructive} />}
                <T style={[s.small, s.flex]}><T style={[s.small, s.bold]}>{pick === q.answer ? t.correct : t.notQuite(String.fromCharCode(65 + q.answer))}</T> {q.explanation}</T>
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={s.quizFoot}>
        <T style={[s.small, s.flex]}>{answered === questions.length ? <T style={[s.small, s.bold]}>{t.correctOf(correct, questions.length)}</T> : t.answeredOf(answered, questions.length)}{answered === questions.length && correct < questions.length ? t.reread : ''}</T>
        {answered > 0 ? <Button variant="outline" size="sm" onPress={() => setChosen(questions.map(() => null))}>{t.tryAgain}</Button> : null}
      </View>
    </View>
  );
}

function Checklist({ block, label, storageKey }: { block: StudyBookBlock; label: string; storageKey: string }) {
  const accent = useBookStyle()?.accent;
  const items = block.items ?? [];
  const [ticked, setTicked] = useState<boolean[]>(() => items.map((_, i) => !!ticks.get(storageKey)?.[i]));
  const toggle = (index: number) => setTicked((all) => {
    const next = all.map((v, i) => (i === index ? !v : v));
    ticks.set(storageKey, next);
    return next;
  });
  return (
    <View style={s.card}>
      <Kicker icon={<ClipboardCheck size={16} color={colors.accent} />}>{label} · {ticked.filter(Boolean).length}/{items.length}</Kicker>
      <Heading text={block.heading} />
      {items.map((item, i) => (
        <Pressable key={i} onPress={() => toggle(i)} accessibilityRole="checkbox" accessibilityState={{ checked: !!ticked[i] }} style={s.checkRow}>
          <View style={[s.checkbox, ticked[i] && s.checkboxOn, ticked[i] && accent ? { backgroundColor: accent, borderColor: accent } : null]}>{ticked[i] ? <Check size={14} strokeWidth={3} color={colors.white} /> : null}</View>
          <T style={[s.optText, s.flex]}>{item}</T>
        </Pressable>
      ))}
    </View>
  );
}

function Video({ block, label }: { block: StudyBookBlock; label: string }) {
  if (!block.videoUrl) return null;
  return <VideoPlayer src={block.videoUrl} captionsUrl={block.captionsUrl} title={block.heading || label}
    meta={block.durationMinutes ? `${Math.round(block.durationMinutes)} min` : undefined} />;
}

function Code({ block, label, t }: { block: StudyBookBlock; label: string; t: StudyText }) {
  const ink = useBookStyle()?.theme.ink;
  return (
    <View style={[s.code, ink ? { backgroundColor: ink } : null]}>
      <View style={s.codeBar}>
        <T numberOfLines={1} style={[s.codeLabel, s.flex]}>{label}{block.heading ? `  ${block.heading}` : ''}</T>
        {block.language ? <T style={s.codeLang}>{block.language.toUpperCase()}</T> : null}
      </View>
      <ScrollView horizontal><T selectable style={s.codeText}>{block.code}</T></ScrollView>
      {block.output ? <View style={s.codeOut}><T style={s.codeLang}>{t.output}</T><T selectable style={s.codeText}>{block.output}</T></View> : null}
      {block.explanation ? <T style={[s.small, s.codeExplain]}>{block.explanation}</T> : null}
    </View>
  );
}

function Animation({ block, t }: { block: StudyBookBlock; t: StudyText }) {
  const steps = block.steps ?? [];
  const [step, setStep] = useState(0);
  const current = steps[step];
  return (
    <View style={s.card}>
      <Heading text={block.heading} />
      {current ? (
        <View style={s.animStep} accessibilityLiveRegion="polite">
          <T style={s.kicker}>{t.stepOf(step + 1, steps.length)}</T>
          <T variant="h3">{current.title}</T>
          <T style={s.p}>{current.description}</T>
        </View>
      ) : <T style={s.small}>{block.reducedMotionSummary}</T>}
      {steps.length > 0 ? (
        <View style={s.animNav}>
          <View style={s.stepRow}>
            {steps.map((st, i) => (
              <Pressable key={i} onPress={() => setStep(i)} accessibilityRole="button" accessibilityLabel={t.showStep(i + 1, st.title)} accessibilityState={{ selected: step === i }} style={[s.stepBtn, step === i && s.stepBtnOn]}>
                <T style={[s.stepBtnText, step === i && { color: colors.primaryForeground }]}>{i + 1}</T>
              </Pressable>
            ))}
          </View>
          <View style={s.stepRow}>
            <Button variant="outline" size="sm" disabled={step === 0} onPress={() => setStep(step - 1)}>{t.previous}</Button>
            <Button variant="outline" size="sm" disabled={step >= steps.length - 1} onPress={() => setStep(step + 1)}>{t.next}</Button>
          </View>
        </View>
      ) : null}
      {block.reducedMotionSummary ? <T style={[s.small, s.summaryLine]}>{t.summary} {block.reducedMotionSummary}</T> : null}
    </View>
  );
}

export function ContentBlock({ block, index, words, t, storageKey }: { block: StudyBookBlock; index: number; words: DesignWords; t: StudyText; storageKey: string }) {
  const book = useBookStyle();
  const labels = words.blockLabels;
  switch (block.type) {
    case 'html': return block.html ? <AuthoredSection html={block.html} /> : null;
    case 'quiz': return <Quiz block={block} label={labels.quiz} t={t} />;
    case 'glossary': return (
      <View style={s.card}>
        <Kicker>{labels.glossary}</Kicker>
        {block.heading && block.heading !== labels.glossary ? <T variant="h3">{block.heading}</T> : null}
        {(block.terms ?? []).map((term) => (
          <View key={term.term} style={s.term}><T style={[s.bold, { color: colors.primary }]}>{term.term}</T><T style={s.small}>{term.definition}</T></View>
        ))}
      </View>
    );
    case 'checklist': return <Checklist block={block} label={labels.checklist} storageKey={storageKey} />;
    case 'video': return <Video block={block} label={labels.video} />;
    case 'code': return <Code block={block} label={labels.code} t={t} />;
    case 'callout': case 'reflection': return (
      <View style={[s.callout, book ? { borderColor: book.accent } : null]}>
        <Kicker>{block.type === 'reflection' ? t.reflect : block.tone ?? t.keepInMind}</Kicker>
        <Heading text={block.heading} />
        <Paragraphs text={block.body ?? block.prompt ?? ''} />
      </View>
    );
    case 'steps': return (
      <View style={s.gap}>
        <Heading text={block.heading} />
        {(block.steps ?? []).map((step, i) => (
          <View key={`${index}-${i}`} style={s.stepItem}>
            <View style={s.stepN}><T style={s.stepNText}>{i + 1}</T></View>
            <View style={s.flex}><T style={[s.bold, { color: colors.primary }]}>{step.title}</T><T style={s.p}>{step.body ?? step.description}</T></View>
          </View>
        ))}
      </View>
    );
    case 'list': {
      const items = block.items ?? block.steps?.map((step) => `${step.title ? `${step.title}: ` : ''}${step.body ?? step.description ?? ''}`) ?? [];
      return (
        <View style={s.gap}>
          <Heading text={block.heading} />
          {block.body ? <T style={s.p}>{block.body}</T> : null}
          {items.map((item, i) => <View key={i} style={s.li}><T style={s.marker}>{i + 1}.</T><T style={[s.p, s.flex]}>{item}</T></View>)}
        </View>
      );
    }
    case 'table': return (
      <View style={s.card}>
        <Heading text={block.heading} />
        <ScrollView horizontal>
          <View>
            <View style={s.tr}>{(block.columns ?? []).map((c) => <T key={c} style={[s.td, s.th]}>{c}</T>)}</View>
            {(block.rows ?? []).map((row, ri) => <View key={ri} style={[s.tr, s.trRule]}>{row.map((cell, ci) => <T key={ci} style={s.td}>{cell}</T>)}</View>)}
          </View>
        </ScrollView>
      </View>
    );
    case 'worked_example': case 'activity': return (
      <View style={s.worked}>
        <Kicker color={colors.ledger}>{block.type === 'activity' ? t.practice : t.workedExample}{block.minutes ? ` · ${t.minutes(block.minutes)}` : ''}</Kicker>
        <Heading text={block.heading} />
        <Paragraphs text={block.body ?? block.context ?? block.prompt ?? ''} />
        {block.type === 'worked_example' ? (block.steps ?? []).map((step, i) => (
          <View key={i} style={s.stepItem}>
            <View style={[s.stepN, { backgroundColor: colors.card }]}><T style={s.stepNText}>{i + 1}</T></View>
            <View style={s.flex}><T style={[s.bold, { color: colors.primary }]}>{step.title}</T><T style={s.p}>{step.body}</T></View>
          </View>
        )) : null}
        {block.takeaway ? <T style={[s.bold, s.takeaway]}>{block.takeaway}</T> : null}
        {block.deliverable ? <T style={s.small}>{t.yourOutput} {block.deliverable}</T> : null}
      </View>
    );
    case 'visual': return (
      <View style={s.card}>
        <Heading text={block.heading} />
        {block.imageUrl ? studyImageName(block.imageUrl)
          ? <StudyImage name={studyImageName(block.imageUrl)!} alt={block.altText ?? block.description ?? ''} style={s.visualImg} />
          : <Image source={{ uri: apiUrl(block.imageUrl), headers: authHeaders() }} accessibilityLabel={block.altText ?? block.description ?? ''} resizeMode="contain" style={[s.visualImg, { height: 240 }]} /> : null}
        <T style={s.small}>{block.caption ?? block.description ?? block.altText}</T>
        {(block.labels ?? []).map((label, i) => (
          <View key={i} style={s.node}><View style={s.stepN}><T style={s.stepNText}>{String(i + 1).padStart(2, '0')}</T></View><T style={[s.bold, s.flex, { fontSize: 14 }]}>{label}</T></View>
        ))}
      </View>
    );
    case 'animation': return <Animation block={block} t={t} />;
    default: return (
      <View style={s.gap}>
        <Heading text={block.heading} />
        {block.body ? <Paragraphs text={block.body} /> : null}
        {block.prompt ? <T style={s.p}>{block.prompt}</T> : null}
      </View>
    );
  }
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.md },
  gapSm: { gap: 8 },
  bold: { fontFamily: fonts.bold },
  p: { fontSize: 16, lineHeight: 26 },
  small: { fontSize: 14, lineHeight: 21, color: colors.foreground },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kicker: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1, textTransform: 'uppercase', color: colors.accent },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.card, padding: space.lg, gap: space.md },
  question: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 22, color: colors.primary },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  optRight: { borderColor: colors.ledger, backgroundColor: colors.ledgerSoft },
  optWrong: { borderColor: colors.destructive, backgroundColor: 'rgba(199,35,46,0.07)' },
  box: { width: 22, height: 22, borderRadius: 4, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  boxText: { fontSize: 12, fontFamily: fonts.bold, lineHeight: 16 },
  optText: { fontSize: 15, lineHeight: 21 },
  feedback: { flexDirection: 'row', gap: 8, borderRadius: radius.md, backgroundColor: 'rgba(238,231,216,0.6)', padding: space.md },
  quizFoot: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 44, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, borderColor: colors.input, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  code: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#1c2142' },
  codeBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: 8, backgroundColor: '#151935' },
  codeLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.primaryForeground },
  codeLang: { fontFamily: fonts.mono, fontSize: 11, color: 'rgba(252,249,243,0.7)' },
  codeText: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 20, color: colors.primaryForeground, padding: space.lg },
  codeOut: { borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)', paddingHorizontal: space.lg, paddingTop: space.sm },
  codeExplain: { color: colors.primaryForeground, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)', padding: space.lg },
  callout: { borderLeftWidth: 4, borderColor: colors.accent, backgroundColor: 'rgba(238,231,216,0.7)', borderRadius: radius.md, padding: space.lg, gap: space.sm },
  stepItem: { flexDirection: 'row', gap: 12 },
  stepN: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  stepNText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  li: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 18, fontFamily: fonts.bold, color: colors.primary, lineHeight: 26 },
  tr: { flexDirection: 'row' },
  trRule: { borderTopWidth: 1, borderColor: colors.border },
  td: { width: 170, paddingHorizontal: 8, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
  th: { fontFamily: fonts.bold, color: colors.primary },
  worked: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: 'rgba(228,242,241,0.5)', padding: space.lg, gap: space.md },
  takeaway: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, fontSize: 14 },
  visualImg: { width: '100%', borderRadius: radius.md },
  node: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.background, paddingHorizontal: 12, paddingVertical: 8 },
  animStep: { borderRadius: radius.lg, backgroundColor: 'rgba(238,231,216,0.65)', padding: space.lg, gap: 4, minHeight: 112 },
  animNav: { gap: space.md },
  stepRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stepBtn: { minWidth: 44, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  stepBtnOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepBtnText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  summaryLine: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, color: colors.mutedForeground, fontSize: 12 },
  term: { borderLeftWidth: 2, borderColor: colors.border, paddingLeft: space.md, gap: 2 },
});
