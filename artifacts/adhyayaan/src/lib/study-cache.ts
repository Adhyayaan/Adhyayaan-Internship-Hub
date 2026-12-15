import type { StudyProgress, StudyReader } from '@workspace/api-client-react';

export const readerKey = (courseId: string, userId: string, guideId?: string) =>
  ['study-reader', courseId, userId, guideId ?? null] as const;

export function savedLanguage(courseId: string, languages: string[]) {
  try {
    const saved = localStorage.getItem(`adhyayaan-study-language-${courseId}`);
    if (saved && languages.includes(saved)) return saved;
  } catch { /* Storage may be disabled. */ }
  return languages.includes('en') ? 'en' : languages[0] ?? 'en';
}

// Progress is shared across languages. A slower earlier save must not undo a
// newer bookmark, completion, or reading position.
export function mergeProgress(reader: StudyReader, saved: StudyProgress): StudyReader {
  const old = reader.progress.find((item) => item.lessonId === saved.lessonId);
  if (old && old.updatedAt > saved.updatedAt) return reader;
  const progress = old
    ? reader.progress.map((item) => item.lessonId === saved.lessonId ? saved : item)
    : [...reader.progress, saved];
  return { ...reader, progress };
}
