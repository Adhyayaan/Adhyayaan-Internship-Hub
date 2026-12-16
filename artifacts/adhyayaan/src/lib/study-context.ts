import { createContext } from 'react';
import type { CourseStudyBookLesson, StudyOutline } from '@workspace/api-client-react';

// Share only the currently displayed translation with the floating check-in.
export type ActiveStudy = {
  courseId: string;
  outline: StudyOutline;
  lesson?: CourseStudyBookLesson;
};

export const StudyLayout = createContext({ hideMenu: false, hideContents: false });

export const ShareStudy = createContext<(study: ActiveStudy | null) => void>(() => {});
