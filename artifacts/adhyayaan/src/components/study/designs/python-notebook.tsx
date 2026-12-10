import { Link } from 'wouter';
import { FolderTree, LockKeyhole } from 'lucide-react';
import { Intro } from './default';
import { pad, readingTime, type BookDesign, type CoverProps } from './types';

const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').split('_').slice(0, 4).join('_');

function Cell({ n, out, children }: { n: number; out?: boolean; children: React.ReactNode }) {
  return <div className="nb-cell grid grid-cols-[3.6rem_minmax(0,1fr)] gap-3 sm:grid-cols-[4.4rem_minmax(0,1fr)]">
    <span className={`nb-prompt pt-0.5 text-right font-mono text-xs ${out ? 'nb-prompt-out' : ''}`} aria-hidden>{out ? 'Out' : 'In'}&nbsp;[{n}]:</span>
    <div className="min-w-0">{children}</div>
  </div>;
}

function NotebookCover({ book, stats, primaryAction, contentsHref, nextUp, isSignedIn, previewMode, pacingNote, guideCurated }: CoverProps) {
  const bar = 24;
  const filled = Math.round((stats.pct / 100) * bar);
  const level = book.frontMatter?.level === 'from_scratch' ? 'beginner · no coding needed' : book.frontMatter ? 'some background' : 'self-paced';
  return <header className="nb-window overflow-hidden rounded-xl" data-testid="cover-python-notebook">
    <div className="nb-chrome flex items-center gap-3 px-4 py-2.5">
      <span className="flex gap-1.5" aria-hidden><span className="h-3 w-3 rounded-full bg-[#ff5f57]" /><span className="h-3 w-3 rounded-full bg-[#febc2e]" /><span className="h-3 w-3 rounded-full bg-[#28c840]" /></span>
      <span className="nb-tab truncate rounded-t-md px-3 py-1 font-mono text-xs">course_{book.courseId}_study_book.ipynb</span>
      <span className="ml-auto hidden font-mono text-[11px] opacity-60 sm:inline">Python 3 · v{book.version}</span>
    </div>
    <div className="space-y-5 px-3 py-6 sm:px-6 sm:py-8">
      <Cell n={1}>
        <p className="font-mono text-sm"><span className="nb-comment"># Study book · {level}</span></p>
        <h1 className="nb-title mt-1" data-testid="text-book-title">{book.title}</h1>
      </Cell>
      <Cell n={1} out>
        <Intro text={book.introduction} className="nb-out-text max-w-3xl text-[15px] leading-relaxed sm:text-base" buttonClassName="nb-link" />
      </Cell>
      <Cell n={2}>
        <p className="font-mono text-sm"><span className="nb-kw">book</span>.summary()</p>
      </Cell>
      <Cell n={2} out>
        <table className="nb-df w-full max-w-xl font-mono text-[13px]">
          <thead><tr><th />{['chapters', 'lessons', 'videos', 'reading'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody><tr><th>0</th><td>{stats.chapters}</td><td>{stats.lessons}</td><td>{stats.videos}</td><td>{readingTime(stats.minutes)}</td></tr></tbody>
        </table>
      </Cell>
      {!previewMode && <>
        <Cell n={3}><p className="font-mono text-sm">progress = <span className="nb-kw">read</span> / <span className="nb-kw">lessons</span></p></Cell>
        <Cell n={3} out>
          <p className="font-mono text-sm" role="img" aria-label={`${stats.pct}% read: ${stats.read} of ${stats.lessons} lessons`}>
            <span className="nb-bar-on">{'█'.repeat(filled)}</span><span className="nb-bar-off">{'░'.repeat(bar - filled)}</span> {stats.pct}% <span className="opacity-70">({stats.read}/{stats.lessons} lessons, {stats.chaptersDone}/{stats.chapters} chapters)</span>
          </p>
          {nextUp && isSignedIn && <p className="mt-1.5 font-mono text-sm"><span className="nb-comment"># next:</span> <Link href={nextUp.href} className="nb-link">{nextUp.title}</Link></p>}
          {!isSignedIn && <p className="mt-1.5 font-mono text-sm nb-comment"># sign in to save your progress</p>}
        </Cell>
      </>}
      {previewMode && <Cell n={3} out><p className="font-mono text-sm nb-comment"># read-only learner preview: progress is not recorded</p></Cell>}
      <div className="flex flex-wrap items-center gap-3 pl-[4.2rem] sm:pl-[5.2rem]">
        {primaryAction}
        <a href={contentsHref} className="nb-ghost inline-flex min-h-12 items-center gap-2 rounded-lg px-4 font-mono text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><FolderTree className="h-4 w-4" />ls ./chapters</a>
      </div>
      {pacingNote && <p className="pl-[4.2rem] text-sm leading-relaxed opacity-80 sm:pl-[5.2rem]">{pacingNote}</p>}
      {guideCurated && <p className="inline-flex items-center gap-2 pl-[4.2rem] text-sm sm:pl-[5.2rem]"><LockKeyhole className="h-4 w-4" />Guide-curated edition</p>}
    </div>
  </header>;
}

export const pythonNotebookDesign: BookDesign = {
  id: 'python-notebook',
  fonts: 'family=IBM+Plex+Sans:wght@400;600;700&family=JetBrains+Mono:wght@400;600',
  Cover: NotebookCover,
  contentsTitle: 'Project files',
  chapterLabel: (i) => `chapter_${pad(i + 1)}/`,
  lessonLabel: (_mi, li) => `In [${li + 1}]`,
  lessonName: (title, mi, li) => `${pad(mi + 1)}_${li + 1}_${slug(title)}.ipynb`,
  blockLabels: { quiz: 'Quick check', glossary: 'Glossary', checklist: 'To-do', video: 'Screencast', code: 'Code cell' },
  beforeYouBegin: 'README · before you start',
};
