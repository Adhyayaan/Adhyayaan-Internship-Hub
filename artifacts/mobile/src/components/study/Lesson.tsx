import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpen, CalendarDays, Check, ChevronRight, Circle, Clock3, ListTree, Target, X } from 'lucide-react-native';
import type { CourseStudyBookLesson, Enrollment, StudyProgress } from '@workspace/api-client-react';
import { errMsg, orderedLessons, type DesignWords, type FlatLesson, type StudyText } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { Meter } from '../../ui/bits';
import { progressMap, useSaveProgress, weekSpan, type Book } from './book';
import { ContentBlock } from './Blocks';
import { TeachBack } from './Parts';
import { BookStyleContext, lessonColor, useBookStyle } from './design';
import { FieldbookHead } from './FieldbookHead';

// Port of LessonReader (pages/study.tsx). The consent rehearsal, slides and read-aloud stay on the website.

const href = (courseId: string, lessonId: string) => `/study/${courseId}/${encodeURIComponent(lessonId)}` as const;

export function Lesson({ book, lesson, lessonId, words, t, language, languageControl, accountId, enrollment, previewMode }: {
  book: Book; lesson?: CourseStudyBookLesson; lessonId: string; words: DesignWords; t: StudyText; language: string; languageControl: ReactNode;
  accountId: string; enrollment?: Enrollment; previewMode: boolean;
}) {
  const lessons = orderedLessons(book);
  const current = lessons.find((item) => item.lesson.id === lessonId);
  const progress = progressMap(book);
  const save = useSaveProgress(book.courseId, accountId, enrollment);
  const [tocOpen, setTocOpen] = useState(false);
  const canSave = !previewMode;
  const prev = current ? lessons[current.index - 1] : undefined;
  const next = current ? lessons[current.index + 1] : undefined;
  const go = (id: string) => router.replace(href(book.courseId, id));
  const bookStyle = useBookStyle();

  // Opening a lesson records the reading position, as on the web. A language change must not write again.
  useEffect(() => {
    if (!canSave || !lesson || !current) return;
    save.mutate({ courseId: book.courseId, data: { lessonId } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSave, lessonId, book.courseId]);

  if (!current || !lesson) {
    return (
      <View style={s.missing}>
        <BookOpen size={32} color={colors.accent} />
        <T variant="h2">{t.lessonNotFound}</T>
        <T variant="muted">{t.notInEdition}</T>
        <Button onPress={() => router.replace(`/study/${book.courseId}`)}>{t.viewContents}</Button>
      </View>
    );
  }
  const { module, moduleIndex, lessonIndex } = current;
  const marked = progress.get(lesson.id);
  const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
  const videos = lesson.blocks.filter((block) => block.type === 'video' && block.videoUrl).length;
  const lessonAccent = lessonColor(book.presentation.layoutId, lessonIndex);
  // The fieldbook and ledger books show their own lesson header for lessons written as HTML (as the web does).
  const fieldHead = !!lessonAccent && lesson.blocks.some((block) => block.type === 'html');
  const style = bookStyle && lessonAccent ? { ...bookStyle, accent: lessonAccent } : bookStyle;
  const apply = (payload: { read?: boolean; bookmarked?: boolean }, then?: () => void) => save.mutate(
    { courseId: book.courseId, data: { lessonId: lesson.id, ...payload } },
    { onSuccess: () => then?.(), onError: (error) => Alert.alert(t.saveFailed, errMsg(error)) },
  );

  const actions = previewMode ? <T variant="small">{t.readOnlyPreview}</T> : (
    <>
      <Button variant={marked?.read ? 'secondary' : 'outline'} size="sm" icon={marked?.read ? Check : Circle} disabled={save.isPending} onPress={() => apply({ read: !marked?.read })}>{marked?.read ? t.markedRead : t.markAsRead}</Button>
      <Button variant="outline" size="icon" icon={marked?.bookmarked ? BookmarkCheck : Bookmark} disabled={save.isPending} label={marked?.bookmarked ? t.removeBookmark : t.bookmarkLesson} onPress={() => apply({ bookmarked: !marked?.bookmarked })} />
    </>
  );

  return (
    <BookStyleContext.Provider value={style}>
    <View style={s.gap}>
      <Pressable onPress={() => router.replace(`/study/${book.courseId}`)} accessibilityRole="link" accessibilityLabel={`${book.title}, ${words.chapterLabel(moduleIndex)}`} style={s.crumb}>
        <ArrowLeft size={16} color={colors.mutedForeground} />
        <T numberOfLines={1} variant="small" style={s.crumbBook}>{book.title}</T>
        <ChevronRight size={14} color={colors.mutedForeground} />
        <T variant="small" style={{ color: colors.primary }}>{words.chapterLabel(moduleIndex)}</T>
      </Pressable>
      <View style={s.tools}>
        {languageControl}
        <Button variant="outline" size="sm" icon={ListTree} onPress={() => setTocOpen(true)}>{t.contents}</Button>
      </View>

      {fieldHead ? (
        <FieldbookHead lesson={lesson} module={module} sectionLabel={words.chapterLabel(moduleIndex)} accent={lessonAccent!} language={language} t={t}
          targetWeeks={schedule ? weekSpan(schedule) : undefined} actions={actions} onStep={(id) => { if (id !== lesson.id) go(id); }} />
      ) : (
      <View style={s.head}>
        <T style={s.kicker}>{words.chapterLabel(moduleIndex).toUpperCase()} · {t.lessonOf(words.lessonLabel(moduleIndex, lessonIndex), module.lessons.length).toUpperCase()}</T>
        {words.lessonName ? <T style={s.fileName}>{words.lessonName(lesson.title, moduleIndex, lessonIndex)}</T> : null}
        <T variant="small">{module.title}</T>
        <T style={s.title} accessibilityRole="header">{lesson.title}</T>
        <View style={s.chips}>
          <View style={s.chip}><Clock3 size={14} color={colors.foreground} /><T style={s.chipText}>{t.minutes(lesson.minutes)}</T></View>
          {videos > 0 ? <View style={s.chip}><T style={s.chipText}>{t.videoCount(videos)}</T></View> : null}
          {schedule ? <View style={[s.chip, s.chipTeal]}><CalendarDays size={14} color={colors.ledger} /><T style={[s.chipText, { color: colors.ledger }]}>{t.targetWeek(weekSpan(schedule))}</T></View> : null}
          {marked?.read ? <View style={[s.chip, s.chipTeal]}><Check size={14} color={colors.ledger} /><T style={[s.chipText, { color: colors.ledger }]}>{t.read}</T></View> : null}
        </View>
        <View style={s.actions}>{actions}</View>
      </View>
      )}

      {!fieldHead && lessonIndex === 0 && module.objectives.length > 0 ? (
        <View style={s.objectives}>
          <View style={s.row}><Target size={16} color={colors.ledger} /><T style={s.objTitle}>{t.byEndOfChapter}</T></View>
          {module.objectives.map((o) => <View key={o} style={s.row}><Check size={16} color={colors.ledger} /><T style={[s.objText, s.flex]}>{o}</T></View>)}
        </View>
      ) : null}

      <View style={s.blocks}>
        {lesson.blocks.map((block, index) => (
          <ContentBlock key={`${lesson.id}-${language}-${index}`} block={block} index={index} words={words} t={t} storageKey={`${book.courseId}-${lesson.id}-${index}`} />
        ))}
      </View>

      <TeachBack courseId={book.courseId} module={module} questions={lesson.questions} language={language} canSubmit={canSave} previewMode={previewMode} t={t} />

      {canSave && !marked?.read ? (
        <View style={s.finish}>
          <T style={s.finishTitle}>{t.finished}</T>
          <T variant="small">{t.finishedHint}</T>
          <Button icon={Check} disabled={save.isPending} onPress={() => apply({ read: true }, next ? () => go(next.lesson.id) : undefined)}>{next ? t.markReadContinue : t.markRead}</Button>
        </View>
      ) : null}

      <View style={s.nav}>
        {prev ? <NavCard label={t.prevLesson} title={prev.lesson.title} onPress={() => go(prev.lesson.id)} /> : null}
        {next ? <NavCard label={t.nextLesson} title={next.lesson.title} onPress={() => go(next.lesson.id)} end />
          : <NavCard label={t.backToContents} title={book.title} onPress={() => router.replace(`/study/${book.courseId}`)} end />}
      </View>

      <ContentsSheet open={tocOpen} onClose={() => setTocOpen(false)} book={book} lessons={lessons} current={lesson.id} progress={progress} enrollment={enrollment} words={words} t={t}
        onPick={(id) => { setTocOpen(false); if (id !== lesson.id) go(id); }} onCover={() => { setTocOpen(false); router.replace(`/study/${book.courseId}`); }} />
    </View>
    </BookStyleContext.Provider>
  );
}

function NavCard({ label, title, onPress, end }: { label: string; title: string; onPress: () => void; end?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={({ pressed }) => [s.navCard, pressed && { opacity: 0.85 }]}>
      <View style={[s.row, end && { justifyContent: 'flex-end' }]}>
        {!end ? <ArrowLeft size={12} color={colors.mutedForeground} /> : null}
        <T variant="small" style={s.tiny}>{label}</T>
        {end ? <ArrowRight size={12} color={colors.mutedForeground} /> : null}
      </View>
      <T style={[s.navTitle, end && { textAlign: 'right' }]}>{title}</T>
    </Pressable>
  );
}

function ContentsSheet({ open, onClose, book, lessons, current, progress, enrollment, words, t, onPick, onCover }: {
  open: boolean; onClose: () => void; book: Book; lessons: FlatLesson[]; current: string; progress: Map<string, StudyProgress>; enrollment?: Enrollment;
  words: DesignWords; t: StudyText; onPick: (id: string) => void; onCover: () => void;
}) {
  const count = lessons.filter((item) => progress.get(item.lesson.id)?.read).length;
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.sheet}>
        <View style={s.sheetHead}>
          <T variant="h3" style={s.flex}>{t.bookContents}</T>
          <Button variant="ghost" size="icon" icon={X} label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={s.sheetBody}>
          <Pressable onPress={onCover} accessibilityRole="link" style={s.tocBook}>
            <T style={s.kicker}>{words.contentsTitle.toUpperCase()}</T>
            <T style={s.tocBookTitle}>{book.title}</T>
            <Meter value={lessons.length ? (count / lessons.length) * 100 : 0} tone="accent" />
            <T variant="small" style={s.tiny}>{t.lessonsRead(count, lessons.length)}</T>
          </Pressable>
          {book.modules.map((module, mi) => {
            const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
            const complete = module.lessons.length > 0 && module.lessons.every((l) => progress.get(l.id)?.read);
            const here = module.lessons.some((l) => l.id === current);
            return (
              <View key={module.id} style={s.tocModule}>
                <View style={s.row}>
                  <View style={[s.tocN, complete ? { backgroundColor: colors.ledger } : here ? { backgroundColor: colors.accent } : null]}>
                    {complete ? <Check size={12} strokeWidth={3} color={colors.white} /> : <T style={[s.tocNText, here && { color: colors.white }]}>{mi + 1}</T>}
                  </View>
                  <View style={s.flex}>
                    <T style={s.tocChapter}>{words.chapterLabel(mi).toUpperCase()}</T>
                    <T style={[s.tocModuleTitle, here && { color: colors.primary }]}>{module.title}</T>
                    {schedule ? <T variant="small" style={s.tiny}>{t.targetWeek(weekSpan(schedule))}</T> : null}
                  </View>
                </View>
                <View style={s.tocLessons}>
                  {module.lessons.map((l) => {
                    const on = l.id === current;
                    const read = !!progress.get(l.id)?.read;
                    return (
                      <Pressable key={l.id} onPress={() => onPick(l.id)} accessibilityRole="link" accessibilityState={{ selected: on }} style={[s.tocLesson, on && s.tocLessonOn]}>
                        {read ? <Check size={14} color={on ? colors.primaryForeground : colors.ledger} accessibilityLabel={t.read} /> : <Circle size={14} color={on ? colors.primaryForeground : colors.mutedForeground} style={{ opacity: on ? 1 : 0.5 }} accessibilityLabel={t.unread} />}
                        <T style={[s.tocLessonText, on && { color: colors.primaryForeground, fontFamily: fonts.bold }]}>{l.title}</T>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tiny: { fontSize: 12, lineHeight: 17 },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  crumbBook: { flexShrink: 1 },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
  head: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, padding: space.xl, gap: 6 },
  kicker: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 17, letterSpacing: 1.6, color: colors.accent },
  fileName: { fontFamily: fonts.mono, fontSize: 12, color: colors.mutedForeground },
  title: { fontFamily: fonts.black, fontSize: 28, lineHeight: 33, color: colors.primary, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, marginTop: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4 },
  chipTeal: { backgroundColor: colors.ledgerSoft },
  chipText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.foreground },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  objectives: { borderLeftWidth: 4, borderColor: colors.ledger, backgroundColor: 'rgba(228,242,241,0.65)', borderRadius: radius.card, padding: space.lg, gap: space.sm },
  objTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  objText: { fontSize: 14, lineHeight: 21 },
  blocks: { gap: space.xl, paddingHorizontal: 2 },
  finish: { borderWidth: 1, borderColor: 'rgba(44,109,106,0.3)', backgroundColor: 'rgba(228,242,241,0.5)', borderRadius: radius.card, padding: space.lg, gap: space.sm, alignItems: 'flex-start' },
  finishTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  nav: { gap: space.md, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.lg },
  navCard: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, padding: space.lg, gap: 4, minHeight: 80 },
  navTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: colors.primary },
  missing: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  sheet: { flex: 1, backgroundColor: colors.background },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.border },
  sheetBody: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  tocBook: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, padding: space.lg, gap: 6 },
  tocBookTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.primary },
  tocModule: { gap: 6 },
  tocN: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  tocNText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  tocChapter: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1, color: colors.mutedForeground },
  tocModuleTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: 'rgba(22,27,59,0.8)' },
  tocLessons: { marginLeft: 11, borderLeftWidth: 1, borderColor: colors.border, paddingLeft: 10, gap: 2 },
  tocLesson: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: 40, borderRadius: radius.md, paddingHorizontal: 8, paddingVertical: 8 },
  tocLessonOn: { backgroundColor: colors.primary },
  tocLessonText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.mutedForeground },
});
