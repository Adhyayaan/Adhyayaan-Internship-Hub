import { Link } from 'wouter';
import { Glasses, Hand, ListOrdered, LockKeyhole, ShieldAlert, Shirt, Footprints } from 'lucide-react';
import { Intro } from './default';
import { pad, readingTime, type BookDesign, type CoverProps } from './types';

/** A petri dish: one colony appears for each lesson read, placed by a fixed pattern so it never jumps. */
function PetriDish({ read, total }: { read: number; total: number }) {
  const colonies = Array.from({ length: total }, (_, i) => {
    const angle = i * 2.39996; // golden angle spreads points evenly
    const radius = 14 + 46 * Math.sqrt((i + 0.5) / Math.max(total, 1));
    return { x: 80 + radius * Math.cos(angle), y: 80 + radius * Math.sin(angle), r: 3.2 + ((i * 7) % 5) * 0.55 };
  });
  return <svg viewBox="0 0 160 160" className="h-36 w-36 shrink-0 sm:h-40 sm:w-40" role="img" aria-label={`${read} of ${total} lessons read`}>
    <circle cx="80" cy="80" r="76" className="sop-dish-rim" />
    <circle cx="80" cy="80" r="69" className="sop-dish-agar" />
    {colonies.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r={c.r} className={i < read ? 'sop-colony-on' : 'sop-colony-off'} />)}
    <text x="80" y="152" textAnchor="middle" className="sop-dish-label">{read}/{total}</text>
  </svg>;
}

const PPE = [
  { icon: Shirt, label: 'Lab coat' },
  { icon: Hand, label: 'Gloves' },
  { icon: Glasses, label: 'Eye protection' },
  { icon: Footprints, label: 'Closed shoes' },
];

function SopCover({ book, stats, primaryAction, contentsHref, nextUp, isSignedIn, previewMode, pacingNote, guideCurated }: CoverProps) {
  const prerequisites = book.frontMatter?.prerequisites.length ?? 0;
  return <header className="sop-doc overflow-hidden rounded-lg" data-testid="cover-lab-sop">
    <div className="sop-hazard h-2.5" aria-hidden />
    <table className="sop-control w-full text-left text-[13px]">
      <tbody>
        <tr><th>Document</th><td>SOP-{book.courseId}</td><th>Revision</th><td>v{book.version}</td></tr>
        <tr><th>Biosafety</th><td>BSL-1 · supervised</td><th>Scope</th><td>{stats.chapters} protocols · {stats.lessons} steps</td></tr>
        <tr><th>Prerequisites</th><td>{prerequisites ? `${prerequisites} listed below` : 'None'}</td><th>Approval</th><td>Your guide and host lab</td></tr>
      </tbody>
    </table>
    <div className="grid gap-6 px-5 py-7 sm:px-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
      <div className="min-w-0">
        <p className="sop-eyebrow">Standard operating procedure · laboratory study book</p>
        <h1 className="sop-title mt-2" data-testid="text-book-title">{book.title}</h1>
        <p className="sop-field-label mt-5">1. Purpose</p>
        <Intro text={book.introduction} className="mt-1 max-w-2xl text-[15px] leading-relaxed" buttonClassName="sop-link" />
        <p className="sop-field-label mt-5">2. Required PPE</p>
        <ul className="mt-2 flex flex-wrap gap-2">{PPE.map(({ icon: Icon, label }) => <li key={label} className="sop-ppe inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold"><Icon className="h-4 w-4" aria-hidden />{label}</li>)}</ul>
        <p className="sop-warning mt-4 flex items-start gap-2 rounded-md px-3 py-2.5 text-sm leading-relaxed"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Read each protocol before you enter the lab. Practical work happens only under your supervisor, in an approved facility.</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {primaryAction}
          <a href={contentsHref} className="sop-ghost inline-flex min-h-12 items-center gap-2 rounded-md px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ListOrdered className="h-4 w-4" />Protocol index</a>
        </div>
        {pacingNote && <p className="mt-3 text-sm leading-relaxed">{pacingNote}</p>}
        {guideCurated && <p className="mt-3 inline-flex items-center gap-2 text-sm"><LockKeyhole className="h-4 w-4" />Guide-curated edition</p>}
      </div>
      <aside className="sop-record flex flex-col items-center gap-3 rounded-lg p-4 text-center md:w-56" aria-label="Reading progress">
        <p className="sop-field-label">Culture record</p>
        <PetriDish read={previewMode ? 0 : stats.read} total={stats.lessons} />
        {previewMode ? <p className="text-xs leading-relaxed">Read-only preview. Progress is not recorded.</p> : <>
          <dl className="w-full space-y-1 text-left text-[13px]">
            <div className="flex justify-between gap-2"><dt>Steps read</dt><dd className="font-semibold">{stats.read} / {stats.lessons}</dd></div>
            <div className="flex justify-between gap-2"><dt>Protocols done</dt><dd className="font-semibold">{stats.chaptersDone} / {stats.chapters}</dd></div>
            <div className="flex justify-between gap-2"><dt>Videos</dt><dd className="font-semibold">{stats.videos}</dd></div>
            <div className="flex justify-between gap-2"><dt>Time left</dt><dd className="font-semibold">{stats.minutesLeft ? readingTime(stats.minutesLeft) : 'None'}</dd></div>
          </dl>
          {nextUp && isSignedIn && <Link href={nextUp.href} className="sop-next block w-full rounded-md px-3 py-2 text-left text-sm"><span className="block text-[11px] font-bold uppercase tracking-wider">Next step</span><span className="line-clamp-2 font-semibold leading-snug">{nextUp.title}</span></Link>}
          {!isSignedIn && <p className="text-xs">Sign in to keep your record.</p>}
        </>}
      </aside>
    </div>
  </header>;
}

export const labSopDesign: BookDesign = {
  id: 'lab-sop',
  fonts: 'family=IBM+Plex+Sans+Condensed:wght@400;600;700&family=IBM+Plex+Mono:wght@400;600',
  Cover: SopCover,
  contentsTitle: 'Protocol index',
  chapterLabel: (i) => `Protocol ${pad(i + 1)}`,
  lessonLabel: (mi, li) => `Step ${mi + 1}.${li + 1}`,
  blockLabels: { quiz: 'Competency check', glossary: 'Definitions', checklist: 'Sign-off checklist', video: 'Demonstration video', code: 'Calculation' },
  beforeYouBegin: 'Scope, prerequisites and approvals',
};
