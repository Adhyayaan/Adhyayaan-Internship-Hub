import { queryOptions } from '@tanstack/react-query';
import { getStudyLesson, getStudyOutline, getStudyReader, type StudyReader } from '@workspace/api-client-react';
import { readerKey } from './study-cache';

export const contentLifetime = 15 * 60_000;

export function readerOptions(courseId: string, userId: string, guideId?: string) {
  return queryOptions({
    queryKey: readerKey(courseId, userId, guideId),
    queryFn: ({ signal }) => getStudyReader(courseId, { signal }),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

// Scope even published text to the authenticated account and edition. A new
// publication or reassignment selects a different key for every translation.
export function outlineOptions(reader: Pick<StudyReader, 'courseId' | 'editionId'>, userId: string, language: string) {
  const { courseId, editionId } = reader;
  return queryOptions({
    queryKey: ['study-content', courseId, userId, editionId, language] as const,
    queryFn: ({ signal }) => getStudyOutline(courseId, editionId, language, { signal }),
    staleTime: contentLifetime,
    gcTime: contentLifetime,
    retry: false,
  });
}

export function lessonOptions(reader: StudyReader, userId: string, language: string, lessonId: string) {
  const { courseId, editionId } = reader;
  return queryOptions({
    queryKey: ['study-content', courseId, userId, editionId, language, lessonId] as const,
    queryFn: ({ signal }) => getStudyLesson(courseId, editionId, language, encodeURIComponent(lessonId), { signal }),
    enabled: !!lessonId,
    staleTime: contentLifetime,
    gcTime: contentLifetime,
    retry: false,
  });
}
