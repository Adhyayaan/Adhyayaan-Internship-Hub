import { useState } from 'react';
import { Link } from 'wouter';
import { BookOpen, Clock3, Layers, ListTree, LockKeyhole } from 'lucide-react';
import { defaultBlockLabels } from '@/components/study/blocks';
import { useStudyText } from '@/lib/study-i18n';
import { pad, readingTime, type BookDesign, type CoverProps } from './types';

export function ProgressRing({ value, color, track = 'rgb(255 255 255 / .18)' }: { value: number; color: string; track?: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid h-16 w-16 shrink-0 place-items-center" role="img" aria-label={`${value}% read`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke={track} strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700" />
      </svg>
      <span className="text-sm font-bold" aria-hidden>{value}%</span>
    </span>
  );
}

/** The introduction, shortened to three lines with a "Read more" toggle. */
export function Intro({ text, className = '', buttonClassName = '' }: { text: string; className?: string; buttonClassName?: string }) {
  const t = useStudyText();
  const [open, setOpen] = useState(false);
  return <>
    <p className={`${className} ${open ? '' : 'line-clamp-3'}`}>{text}</p>
    {text.length > 220 && <button type="button" onClick={() => setOpen((o) => !o)} className={`mt-1 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${buttonClassName}`} aria-expanded={open}>{open ? t.showLess : t.readMore}</button>}
  </>;
}

function DefaultCover({ book, stats, primaryAction, contentsHref, nextUp, isSignedIn, previewMode, pacingNote, guideCurated }: CoverProps) {
  const theme = book.presentation.theme;
  return (
    <header className="study-cover relative isolate overflow-hidden rounded-[1.7rem] text-white shadow-sm" data-cover-style={book.presentation.coverStyle} style={{ backgroundColor: theme.ink }}>
      <span aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-30 blur-3xl" style={{ backgroundColor: theme.secondary }} />
      <span aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full opacity-20 blur-3xl" style={{ backgroundColor: theme.accent }} />
      <div className="relative grid gap-6 px-6 py-7 sm:px-9 md:py-9 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0">
          <p className="study-accent text-xs font-bold uppercase tracking-[.19em]" style={{ color: theme.secondary }}>Study book · Course {book.courseId}</p>
          <h1 className="mt-3 max-w-3xl font-display text-[clamp(1.85rem,4.6vw,3.1rem)] font-black leading-[1.07] tracking-tight" data-testid="text-book-title">{book.title}</h1>
          <Intro text={book.introduction} className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/85 sm:text-base" buttonClassName="text-white" />
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {primaryAction}
            <a href={contentsHref} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white ring-1 ring-white/30 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"><ListTree className="h-4 w-4" />Contents</a>
          </div>
          <p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/75">
            <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4" aria-hidden />{stats.chapters} chapters</span>
            <span className="inline-flex items-center gap-1.5"><BookOpen className="h-4 w-4" aria-hidden />{stats.lessons} lessons</span>
            <span className="inline-flex items-center gap-1.5"><Clock3 className="h-4 w-4" aria-hidden />{readingTime(stats.minutes)} of reading</span>
          </p>
          {pacingNote && <p className="mt-3 text-sm leading-relaxed text-white/75">{pacingNote}</p>}
          {guideCurated && <p className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-sm"><LockKeyhole className="h-4 w-4" /> Guide-curated edition · shown to learners assigned to this guide</p>}
        </div>
        <div className="flex flex-col justify-center gap-5 rounded-2xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur-sm" aria-label="Reading progress">
          {previewMode ? <>
            <p className="text-xs font-bold uppercase tracking-wider text-white/70">Learner view preview</p>
            <p className="mt-2 text-sm leading-relaxed text-white/85">This read-only view does not record learner progress, bookmarks or adaptive practice.</p>
          </> : <>
            <div className="flex items-center gap-4">
              <ProgressRing value={stats.pct} color={theme.secondary} />
              <div className="min-w-0">
                <p className="font-display text-2xl font-black leading-none">{stats.read}<span className="text-base font-medium text-white/70"> / {stats.lessons}</span></p>
                <p className="mt-1 text-xs text-white/75">lessons marked read</p>
              </div>
            </div>
            <dl className="space-y-2 border-y border-white/15 py-3 text-sm">
              <div className="flex items-center justify-between gap-2"><dt className="text-white/70">Chapters finished</dt><dd className="font-semibold">{stats.chaptersDone} of {stats.chapters}</dd></div>
              <div className="flex items-center justify-between gap-2"><dt className="text-white/70">Reading left</dt><dd className="font-semibold">{stats.minutesLeft ? readingTime(stats.minutesLeft) : 'None'}</dd></div>
              <div className="flex items-center justify-between gap-2"><dt className="text-white/70">Bookmarked</dt><dd className="font-semibold">{stats.bookmarks} {stats.bookmarks === 1 ? 'lesson' : 'lessons'}</dd></div>
            </dl>
            {nextUp && isSignedIn && <Link href={nextUp.href} className="block rounded-xl bg-white/10 px-3 py-2.5 text-sm transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-white/60">Up next</span>
              <span className="mt-0.5 line-clamp-2 font-semibold leading-snug">{nextUp.title}</span>
            </Link>}
            {!nextUp && stats.lessons > 0 && <p className="rounded-xl bg-white/10 px-3 py-2.5 text-sm font-semibold">Every lesson is read. Well done.</p>}
            {!isSignedIn && <p className="text-xs leading-relaxed text-white/75">Sign in to keep your place and mark lessons read.</p>}
          </>}
        </div>
      </div>
    </header>
  );
}

export const defaultDesign: BookDesign = {
  id: 'default',
  Cover: DefaultCover,
  contentsTitle: 'Contents',
  chapterLabel: (i) => `Chapter ${pad(i + 1)}`,
  lessonLabel: (_mi, li) => `Lesson ${li + 1}`,
  blockLabels: defaultBlockLabels,
  beforeYouBegin: 'Before you begin',
};
