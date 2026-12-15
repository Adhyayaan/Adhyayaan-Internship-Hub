import type { ReactNode } from 'react';
import type { StudyReader, StudyOutline } from '@workspace/api-client-react';
import type { BlockLabels } from '@/components/study/blocks';

export type CoverStats = {
  chapters: number;
  chaptersDone: number;
  lessons: number;
  read: number;
  pct: number;
  minutes: number;
  minutesLeft: number;
  bookmarks: number;
  videos: number;
};

export type CoverProps = {
  book: StudyReader & StudyOutline;
  stats: CoverStats;
  /** "Start reading" / "Resume reading" button, already linked. */
  primaryAction: ReactNode;
  contentsHref: string;
  nextUp?: { title: string; href: string };
  isSignedIn: boolean;
  previewMode: boolean;
  /** One line about pacing ("Your 60-hour pathway sets a target week…"); empty in preview. */
  pacingNote: ReactNode;
  guideCurated: boolean;
};

/**
 * Everything that makes one course's book look like itself. The reading logic (progress, navigation,
 * coaching) is shared; a design changes the cover, the words used for parts of the book, its fonts,
 * and, through CSS scoped to [data-design], how every block looks.
 */
export type BookDesign = {
  id: string;
  /** Google Fonts css2 family query, loaded only when this book is open. */
  fonts?: string;
  Cover: (props: CoverProps) => ReactNode;
  contentsTitle: string;
  chapterLabel: (moduleIndex: number) => string;
  lessonLabel: (moduleIndex: number, lessonIndex: number) => string;
  /** Optional per-lesson name shown in the contents (for example a notebook file name). */
  lessonName?: (title: string, moduleIndex: number, lessonIndex: number) => string;
  blockLabels: BlockLabels;
  /** Heading of the "before you begin" front matter on the cover page. */
  beforeYouBegin: string;
};

export const pad = (n: number) => String(n).padStart(2, '0');

export function readingTime(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hours`;
}
