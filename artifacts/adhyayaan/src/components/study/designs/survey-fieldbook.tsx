import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowDown, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, ChevronDown, ClipboardList, Clock3, FileText, ListTree, LockKeyhole, MapPin, Target } from 'lucide-react';
import type { CourseStudyBookLesson } from '@workspace/api-client-react';
import { Intro } from './default';
import { type BookDesign, type CoverProps } from './types';
import { useStudyLang, useStudyText } from '@/lib/study-i18n';
import './survey-fieldbook.css';

const letter = (index: number) => String.fromCharCode(65 + (index % 26));
const fieldworkImage = import.meta.env.BASE_URL + 'api/study-images/community-survey-fieldwork.webp';
/** Short names for the lesson steps in each chapter header, for every book that uses this header; a lesson without one shows its full title. */
const lessonLabels: Record<string, string> = {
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

function FieldworkImage() {
  const t = useStudyText();
  return <div className="fieldbook-hero-image">
    <img src={fieldworkImage} width={1280} height={853} fetchPriority="high"
      alt={t.fieldworkAlt} />
  </div>;
}

/** The fieldbook cover layout, shared by books that bring their own overline and artwork. */
export function FieldbookCover({ book, stats, primaryAction, contentsHref, nextUp, isSignedIn, previewMode, pacingNote, guideCurated, overline, art, testId }: CoverProps & { overline: ReactNode; art: ReactNode; testId: string }) {
  const t = useStudyText();
  const level = book.frontMatter?.level === 'from_scratch' ? t.startsFromScratch : book.frontMatter ? t.someBackground : null;
  const [title, ...subtitle] = book.title.split(': ');
  return <header className="fieldbook-cover" data-testid={testId}>
    <div className="fieldbook-hero">
      <div className="fieldbook-hero-copy">
        <p className="fieldbook-overline">{overline}</p>
        <h1 className="fieldbook-display" data-testid="text-book-title">{title}
          {subtitle.length > 0 && <> <span className="fieldbook-subtitle">{subtitle.join(': ')}</span></>}
        </h1>
        <Intro text={book.introduction} className="fieldbook-intro" buttonClassName="fieldbook-intro-toggle" />
        <div className="fieldbook-hero-actions">
          {primaryAction}
          <a href={contentsHref} className="fieldbook-hero-secondary"><ListTree size={16} aria-hidden /> {t.viewContents}</a>
        </div>
      </div>
      {art}
    </div>
    <div className="fieldbook-cover-details">
      <span><BookOpen size={17} aria-hidden /><strong>{stats.chapters}</strong> {t.chapterWord(stats.chapters)}</span>
      <span><FileText size={17} aria-hidden /><strong>{stats.lessons}</strong> {t.lessonWord(stats.lessons)}</span>
      <span><Clock3 size={17} aria-hidden />{t.readingTime(stats.minutes)}</span>
      {level && <span><CheckCircle2 size={17} aria-hidden />{level}</span>}
    </div>
    {!previewMode && (isSignedIn || pacingNote) && <div className="fieldbook-cover-progress">
      {isSignedIn && <span>{t.readOfTotal(stats.read, stats.lessons)}{nextUp && <> · <Link href={nextUp.href}>{t.nextLesson}</Link></>}</span>}
      {pacingNote && <span><ClipboardList size={16} aria-hidden />{pacingNote}</span>}
      {guideCurated && <span><LockKeyhole size={16} aria-hidden />{t.guideCurated}</span>}
    </div>}
  </header>;
}

function SurveyCover(props: CoverProps) {
  const t = useStudyText();
  return <FieldbookCover {...props} testId="cover-survey-fieldbook"
    overline={<><MapPin aria-hidden size={16} /> {t.fieldbookOverline}</>} art={<FieldworkImage />} />;
}

export function SurveyLessonHero({ lesson, lessons, baseHref, sectionLabel, chapterTitle, objectives, actions, listen, practiceLabel, targetWeeks }: {
  lesson: CourseStudyBookLesson;
  /** The lessons of this section, shown as steps along the top. */
  lessons: CourseStudyBookLesson[];
  baseHref: string;
  sectionLabel: string;
  chapterTitle: string;
  /** Chapter goals, shown in the footer on the first lesson. */
  objectives?: string[];
  /** Saving controls: mark as read and bookmark, or a sign-in link. */
  actions: ReactNode;
  /** The read-aloud control. */
  listen?: ReactNode;
  practiceLabel?: string;
  targetWeeks?: string;
}) {
  const t = useStudyText();
  const english = useStudyLang() === 'en';
  const media = lesson.blocks.filter((block) => block.type === 'video');
  const videos = media.filter((block) => block.videoUrl).length;
  const scripts = media.length - videos;
  const art = lesson.headerImage;
  return <header className="fieldbook-head" data-testid="survey-lesson-hero">
    <nav className="fieldbook-head-steps" aria-label={t.lessonsIn(sectionLabel)}>
      {lessons.map((item, index) => <Link key={item.id} href={`${baseHref}/${item.id}`} aria-current={item.id === lesson.id ? 'page' : undefined}>
        <span className="fieldbook-head-step-number" aria-hidden>{index + 1}</span>
        <span>{(english ? lessonLabels[item.id] : t.stepLabels[item.id]) ?? item.title}</span>
      </Link>)}
    </nav>
    <div className="fieldbook-head-main">
      <div>
        <p className="fieldbook-head-kicker">{sectionLabel} · {chapterTitle}</p>
        <h1 id="lesson-heading" data-testid="text-lesson-title">{lesson.title}</h1>
        <ul className="fieldbook-head-meta">
          <li><Clock3 size={15} aria-hidden />{t.minutes(lesson.minutes)}</li>
          {videos > 0 && <li>{t.videoCount(videos)}</li>}
          {scripts > 0 && <li>{t.videoScripts(scripts)}</li>}
          {targetWeeks && <li><CalendarDays size={15} aria-hidden />{t.week(targetWeeks)}</li>}
        </ul>
        <div className="fieldbook-head-actions">
          <a href="#lesson-brief" className="fieldbook-head-start">{t.startReading} <ArrowDown size={16} aria-hidden /></a>
          {listen}
        </div>
      </div>
      {art && <figure className="fieldbook-head-art">
        <img src={`${import.meta.env.BASE_URL}api/study-images/${art.name}`} alt={art.alt} width={1300} height={731} fetchPriority="high" />
      </figure>}
    </div>
    <div className="fieldbook-head-foot">
      {objectives && objectives.length > 0 && <details className="fieldbook-head-goals">
        <summary><Target size={16} aria-hidden /> {t.chapterGoals} <ChevronDown size={16} aria-hidden /></summary>
        <ul>{objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
      </details>}
      {practiceLabel && <a href="#lesson-practice" className="fieldbook-head-practice">{practiceLabel} <ArrowUpRight size={15} aria-hidden /></a>}
      <div className="fieldbook-head-progress">{actions}</div>
    </div>
  </header>;
}

export const surveyFieldbookDesign: BookDesign = {
  id: 'survey-fieldbook',
  fonts: 'family=Kalam:wght@400;700',
  Cover: SurveyCover,
  contentsTitle: 'Survey sections',
  chapterLabel: (index) => `Section ${letter(index)}`,
  lessonLabel: (moduleIndex, lessonIndex) => `Item ${letter(moduleIndex)}.${lessonIndex + 1}`,
  blockLabels: { quiz: 'Self-check questionnaire', glossary: 'Codebook · key terms', checklist: 'Field checklist', video: 'Field video', code: 'Example' },
  beforeYouBegin: 'Before fieldwork',
};
