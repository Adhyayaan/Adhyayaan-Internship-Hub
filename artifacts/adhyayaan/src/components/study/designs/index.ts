import { useEffect } from 'react';
import { businessLedgerDesign } from './business-ledger';
import { defaultDesign } from './default';
import { labSopDesign } from './lab-sop';
import { pythonNotebookDesign } from './python-notebook';
import { surveyFieldbookDesign } from './survey-fieldbook';
import type { BookDesign } from './types';
import './designs.css';

/** One design per course book, chosen by the edition's presentation.layoutId. Unknown ids use the default. */
const designs: Record<string, BookDesign> = {
  [surveyFieldbookDesign.id]: surveyFieldbookDesign,
  [pythonNotebookDesign.id]: pythonNotebookDesign,
  [labSopDesign.id]: labSopDesign,
  [businessLedgerDesign.id]: businessLedgerDesign,
};

export const designFor = (layoutId: string): BookDesign => designs[layoutId] ?? defaultDesign;

/** Loads a design's web fonts once, only while a book that uses them is open. */
export function useDesignFonts(design: BookDesign) {
  useEffect(() => {
    if (!design.fonts) return;
    const id = `book-fonts-${design.id}`;
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${design.fonts}&display=swap`;
    document.head.appendChild(link);
  }, [design]);
}

export type { BookDesign, CoverProps, CoverStats } from './types';
export { pad, readingTime } from './types';
