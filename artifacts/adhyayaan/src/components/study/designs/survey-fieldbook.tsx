import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowDown, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, ChevronDown, ClipboardList, Clock3, FileText, ListTree, LockKeyhole, MapPin, Target } from 'lucide-react';
import type { CourseStudyBookLesson } from '@workspace/api-client-react';
import { Intro } from './default';
import { type BookDesign, type CoverProps } from './types';
import { lessonLabels, surveyFieldbookWords } from './words';
import { useStudyLang, useStudyText } from '@/lib/study-i18n';
import './survey-fieldbook.css';

const fieldworkImage = import.meta.env.BASE_URL + 'api/study-images/community-survey-fieldwork.webp';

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
  lessons: Pick<CourseStudyBookLesson, 'id' | 'title'>[];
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
  const videos = lesson.blocks.filter((block) => block.type === 'video' && block.videoUrl).length;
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
  ...surveyFieldbookWords,
  fonts: 'family=Kalam:wght@400;700',
  Cover: SurveyCover,
};
