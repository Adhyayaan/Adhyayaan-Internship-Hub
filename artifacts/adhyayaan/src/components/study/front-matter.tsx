import { useMemo, useState } from 'react';
import { BadgeCheck, BookA, ChevronDown, Flag, GraduationCap, Package, Search, Target } from 'lucide-react';
import type { StudyBookFrontMatter } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { useStudyText } from '@/lib/study-i18n';

/** "Before you begin": who the book is for, what to know first, what you will be able to do, and the final project. */
export function FrontMatter({ frontMatter, title }: { frontMatter: StudyBookFrontMatter; title: string }) {
  const t = useStudyText();
  const fromScratch = frontMatter.level === 'from_scratch';
  return <section className="study-front mt-6 space-y-4" aria-labelledby="front-title" data-testid="section-front-matter">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h2 id="front-title" className="study-section-title font-display text-2xl font-bold">{title}</h2>
      <span className={`study-level inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${fromScratch ? 'study-level-scratch' : 'study-level-some'}`} data-testid="badge-level">
        <GraduationCap className="h-4 w-4" aria-hidden />{fromScratch ? t.startsFromScratch : t.someBackground}
      </span>
    </div>
    <p className="max-w-3xl leading-relaxed text-foreground/85">{frontMatter.audience}</p>

    <div className="grid gap-4 lg:grid-cols-2">
      <div className="study-front-card study-surface rounded-xl border p-5">
        <h3 className="flex items-center gap-2 font-bold text-primary"><BadgeCheck className="h-4 w-4 study-front-icon" aria-hidden />{frontMatter.prerequisites.length ? t.whatToKnowFirst : t.noPrerequisites}</h3>
        {frontMatter.prerequisites.length === 0 && <p className="mt-2 text-sm leading-relaxed">{t.noPrerequisitesHint}</p>}
        <ul className="mt-3 space-y-3">
          {frontMatter.prerequisites.map((item) => <li key={item.title} className="study-prereq rounded-lg border bg-background p-3" data-testid="item-prerequisite">
            <p className="font-semibold text-primary">{item.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-foreground/85">{item.why}</p>
            <p className="mt-2 text-sm leading-relaxed"><span className="font-semibold">{t.notThereYet}</span>{item.howToPrepare}</p>
          </li>)}
        </ul>
      </div>
      <div className="study-front-card study-surface rounded-xl border p-5">
        <h3 className="flex items-center gap-2 font-bold text-primary"><Target className="h-4 w-4 study-front-icon" aria-hidden />{t.byTheEnd}</h3>
        <ul className="mt-3 space-y-2">{frontMatter.outcomes.map((outcome) => <li key={outcome} className="flex gap-2 text-sm leading-relaxed"><span className="study-bullet mt-2 h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />{outcome.replace(/^you will be able to\s*/i, '')}</li>)}</ul>
      </div>
    </div>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="study-front-card study-surface rounded-xl border p-5">
        <h3 className="flex items-center gap-2 font-bold text-primary"><Flag className="h-4 w-4 study-front-icon" aria-hidden />{t.finalProject(frontMatter.capstone.title)}</h3>
        <p className="mt-2 text-sm leading-relaxed">{frontMatter.capstone.description}</p>
        <ol className="study-milestones mt-4 space-y-2.5">{frontMatter.capstone.milestones.map((milestone, i) => <li key={milestone} className="flex gap-3 text-sm leading-relaxed"><span className="study-milestone-n grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold">{i + 1}</span><span className="pt-0.5">{milestone}</span></li>)}</ol>
      </div>
      {frontMatter.youWillNeed.length > 0 && <div className="study-front-card study-surface rounded-xl border p-5">
        <h3 className="flex items-center gap-2 font-bold text-primary"><Package className="h-4 w-4 study-front-icon" aria-hidden />{t.youWillNeed}</h3>
        <ul className="mt-3 space-y-2">{frontMatter.youWillNeed.map((item) => <li key={item} className="flex gap-2 text-sm leading-relaxed"><span className="study-bullet mt-2 h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />{item}</li>)}</ul>
      </div>}
    </div>

    {frontMatter.glossary.length > 0 && <Glossary terms={frontMatter.glossary} />}
  </section>;
}

function Glossary({ terms }: { terms: StudyBookFrontMatter['glossary'] }) {
  const text = useStudyText();
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => [...terms].sort((a, b) => a.term.localeCompare(b.term)), [terms]);
  const shown = sorted.filter((t) => !query.trim() || `${t.term} ${t.definition}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <details className="study-front-card study-surface group rounded-xl border p-5" data-testid="section-book-glossary">
    <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 font-bold text-primary [&::-webkit-details-marker]:hidden">
      <BookA className="h-4 w-4 study-front-icon" aria-hidden />{text.glossaryTerms(terms.length)}
      <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
    </summary>
    <label className="relative mt-4 block max-w-sm"><span className="sr-only">{text.searchGlossary}</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={text.searchTerms} className="min-h-11 pl-9" /></label>
    <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {shown.map((t) => <div key={t.term} className="study-glossary-item min-w-0 border-l-2 pl-3"><dt className="font-semibold text-primary">{t.term}</dt><dd className="mt-0.5 text-sm leading-relaxed text-foreground/85">{t.definition}</dd></div>)}
    </dl>
    {shown.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{text.noTermMatches(query)}</p>}
  </details>;
}
