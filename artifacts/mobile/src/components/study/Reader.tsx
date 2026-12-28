import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight, BookOpen, Check, ChevronDown, Clock3, Info, Layers, Lock, LockKeyhole, Target } from 'lucide-react-native';
import { getListEnrollmentsQueryKey, useListEnrollments, type Enrollment, type StudyOutlineModule, type StudyProgress, type StudyReader } from '@workspace/api-client-react';
import { formatIndiaDate, type DesignWords, type StudyText } from '../../shared';
import { useAuth } from '../../lib/auth';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { BackLink, CardSkeletons, ErrorPanel, Meter } from '../../ui/bits';
import { Screen } from '../../ui/Screen';
import { coverStats, isAccessError, useBook, useReader, weekSpan, type Book } from './book';
import { FrontMatter, Intro, LanguagePicker, ProgressRing } from './Parts';
import { Lesson } from './Lesson';
import { FieldbookCover, NotebookCover, Primary, SopCover, type DesignCoverProps } from './Covers';
import { BookStyleContext, isFieldbook } from './design';

// Port of pages/study.tsx. Each book gets its design's cover (Covers.tsx) and its theme colours; slides and
// read-aloud stay on the website (docs/mobile-app.md).

export const lessonHref = (courseId: string, lessonId: string) => `/study/${courseId}/${encodeURIComponent(lessonId)}` as const;

export function StudyScreen({ courseId, lessonId }: { courseId: string; lessonId?: string }) {
  const { user, isLoading } = useAuth();
  const staff = !!user && (user.isGuide || user.isAdmin);
  const enrollments = useListEnrollments({ query: { queryKey: getListEnrollmentsQueryKey(), enabled: !!user && !staff } });
  const enrollment = enrollments.data?.find((e) => e.course.id === courseId);
  const body = isLoading || !user || (!staff && enrollments.isLoading) ? <CardSkeletons n={2} height={240} />
    : !staff && enrollments.error ? <ErrorPanel error={enrollments.error} onRetry={() => enrollments.refetch()} />
    : !staff && !enrollment?.assignedGuide ? <Locked courseId={courseId} reason={enrollment ? 'guide' : 'enroll'} />
    : <Published courseId={courseId} lessonId={lessonId} accountId={user.id} enrollment={enrollment} previewMode={staff} />;
  return <Screen>{body}</Screen>;
}

type ReaderProps = { courseId: string; lessonId?: string; accountId: string; enrollment?: Enrollment; previewMode: boolean };

function Published(props: ReaderProps) {
  const reader = useReader(props.courseId, props.accountId, props.enrollment);
  if (reader.error && (!reader.data || isAccessError(reader.error))) return <ErrorPanel error={reader.error} onRetry={() => reader.refetch()} />;
  if (!reader.data) return <CardSkeletons n={2} height={240} />;
  return <PublishedBook key={`${props.accountId}:${reader.data.editionId}`} {...props} reader={reader.data} />;
}

function PublishedBook({ reader, courseId, lessonId, accountId, enrollment, previewMode }: ReaderProps & { reader: StudyReader }) {
  const b = useBook(reader, accountId, lessonId);
  const missing = (b.lesson.error as { status?: number } | null)?.status === 404;
  if (b.outline.error || (b.lesson.error && !missing)) {
    return <ErrorPanel error={b.outline.error ?? b.lesson.error} onRetry={() => { if (b.outline.error) void b.outline.refetch(); if (b.lesson.error) void b.lesson.refetch(); }} />;
  }
  if (!b.book || (lessonId && !b.lesson.data && !missing)) return <CardSkeletons n={2} height={240} />;
  if (!b.book.modules.length) return <EmptyBook courseId={courseId} />;
  const style = { layoutId: b.book.presentation.layoutId, theme: b.book.presentation.theme, accent: b.book.presentation.theme.accent };
  const language = <LanguagePicker languages={b.book.availableLanguages} language={b.language} pending={b.pending} onChange={b.choose} t={b.t} />;
  return (
    <BookStyleContext.Provider value={style}>
      {lessonId
        ? <Lesson book={b.book} lesson={b.lesson.data} lessonId={lessonId} words={b.words} t={b.t} language={b.language} languageControl={language} accountId={accountId} enrollment={enrollment} previewMode={previewMode} />
        : <Cover book={b.book} words={b.words} t={b.t} languageControl={language} enrollment={enrollment} previewMode={previewMode} />}
    </BookStyleContext.Provider>
  );
}

function Cover({ book, words, t, languageControl, enrollment, previewMode }: { book: Book; words: DesignWords; t: StudyText; languageControl: React.ReactNode; enrollment?: Enrollment; previewMode: boolean }) {
  const st = coverStats(book);
  const [noteOpen, setNoteOpen] = useState(false);
  const open = (id: string) => router.push(lessonHref(book.courseId, id));
  const layoutId = book.presentation.layoutId;
  const designProps = { book, st, t, enrollment, previewMode, onOpen: open };
  return (
    <View style={s.gap}>
      <View style={s.topRow}>
        <BackLink label={previewMode ? t.allCourseBooks : t.internshipOverview} fallback={previewMode ? '/guide/curriculum' : `/courses/${book.courseId}`} />
        {languageControl}
      </View>

      {isFieldbook(layoutId) ? <FieldbookCover {...designProps} layoutId={layoutId} />
        : layoutId === 'python-notebook' ? <NotebookCover {...designProps} />
        : layoutId === 'lab-sop' ? <SopCover {...designProps} />
        : <DefaultCover {...designProps} />}

      {book.frontMatter ? <FrontMatter frontMatter={book.frontMatter} title={words.beforeYouBegin} t={t} /> : null}

      <View style={s.note}>
        <Pressable onPress={() => setNoteOpen(!noteOpen)} accessibilityRole="button" accessibilityState={{ expanded: noteOpen }} style={s.noteHead}>
          <Info size={16} color={colors.accent} /><T style={[s.noteTitle, s.flex]}>{t.noteBeforeYouBegin}</T>
          <ChevronDown size={18} color={colors.mutedForeground} style={noteOpen ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </Pressable>
        {noteOpen ? <T style={s.noteBody}>{book.editorialNote}</T> : null}
      </View>

      <View style={s.contentsHead}>
        <T variant="h2" accessibilityRole="header">{words.contentsTitle}</T>
        {!previewMode ? <T variant="small">{t.pctRead(st.pct)}</T> : null}
      </View>
      {book.modules.map((module, i) => (
        <ChapterCard key={module.id} words={words} t={t} module={module} index={i} progress={st.progress} enrollment={enrollment} onOpen={open}
          upNext={!previewMode && !!st.nextUnread && module.lessons.some((l) => l.id === st.nextUnread!.lesson.id)} />
      ))}
    </View>
  );
}

function DefaultCover({ book, st, t, enrollment, previewMode, onOpen: open }: DesignCoverProps) {
  const theme = book.presentation.theme;
  return (
    <View style={[s.cover, { backgroundColor: theme.ink }]}>
      <T style={[s.coverKicker, { color: theme.secondary }]}>STUDY BOOK · COURSE {book.courseId}</T>
      <T style={s.coverTitle} accessibilityRole="header">{book.title}</T>
      <Intro text={book.introduction} t={t} />
      {/* The default design's primary action is white (designs.css .study-book[data-design="default"] .study-primary). */}
      <Primary props={{ book, st, t, enrollment, previewMode, onOpen: open }} bg={colors.white} fg={colors.primary} />
      <View style={s.coverStats}>
        <View style={s.stat}><Layers size={16} color="rgba(255,255,255,0.75)" /><T style={s.coverMuted}>{st.chapters} {t.chapterWord(st.chapters)}</T></View>
        <View style={s.stat}><BookOpen size={16} color="rgba(255,255,255,0.75)" /><T style={s.coverMuted}>{t.lessonCount(st.lessons)}</T></View>
        <View style={s.stat}><Clock3 size={16} color="rgba(255,255,255,0.75)" /><T style={s.coverMuted}>{t.readingTime(st.minutes)}</T></View>
      </View>
      {!previewMode ? <T style={s.coverMuted}>{enrollment ? t.pacingEnrolled(enrollment.hours) : `${t.readFreely} ${t.joinPathway} ${t.joinPathwayTail}`}</T> : null}
      {book.scope === 'guide' ? <View style={s.curated}><LockKeyhole size={16} color={colors.white} /><T style={[s.coverMuted, s.flex, { color: colors.white }]}>{t.guideCurated}</T></View> : null}

      <View style={s.panel}>
        {previewMode ? (
          <><T style={s.panelKicker}>LEARNER VIEW PREVIEW</T><T style={s.coverMuted}>This read-only view does not record learner progress, bookmarks or adaptive practice.</T></>
        ) : (
          <>
            <View style={s.row}>
              <ProgressRing value={st.pct} color={theme.secondary} />
              <View>
                <T style={s.panelBig}>{st.read}<T style={s.panelOf}> / {st.lessons}</T></T>
                <T style={s.panelSmall}>lessons marked read</T>
              </View>
            </View>
            <View style={s.dl}>
              <View style={s.dlRow}><T style={s.dt}>Chapters finished</T><T style={s.dd}>{st.chaptersDone} of {st.chapters}</T></View>
              <View style={s.dlRow}><T style={s.dt}>Reading left</T><T style={s.dd}>{st.minutesLeft ? t.readingTime(st.minutesLeft) : 'None'}</T></View>
              <View style={s.dlRow}><T style={s.dt}>Bookmarked</T><T style={s.dd}>{st.bookmarks} {t.lessonWord(st.bookmarks)}</T></View>
            </View>
            {st.nextUnread ? (
              <Pressable onPress={() => open(st.nextUnread!.lesson.id)} accessibilityRole="link" style={s.upNext}>
                <T style={s.panelKicker}>{t.upNext.toUpperCase()}</T>
                <T numberOfLines={2} style={s.upNextTitle}>{st.nextUnread.lesson.title}</T>
              </Pressable>
            ) : st.lessons > 0 ? <T style={[s.upNext, s.upNextTitle]}>Every lesson is read. Well done.</T> : null}
          </>
        )}
      </View>
    </View>
  );
}

function ChapterCard({ words, t, module, index, progress, enrollment, onOpen, upNext }: {
  words: DesignWords; t: StudyText; module: StudyOutlineModule; index: number; progress: Map<string, StudyProgress>; enrollment?: Enrollment; onOpen: (id: string) => void; upNext: boolean;
}) {
  const [goals, setGoals] = useState(false);
  const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
  const total = module.lessons.length;
  const done = module.lessons.filter((l) => progress.get(l.id)?.read).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const minutes = module.lessons.reduce((sum, l) => sum + l.minutes, 0);
  const complete = total > 0 && done === total;
  const badge = words.chapterLabel(index).split(/[\s_]+/).filter(Boolean).pop()?.replace(/\/$/, '') ?? String(index + 1).padStart(2, '0');
  return (
    <View style={[s.chapter, upNext && s.chapterUpNext]}>
      <View style={s.chapterHead}>
        <View style={[s.chapterN, complete && { backgroundColor: colors.ledger }]}>
          {complete ? <Check size={20} strokeWidth={3} color={colors.white} /> : <T style={s.chapterNText}>{badge}</T>}
        </View>
        <View style={s.flex}>
          <View style={s.chapterKickerRow}>
            <T style={s.chapterKicker}>{words.chapterLabel(index).toUpperCase()}</T>
            {module.extended ? <T style={[s.chapterKicker, { color: colors.mutedForeground }]}>{t.extended.toUpperCase()}</T> : null}
            {upNext ? <View style={s.upNextPill}><T style={s.upNextPillText}>{t.upNext.toUpperCase()}</T></View> : null}
          </View>
          <T variant="h3">{module.title}</T>
          <T variant="small" style={s.tiny}>{t.lessonCount(total)} · {t.minutes(minutes)}</T>
        </View>
      </View>
      <View style={s.pacing}>
        <View style={s.dlRow}>
          <T style={[s.tiny, s.bold]}>{complete ? t.chapterRead : t.doneOfTotal(done, total)}</T>
          <T variant="small" style={[s.tiny, s.flexEnd]}>{schedule ? `${t.targetWeek(weekSpan(schedule))} · ${t.byDate(formatIndiaDate(schedule.endDate))}` : enrollment ? t.notInPath(enrollment.hours) : `${pct}%`}</T>
        </View>
        <Meter value={pct} tone="accent" label={t.doneOfTotal(done, total)} />
      </View>
      <View style={s.lessons}>
        {module.lessons.map((lesson, li) => {
          const read = !!progress.get(lesson.id)?.read;
          return (
            <Pressable key={lesson.id} onPress={() => onOpen(lesson.id)} accessibilityRole="link" style={({ pressed }) => [s.lessonRow, li > 0 && s.lessonRule, pressed && { backgroundColor: colors.secondary }]}>
              <View style={[s.lessonN, read && { backgroundColor: colors.ledgerSoft }]}>
                {read ? <Check size={14} strokeWidth={3} color={colors.ledger} accessibilityLabel={t.read} /> : <T style={s.lessonNText}>{li + 1}</T>}
              </View>
              <View style={s.flex}>
                {words.lessonName ? <T numberOfLines={1} style={s.fileName}>{words.lessonName(lesson.title, index, li)}</T> : null}
                <T style={s.lessonTitle}>{lesson.title}</T>
                <T variant="small" style={s.tiny}>{t.minutes(lesson.minutes)}{lesson.videoCount > 0 ? ` · ${t.videoCount(lesson.videoCount)}` : ''}</T>
              </View>
              <ArrowRight size={16} color={colors.mutedForeground} />
            </Pressable>
          );
        })}
      </View>
      {module.objectives.length > 0 ? (
        <View>
          <Pressable onPress={() => setGoals(!goals)} accessibilityRole="button" accessibilityState={{ expanded: goals }} style={s.goalsHead}>
            <Target size={16} color={colors.ledger} /><T style={s.goalsTitle}>{t.whatYouWillLearn(module.objectives.length)}</T>
            <ChevronDown size={16} color={colors.ledger} style={goals ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </Pressable>
          {goals ? module.objectives.map((o) => <View key={o} style={s.goal}><Check size={16} color={colors.ledger} /><T style={[s.goalText, s.flex]}>{o}</T></View>) : null}
        </View>
      ) : null}
    </View>
  );
}

function Locked({ courseId, reason }: { courseId: string; reason: 'enroll' | 'guide' }) {
  return (
    <View style={s.locked}>
      <View style={s.lockIcon}><Lock size={20} color={colors.primaryForeground} /></View>
      <T variant="h2" style={s.center}>{reason === 'enroll' ? 'Enroll to open the study book' : 'Your study book opens soon'}</T>
      <T variant="muted" style={s.center}>{reason === 'enroll'
        ? 'The chapters, activities and teach-backs open once you enroll in this internship and a guide is assigned to you. The internship overview shows what the book covers.'
        : 'You are enrolled. The chapters open as soon as a guide is assigned to your internship. Until then, the internship overview shows what the book covers.'}</T>
      <Button onPress={() => router.push(`/courses/${courseId}`)}>View internship overview</Button>
    </View>
  );
}

function EmptyBook({ courseId }: { courseId: string }) {
  return (
    <View style={s.locked}>
      <BookOpen size={32} color={colors.ledger} />
      <T style={s.chapterKicker}>STUDY BOOK UNAVAILABLE</T>
      <T variant="h2" style={s.center}>This course book is not ready yet</T>
      <T variant="muted" style={s.center}>Course {courseId} has no published study material yet. There are no placeholder chapters to read.</T>
      <Button variant="outline" onPress={() => router.push(`/courses/${courseId}`)}>View internship overview</Button>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  flexEnd: { flexShrink: 1, textAlign: 'right' },
  gap: { gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  bold: { fontFamily: fonts.bold, color: colors.foreground },
  tiny: { fontSize: 12, lineHeight: 17 },
  center: { textAlign: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
  cover: { borderRadius: 26, padding: space.xl, gap: space.lg, overflow: 'hidden' },
  coverKicker: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 2.2 },
  coverTitle: { fontFamily: fonts.black, fontSize: 30, lineHeight: 34, color: colors.white, letterSpacing: -0.4 },
  coverStats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coverMuted: { fontSize: 14, lineHeight: 21, color: 'rgba(255,255,255,0.78)' },
  curated: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.md, padding: space.md },
  panel: { backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', borderRadius: radius.card, padding: space.lg, gap: space.lg },
  panelKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: 'rgba(255,255,255,0.6)' },
  panelBig: { fontFamily: fonts.black, fontSize: 24, lineHeight: 28, color: colors.white },
  panelOf: { fontFamily: fonts.regular, fontSize: 16, color: 'rgba(255,255,255,0.7)' },
  panelSmall: { fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  dl: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.15)', paddingVertical: space.md, gap: 8 },
  dlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  dt: { fontSize: 14, color: 'rgba(255,255,255,0.7)' },
  dd: { fontFamily: fonts.bold, fontSize: 14, color: colors.white },
  upNext: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: 10, gap: 2 },
  upNextTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.white },
  note: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  noteTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  noteBody: { fontSize: 14, lineHeight: 22, color: colors.foreground },
  contentsHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm, marginTop: space.sm },
  chapter: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, padding: space.lg, gap: space.md },
  chapterUpNext: { borderColor: 'rgba(229,83,46,0.45)', borderWidth: 2 },
  chapterHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  chapterN: { width: 44, height: 44, borderRadius: radius.lg, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  chapterNText: { fontFamily: fonts.black, fontSize: 17, color: colors.primary },
  chapterKickerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  chapterKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.5, color: colors.accent },
  upNextPill: { backgroundColor: colors.accent, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 1 },
  upNextPillText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1, color: colors.accentForeground },
  pacing: { backgroundColor: 'rgba(238,231,216,0.5)', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: 10, gap: 8 },
  lessons: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.card },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.md, paddingVertical: 10 },
  lessonRule: { borderTopWidth: 1, borderColor: colors.border },
  lessonN: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  lessonNText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
  fileName: { fontFamily: fonts.mono, fontSize: 11, color: colors.mutedForeground },
  lessonTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.primary },
  goalsHead: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  goalsTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  goal: { flexDirection: 'row', gap: 8, paddingVertical: 3 },
  goalText: { fontSize: 14, lineHeight: 21 },
  locked: { alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, paddingHorizontal: space.xl, paddingVertical: space.xxl },
  lockIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
