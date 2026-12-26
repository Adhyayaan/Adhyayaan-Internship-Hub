import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { BadgeCheck, BookA, ChevronDown, Flag, GraduationCap, Languages, Package, Send, Target } from 'lucide-react-native';
import { useTeachStudy, type CourseStudyBookLesson, type StudyBookFrontMatter, type StudyOutlineModule } from '@workspace/api-client-react';
import { errMsg, type StudyText } from '../../shared';
import { colors, fonts, radius, space, touch } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { FilterSelect } from '../explore/Filters';

const LANG_LABELS: Record<string, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' };

export function LanguagePicker({ languages, language, pending, onChange, t }: { languages: string[]; language: string; pending: string | null; onChange: (l: string) => void; t: StudyText }) {
  if (languages.length < 2) return null;
  return (
    <View style={s.lang}>
      <Languages size={16} color={colors.accent} />
      <FilterSelect label={t.language} prefix=" " value={pending ?? language} onChange={onChange} options={languages.map((code) => ({ k: code, l: LANG_LABELS[code] ?? code.toUpperCase() }))} />
      {pending ? <T variant="small" accessibilityLiveRegion="polite">{t.languageLoading}…</T> : null}
    </View>
  );
}

export function ProgressRing({ value, color }: { value: number; color: string }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <View style={s.ring} accessibilityLabel={`${value}% read`}>
      <Svg width={64} height={64} viewBox="0 0 64 64" style={StyleSheet.absoluteFill}>
        <Circle cx={32} cy={32} r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={6} />
        {value > 0 ? <Circle cx={32} cy={32} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - value / 100)} transform="rotate(-90 32 32)" /> : null}
      </Svg>
      <T style={s.ringText}>{value}%</T>
    </View>
  );
}

/** The introduction, three lines with a "Read more" toggle. */
export function Intro({ text, t, color, linkColor }: { text: string; t: StudyText; color?: string; linkColor?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <T numberOfLines={open ? undefined : 3} style={[s.intro, color ? { color } : null]}>{text}</T>
      {text.length > 220 ? <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8}><T style={[s.introMore, linkColor ? { color: linkColor } : null]}>{open ? t.showLess : t.readMore}</T></Pressable> : null}
    </View>
  );
}

function Bullet({ text }: { text: string }) {
  return <View style={s.bulletRow}><View style={s.bullet} /><T style={[s.small, s.flex]}>{text}</T></View>;
}

/** "Before you begin" (components/study/front-matter.tsx). */
export function FrontMatter({ frontMatter, title, t }: { frontMatter: StudyBookFrontMatter; title: string; t: StudyText }) {
  const fromScratch = frontMatter.level === 'from_scratch';
  return (
    <View style={s.gap}>
      <T variant="h2" accessibilityRole="header">{title}</T>
      <View style={[s.level, fromScratch ? s.levelScratch : s.levelSome]}>
        <GraduationCap size={16} color={fromScratch ? colors.ledger : colors.accent} />
        <T style={[s.levelText, { color: fromScratch ? colors.ledger : colors.accent }]}>{fromScratch ? t.startsFromScratch : t.someBackground}</T>
      </View>
      <T style={s.body}>{frontMatter.audience}</T>
      <View style={s.card}>
        <View style={s.cardHead}><BadgeCheck size={16} color={colors.accent} /><T style={s.cardTitle}>{frontMatter.prerequisites.length ? t.whatToKnowFirst : t.noPrerequisites}</T></View>
        {frontMatter.prerequisites.length === 0 ? <T style={s.small}>{t.noPrerequisitesHint}</T> : null}
        {frontMatter.prerequisites.map((item) => (
          <View key={item.title} style={s.prereq}>
            <T style={s.cardTitle}>{item.title}</T>
            <T style={s.small}>{item.why}</T>
            <T style={s.small}><T style={[s.small, s.bold]}>{t.notThereYet}</T>{item.howToPrepare}</T>
          </View>
        ))}
      </View>
      <View style={s.card}>
        <View style={s.cardHead}><Target size={16} color={colors.accent} /><T style={s.cardTitle}>{t.byTheEnd}</T></View>
        {frontMatter.outcomes.map((o) => <Bullet key={o} text={o.replace(/^you will be able to\s*/i, '')} />)}
      </View>
      <View style={s.card}>
        <View style={s.cardHead}><Flag size={16} color={colors.accent} /><T style={[s.cardTitle, s.flex]}>{t.finalProject(frontMatter.capstone.title)}</T></View>
        <T style={s.small}>{frontMatter.capstone.description}</T>
        {frontMatter.capstone.milestones.map((m, i) => (
          <View key={m} style={s.bulletRow}><View style={s.milestone}><T style={s.milestoneText}>{i + 1}</T></View><T style={[s.small, s.flex]}>{m}</T></View>
        ))}
      </View>
      {frontMatter.youWillNeed.length > 0 ? (
        <View style={s.card}>
          <View style={s.cardHead}><Package size={16} color={colors.accent} /><T style={s.cardTitle}>{t.youWillNeed}</T></View>
          {frontMatter.youWillNeed.map((item) => <Bullet key={item} text={item} />)}
        </View>
      ) : null}
      {frontMatter.glossary.length > 0 ? <Glossary terms={frontMatter.glossary} t={t} /> : null}
    </View>
  );
}

function Glossary({ terms, t }: { terms: StudyBookFrontMatter['glossary']; t: StudyText }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => [...terms].sort((a, b) => a.term.localeCompare(b.term)), [terms]);
  const q = query.trim().toLowerCase();
  const shown = sorted.filter((x) => !q || `${x.term} ${x.definition}`.toLowerCase().includes(q));
  return (
    <View style={s.card}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.cardHead}>
        <BookA size={16} color={colors.accent} /><T style={[s.cardTitle, s.flex]}>{t.glossaryTerms(terms.length)}</T>
        <ChevronDown size={18} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? (
        <>
          <TextInput value={query} onChangeText={setQuery} placeholder={t.searchTerms} accessibilityLabel={t.searchGlossary} placeholderTextColor={colors.mutedForeground} style={s.search} />
          {shown.map((x) => <View key={x.term} style={s.term}><T style={s.cardTitle}>{x.term}</T><T style={s.small}>{x.definition}</T></View>)}
          {shown.length === 0 ? <T variant="small">{t.noTermMatches(query)}</T> : null}
        </>
      ) : null}
    </View>
  );
}

type Level = 'understand' | 'apply' | 'analyze';

/** The teach-back panel: explain, apply or analyse, then ask Adhya to review (AI, server-side). */
export function TeachBack({ courseId, module, questions, language, canSubmit, previewMode, t }: {
  courseId: string; module: StudyOutlineModule; questions: CourseStudyBookLesson['questions']; language: string; canSubmit: boolean; previewMode: boolean; t: StudyText;
}) {
  const [level, setLevel] = useState<Level>('understand');
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; verdict: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const teach = useTeachStudy();
  const ready = answer.trim().length >= 15 && !teach.isPending;
  const submit = () => {
    if (!ready) return;
    setErr(null);
    teach.mutate({ courseId, data: { moduleId: module.id, level, answer: answer.trim(), language } }, {
      onSuccess: (result) => { setFeedback({ text: result.feedback, verdict: result.verdict }); setAnswer(''); },
      onError: (error) => setErr(`${t.teachFailed}. ${errMsg(error)}`),
    });
  };
  const stages: { id: Level; label: string }[] = [{ id: 'understand', label: t.stageExplain }, { id: 'apply', label: t.stageApply }, { id: 'analyze', label: t.stageAnalyze }];
  return (
    <View style={s.teach}>
      <T style={s.kicker}>{t.teachKicker}</T>
      <T variant="h2" accessibilityRole="header">{t.teachTitle}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={t.reasoningStage} style={s.seg}>
        {stages.map((st) => (
          <Pressable key={st.id} accessibilityRole="radio" accessibilityState={{ checked: level === st.id }} onPress={() => setLevel(st.id)} style={[s.segBtn, level === st.id && s.segOn]}>
            <T style={[s.segText, level === st.id && { color: colors.primary }]}>{st.label}</T>
          </Pressable>
        ))}
      </View>
      <T style={s.prompt}>{questions[level]}</T>
      {previewMode ? <T style={[s.small, s.previewNote]}>{t.teachPreview}</T> : canSubmit ? (
        <>
          <T variant="label">{t.yourReasoning}</T>
          <TextInput value={answer} onChangeText={setAnswer} multiline maxLength={4000} placeholder={t.teachPlaceholder} accessibilityLabel={t.yourReasoning} placeholderTextColor={colors.mutedForeground} style={s.answer} />
          <View style={s.teachFoot}>
            <T variant="small" style={s.flex}>{t.charCount(answer.trim().length)}</T>
            <Button icon={Send} onPress={submit} disabled={!ready} loading={teach.isPending}>{teach.isPending ? t.asking : t.askReview}</Button>
          </View>
          {err ? <T role="alert" variant="small" style={{ color: colors.destructive }}>{err}</T> : null}
        </>
      ) : null}
      {feedback ? (
        <View style={s.feedback} accessibilityLiveRegion="polite">
          <T style={[s.kicker, { color: colors.ledger }]}>{t.coaching} · {feedback.verdict}</T>
          <T style={s.body}>{feedback.text}</T>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.md },
  bold: { fontFamily: fonts.bold },
  body: { fontSize: 15, lineHeight: 24 },
  small: { fontSize: 14, lineHeight: 21, color: colors.foreground },
  kicker: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.accent },
  lang: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ring: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  ringText: { fontFamily: fonts.bold, fontSize: 14, color: colors.white },
  intro: { fontSize: 15, lineHeight: 24, color: 'rgba(255,255,255,0.85)' },
  introMore: { fontFamily: fonts.bold, fontSize: 14, color: colors.white, marginTop: 4 },
  level: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4 },
  levelScratch: { backgroundColor: colors.ledgerSoft },
  levelSome: { backgroundColor: 'rgba(229,83,46,0.1)' },
  levelText: { fontFamily: fonts.bold, fontSize: 13 },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.card, padding: space.lg, gap: space.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: colors.primary },
  prereq: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.background, padding: space.md, gap: 4 },
  bulletRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 8 },
  milestone: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  milestoneText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  search: { minHeight: touch, borderWidth: 1, borderColor: colors.input, borderRadius: radius.md, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.foreground, backgroundColor: colors.background },
  term: { borderLeftWidth: 2, borderColor: colors.border, paddingLeft: space.md, gap: 2 },
  teach: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, padding: space.lg, gap: space.md },
  seg: { flexDirection: 'row', backgroundColor: colors.secondary, borderRadius: radius.md, padding: 4 },
  segBtn: { flex: 1, minHeight: touch, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.card },
  segText: { fontFamily: fonts.bold, fontSize: 14, color: colors.mutedForeground },
  prompt: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 26, color: colors.primary },
  previewNote: { backgroundColor: 'rgba(238,231,216,0.6)', borderRadius: radius.md, padding: space.md, color: colors.mutedForeground },
  answer: { minHeight: 120, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, padding: space.md, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: colors.foreground, backgroundColor: colors.background, textAlignVertical: 'top' },
  teachFoot: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  feedback: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: 'rgba(238,231,216,0.6)', padding: space.lg, gap: 6 },
});
