import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import type { StudyBookPresentation } from '@workspace/api-client-react';

// Colours of the web's book designs (components/study/designs/*.css, survey-html.css), keyed by layoutId.

export const serif = Platform.select({ ios: 'Georgia', default: 'serif' });

/** The eight stage colours of the fieldbook and ledger; each lesson of a chapter takes one as its accent. */
const STAGES = {
  'survey-fieldbook': ['#c2410c', '#b45309', '#4d7c0f', '#0f766e', '#0369a1', '#4338ca', '#7e22ce', '#be185d'],
  'business-ledger': ['#b3261e', '#8f5400', '#2f6b4f', '#0e6b6b', '#1d4e89', '#4b3f8f', '#7a3e6e', '#6b5426'],
} as const;
// Lesson 1, 2, 3 of a chapter use these stages (survey-html.css and business-ledger.css [data-lesson]).
const LESSON_STAGE = { 'survey-fieldbook': [0, 3, 5], 'business-ledger': [2, 4, 0] } as const;

export const isFieldbook = (layoutId: string): layoutId is keyof typeof STAGES => layoutId in STAGES;

export function stageColors(layoutId: string): readonly string[] | null {
  return isFieldbook(layoutId) ? STAGES[layoutId] : null;
}

export function lessonColor(layoutId: string, lessonIndex: number): string | null {
  if (!isFieldbook(layoutId)) return null;
  return STAGES[layoutId][LESSON_STAGE[layoutId][lessonIndex] ?? LESSON_STAGE[layoutId][0]];
}

/** The authored lesson boxes (survey-html.css .fieldbook-note … .fieldbook-reflection). */
export const BOXES: Record<string, { accent: string; bg: string; line: string; kicker: string }> = {
  'fieldbook-note': { accent: '#b45309', bg: '#fff7e0', line: '#f1d48f', kicker: 'Watch out' },
  'fieldbook-stop': { accent: '#b91c1c', bg: '#fff0ee', line: '#f4b9b1', kicker: 'Stop · important' },
  'fieldbook-ethics': { accent: '#7e22ce', bg: '#f6effd', line: '#dcc6f2', kicker: 'Ethics' },
  'fieldbook-source': { accent: '#0369a1', bg: '#edf6fc', line: '#bcd9ee', kicker: 'Check the source' },
  'fieldbook-mistakes-box': { accent: '#b91c1c', bg: '#fffaf8', line: '#f1cfc7', kicker: 'Common mistakes' },
  'fieldbook-example': { accent: '#0f766e', bg: '#edf7f3', line: '#b9ddd2', kicker: 'Field story' },
  'fieldbook-task': { accent: '#4338ca', bg: '#eff0fe', line: '#c7cbf6', kicker: 'Your task' },
  'fieldbook-reflection': { accent: '#be185d', bg: '#fdf0f6', line: '#f2c3d8', kicker: 'Reflect' },
};

export type BookStyle = {
  layoutId: string;
  theme: StudyBookPresentation['theme'];
  /** The accent for kickers, bullets and checkboxes: the lesson's stage colour in a fieldbook, else the book's accent. */
  accent: string;
};

export const BookStyleContext = createContext<BookStyle | null>(null);
export const useBookStyle = () => useContext(BookStyleContext);
