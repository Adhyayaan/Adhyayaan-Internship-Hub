/** The words each book design uses for parts of the book, without its cover or styles. Shared with the mobile app. */

export type BlockLabels = { quiz: string; glossary: string; checklist: string; video: string; code: string };
export const defaultBlockLabels: BlockLabels = { quiz: 'Check your understanding', glossary: 'Key terms', checklist: 'Checklist', video: 'Lesson video', code: 'Example' };

export type DesignWords = {
  id: string;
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
const letter = (index: number) => String.fromCharCode(65 + (index % 26));
const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').split('_').slice(0, 4).join('_');

export const defaultWords: DesignWords = {
  id: 'default',
  contentsTitle: 'Contents',
  chapterLabel: (i) => `Chapter ${pad(i + 1)}`,
  lessonLabel: (_mi, li) => `Lesson ${li + 1}`,
  blockLabels: defaultBlockLabels,
  beforeYouBegin: 'Before you begin',
};

export const businessLedgerWords: DesignWords = {
  id: 'business-ledger',
  contentsTitle: 'Ledger index',
  chapterLabel: (index) => `Folio ${index + 1}`,
  lessonLabel: (moduleIndex, lessonIndex) => `Entry ${moduleIndex + 1}.${lessonIndex + 1}`,
  blockLabels: { quiz: 'Self-check', glossary: 'Chart of terms', checklist: 'Month-end checklist', video: 'Office video', code: 'Workbook layout' },
  beforeYouBegin: 'Before you open the books',
};

export const labSopWords: DesignWords = {
  id: 'lab-sop',
  contentsTitle: 'Protocol index',
  chapterLabel: (i) => `Protocol ${pad(i + 1)}`,
  lessonLabel: (mi, li) => `Step ${mi + 1}.${li + 1}`,
  blockLabels: { quiz: 'Competency check', glossary: 'Definitions', checklist: 'Sign-off checklist', video: 'Demonstration video', code: 'Calculation' },
  beforeYouBegin: 'Scope, prerequisites and approvals',
};

export const pythonNotebookWords: DesignWords = {
  id: 'python-notebook',
  contentsTitle: 'Project files',
  chapterLabel: (i) => `chapter_${pad(i + 1)}/`,
  lessonLabel: (_mi, li) => `In [${li + 1}]`,
  lessonName: (title, mi, li) => `${pad(mi + 1)}_${li + 1}_${slug(title)}.ipynb`,
  blockLabels: { quiz: 'Quick check', glossary: 'Glossary', checklist: 'To-do', video: 'Screencast', code: 'Code cell' },
  beforeYouBegin: 'README · before you start',
};

export const surveyFieldbookWords: DesignWords = {
  id: 'survey-fieldbook',
  contentsTitle: 'Survey sections',
  chapterLabel: (index) => `Section ${letter(index)}`,
  lessonLabel: (moduleIndex, lessonIndex) => `Item ${letter(moduleIndex)}.${lessonIndex + 1}`,
  blockLabels: { quiz: 'Self-check questionnaire', glossary: 'Codebook · key terms', checklist: 'Field checklist', video: 'Field video', code: 'Example' },
  beforeYouBegin: 'Before fieldwork',
};

const all = [businessLedgerWords, labSopWords, pythonNotebookWords, surveyFieldbookWords];
/** A book's words by its edition's presentation.layoutId. Unknown ids use the default. */
export const wordsFor = (layoutId: string): DesignWords => all.find((w) => w.id === layoutId) ?? defaultWords;

/** Short names for the lesson steps in each chapter header, for every book that uses this header; a lesson without one shows its full title. */
export const lessonLabels: Record<string, string> = {
  '01-1-l1': 'Plan the survey', '01-1-l2': 'Check the ethics', '01-1-l3': 'Ask for consent',
  '01-2-l1': 'Find your question', '01-2-l2': 'Plan the analysis',
  '01-3-l1': 'Write clear questions', '01-3-l2': 'Answers and order', '01-3-l3': 'Translate and check',
  '01-4-l1': 'Define the population', '01-4-l2': 'Choose the sample',
  '01-5-l1': 'Practise interviewing', '01-5-l2': 'Get field-ready', '01-5-l3': 'Run the pilot',
  '01-6-l1': 'Plan field days', '01-6-l2': 'First field day', '01-6-l3': 'Check each day', '01-6-l4': 'Handle hard moments', '01-6-l5': 'Close fieldwork',
  '01-7-l1': 'Enter the data', '01-7-l2': 'Clean the data', '01-7-l3': 'Anonymise',
  '01-8-l1': 'Count and compare', '01-8-l2': 'Averages and spread', '01-8-l3': 'Make charts',
  '01-9-l1': 'Plan the report', '01-9-l2': 'Write the draft', '01-9-l3': 'Edit and present',
  '01-10-l1': 'Prepare for viva', '01-10-l2': 'Mock viva',
  '01-11-l1': 'Build the form', '01-11-l2': 'Kobo offline', '01-11-l3': 'Export and merge',
  '01-12-l1': 'Cross-tabs', '01-12-l2': 'Correlation', '01-12-l3': 'Margins of error',
  '01-13-l1': 'Open answers', '01-13-l2': 'Code answers', '01-13-l3': 'Themes and quotes',
  '01-14-l1': 'Find the story', '01-14-l2': 'Build a dashboard', '01-14-l3': 'Design for readers',
  '01-15-l1': 'Design a comparison', '01-15-l2': 'Keep rounds alike', '01-15-l3': 'Merge two rounds', '01-15-l4': 'Explain differences',
  '01-16-l1': 'Recommend', '01-16-l2': 'Write the memo',
  '07-1-l1': 'Meet the business', '07-1-l2': 'Know your limits',
  '07-2-l1': 'Classify', '07-2-l2': 'Write the journal', '07-2-l3': 'Post and balance',
  '07-3-l1': 'Match the bank', '07-3-l2': 'Check invoices',
  '07-4-l1': 'Understand GST', '07-4-l2': 'Know the returns', '07-4-l3': 'Read the manuals',
  '07-5-l1': 'Plan the month', '07-5-l2': 'Record to the 20th', '07-5-l3': 'Close the month',
  '07-6-l1': 'Find the differences', '07-6-l2': 'Reconcile',
  '07-7-l1': 'Output tax', '07-7-l2': 'Match the credit', '07-7-l3': 'Work out the tax',
  '07-8-l1': 'Know the errors', '07-8-l2': 'Correct the books',
  '07-9-l1': 'Work out the result', '07-9-l2': 'Write the summary',
  '07-10-l1': 'Index the file', '07-10-l2': 'Finalise',
  '07-11-l1': 'Know the criteria', '07-11-l2': 'Defend your work',
};
