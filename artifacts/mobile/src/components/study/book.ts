import { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSaveStudyProgress, type Enrollment, type StudyProgress, type StudyReader } from '@workspace/api-client-react';
import { errMsg, lessonOptions, localizeDesign, mergeProgress, orderedLessons, outlineOptions, readerKey, readerOptions, savedLanguage, studyText, wordsFor } from '../../shared';

// Reader state shared by the study cover and lesson screens (port of StudyBookReader / PublishedReader in pages/study.tsx).

// shortcut: the chosen book language lasts for this app session (the web keeps it in localStorage), move to AsyncStorage when needed.
const chosenLanguage = new Map<string, string>();

export const isAccessError = (error: unknown) => [401, 403, 404].includes((error as { status?: number })?.status ?? 0);
export const weekSpan = (schedule: { startWeek: number; endWeek: number }) =>
  schedule.startWeek === schedule.endWeek ? String(schedule.startWeek) : `${schedule.startWeek}–${schedule.endWeek}`;

export function useReader(courseId: string, accountId: string, enrollment?: Enrollment) {
  return useQuery({ ...readerOptions(courseId, accountId, enrollment?.assignedGuide?.id), refetchInterval: 60_000 });
}

/** The outline and (optionally) one lesson in the chosen language, with a language switch that waits for the new text. */
export function useBook(reader: StudyReader, accountId: string, lessonId?: string) {
  const client = useQueryClient();
  const [language, setLanguage] = useState(() => chosenLanguage.get(reader.courseId) ?? savedLanguage(reader.courseId, reader.availableLanguages));
  const [pending, setPending] = useState<string | null>(null);
  const outline = useQuery(outlineOptions(reader, accountId, language));
  const lesson = useQuery(lessonOptions(reader, accountId, language, lessonId ?? ''));
  const book = useMemo(() => outline.data && { ...reader, ...outline.data }, [reader, outline.data]);
  const t = studyText(language);
  const words = localizeDesign(wordsFor(reader.presentation.layoutId), t);

  // A 409 means a new edition was published: reload the reader so every key moves to it.
  const error = outline.error ?? lesson.error;
  useEffect(() => {
    if (error && (error as { status?: number }).status === 409) void client.invalidateQueries({ queryKey: readerKey(reader.courseId, accountId) });
  }, [error, client, reader.courseId, accountId]);

  const choose = (next: string) => {
    if (next === language || pending) return;
    setPending(next);
    Promise.all([
      client.fetchQuery(outlineOptions(reader, accountId, next)),
      lessonId ? client.fetchQuery(lessonOptions(reader, accountId, next, lessonId)) : null,
    ]).then(() => {
      chosenLanguage.set(reader.courseId, next);
      setLanguage(next);
    }, (reason) => Alert.alert(t.languageFailed, errMsg(reason))).finally(() => setPending(null));
  };

  return { book, outline, lesson, language, pending, choose, t, words };
}

export type Book = NonNullable<ReturnType<typeof useBook>['book']>;

export function progressMap(book: Book) {
  return new Map<string, StudyProgress>(book.progress.map((entry) => [entry.lessonId, entry]));
}

export function coverStats(book: Book) {
  const items = orderedLessons(book);
  const progress = progressMap(book);
  const inBook = (id: string) => items.some((item) => item.lesson.id === id);
  const latest = [...book.progress].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).find((entry) => inBook(entry.lessonId));
  const read = book.progress.filter((entry) => entry.read && inBook(entry.lessonId)).length;
  return {
    items, progress, latest,
    resume: latest ? items.find((item) => item.lesson.id === latest.lessonId) : items[0],
    nextUnread: items.find((item) => !progress.get(item.lesson.id)?.read),
    chapters: book.modules.length,
    chaptersDone: book.modules.filter((m) => m.lessons.length > 0 && m.lessons.every((l) => progress.get(l.id)?.read)).length,
    lessons: items.length,
    read,
    pct: items.length ? Math.round((read / items.length) * 100) : 0,
    minutes: items.reduce((sum, item) => sum + item.lesson.minutes, 0),
    minutesLeft: items.filter((item) => !progress.get(item.lesson.id)?.read).reduce((sum, item) => sum + item.lesson.minutes, 0),
    bookmarks: items.filter((item) => progress.get(item.lesson.id)?.bookmarked).length,
    videos: items.reduce((sum, item) => sum + item.lesson.videoCount, 0),
  };
}

/** Saves read, bookmark and reading position, merging the result into the cached reader. */
export function useSaveProgress(courseId: string, accountId: string, enrollment?: Enrollment) {
  const client = useQueryClient();
  return useSaveStudyProgress({ mutation: {
    onSuccess: async (saved) => {
      const key = readerKey(courseId, accountId, enrollment?.assignedGuide?.id);
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<StudyReader>(key, (reader) => reader && mergeProgress(reader, saved));
    },
  } });
}
