import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { CalendarDays, ChevronDown, Clock3, Target } from 'lucide-react-native';
import type { CourseStudyBookLesson, StudyOutlineModule } from '@workspace/api-client-react';
import { lessonLabels, type StudyText } from '../../shared';
import { fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { serif } from './design';
import { StudyImage } from './StudyImage';

// Port of SurveyLessonHero (web components/study/designs/survey-fieldbook.tsx), used by the fieldbook and ledger
// books for lessons written as HTML: the chapter's lessons as steps, the title, and the lesson's own illustration.

export function FieldbookHead({ lesson, module, sectionLabel, accent, language, t, targetWeeks, actions, onStep }: {
  lesson: CourseStudyBookLesson; module: StudyOutlineModule; sectionLabel: string; accent: string; language: string; t: StudyText;
  targetWeeks?: string; actions: ReactNode; onStep: (lessonId: string) => void;
}) {
  const [goalsOpen, setGoalsOpen] = useState(false);
  const steps = useRef<ScrollViewInstance>(null);
  const english = language === 'en';
  const videos = lesson.blocks.filter((block) => block.type === 'video' && block.videoUrl).length;
  const first = module.lessons[0]?.id === lesson.id;
  const tint = `${accent}17`; // about 9% of the lesson colour, as the web's color-mix
  const art = lesson.headerImage;
  return (
    <View style={s.head}>
      <ScrollView ref={steps} horizontal showsHorizontalScrollIndicator={false} style={s.stepsBar} accessibilityLabel={t.lessonsIn(sectionLabel)}>
        {module.lessons.map((item, i) => {
          const on = item.id === lesson.id;
          return (
            <Pressable key={item.id} onPress={() => onStep(item.id)}
              onLayout={on ? (e) => steps.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 24), animated: false }) : undefined} accessibilityRole="link" accessibilityState={{ selected: on }}
              style={[s.step, i > 0 && s.stepRule, on && { borderBottomColor: accent }]}>
              <View style={[s.stepN, on && { borderColor: accent, backgroundColor: accent }]}><T style={[s.stepNText, on && { color: '#fff' }]}>{i + 1}</T></View>
              <T numberOfLines={2} style={[s.stepText, on && { color: '#172c42' }]}>{(english ? lessonLabels[item.id] : t.stepLabels[item.id]) ?? item.title}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={s.main}>
        <T style={[s.kicker, { color: accent }]}>{sectionLabel} · {module.title}</T>
        <T style={s.title} accessibilityRole="header">{lesson.title}</T>
        <View style={s.meta}>
          <View style={[s.chip, { backgroundColor: tint }]}><Clock3 size={14} color={accent} /><T style={s.chipText}>{t.minutes(lesson.minutes)}</T></View>
          {videos > 0 ? <View style={[s.chip, { backgroundColor: tint }]}><T style={s.chipText}>{t.videoCount(videos)}</T></View> : null}
          {targetWeeks ? <View style={[s.chip, { backgroundColor: tint }]}><CalendarDays size={14} color={accent} /><T style={s.chipText}>{t.week(targetWeeks)}</T></View> : null}
        </View>
        {art ? <StudyImage name={art.name} alt={art.alt} ratio={1300 / 731} fit="cover" style={s.art} /> : null}
      </View>
      <View style={s.foot}>
        {first && module.objectives.length > 0 ? (
          <View style={s.goals}>
            <Pressable onPress={() => setGoalsOpen(!goalsOpen)} accessibilityRole="button" accessibilityState={{ expanded: goalsOpen }} style={s.goalsHead}>
              <Target size={16} color={accent} /><T style={s.goalsTitle}>{t.chapterGoals}</T>
              <ChevronDown size={16} color="#29445a" style={goalsOpen ? { transform: [{ rotate: '180deg' }] } : undefined} />
            </Pressable>
            {goalsOpen ? module.objectives.map((o) => <View key={o} style={s.goal}><T style={[s.goalText, { color: accent }]}>•</T><T style={[s.goalText, s.flex]}>{o}</T></View>) : null}
          </View>
        ) : null}
        <View style={s.actions}>{actions}</View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { overflow: 'hidden', borderWidth: 1, borderColor: '#e3d8c3', borderRadius: 20, backgroundColor: '#fffdf8' },
  stepsBar: { flexGrow: 0, borderBottomWidth: 1, borderColor: '#ece3d2' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, maxWidth: 200, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  stepRule: { borderLeftWidth: 1, borderLeftColor: '#ece3d2' },
  stepN: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: '#cdbfa6', alignItems: 'center', justifyContent: 'center' },
  stepNText: { fontFamily: fonts.black, fontSize: 12, color: '#5b6b7a' },
  stepText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 13, lineHeight: 17, color: '#5b6b7a' },
  main: { padding: space.xl, gap: space.md },
  kicker: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 20 },
  title: { fontFamily: serif, fontWeight: '700', fontSize: 28, lineHeight: 33, color: '#172c42', letterSpacing: -0.5 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radius.full, paddingHorizontal: 11, paddingVertical: 5 },
  chipText: { fontFamily: fonts.bold, fontSize: 12.5, color: '#29445a' },
  art: { borderRadius: 14, marginTop: space.sm, backgroundColor: '#efe6d4' },
  foot: { borderTopWidth: 1, borderColor: '#ece3d2', backgroundColor: '#faf5ea', paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  goals: { gap: 4 },
  goalsHead: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  goalsTitle: { fontFamily: fonts.bold, fontSize: 14, color: '#172c42' },
  goal: { flexDirection: 'row', gap: 8, paddingLeft: 4 },
  goalText: { fontSize: 14, lineHeight: 21, color: '#29445a' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, minHeight: 44 },
});
