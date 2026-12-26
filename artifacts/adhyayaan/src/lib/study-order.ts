import type { StudyOutline } from '@workspace/api-client-react';

/** Every lesson of a book in reading order, with its chapter and positions. Shared with the mobile app. */
export function orderedLessons(outline: StudyOutline) {
  let index = 0;
  return outline.modules.flatMap((module, moduleIndex) =>
    module.lessons.map((lesson, lessonIndex) => ({ module, lesson, moduleIndex, lessonIndex, index: index++ })),
  );
}

export type FlatLesson = ReturnType<typeof orderedLessons>[number];
