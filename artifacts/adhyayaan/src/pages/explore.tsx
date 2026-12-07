import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, Search, SearchX, X } from 'lucide-react';
import type { Course } from '@workspace/api-client-react';
import { getListEnrollmentsQueryKey, useListCourses, useListEnrollments } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorPanel } from '@/components/app/bits';
import { useAuth, useTitle } from '@/lib/app';
import { themeFor } from '@/components/explore/disciplines';
import { InternshipCard, InternshipCardSkeleton } from '@/components/explore/internship-card';
import { EnrolledPathwayCard } from '@/components/explore/enrolled';
import { ExploreHero } from '@/components/explore/hero';

const DURATIONS = [
  { k: 'all', l: 'Any length' },
  { k: 'short', l: 'Up to 60 h' },
  { k: 'long', l: 'Over 60 h' },
] as const;
type Duration = (typeof DURATIONS)[number]['k'];

/** Learning modes are free text ("Online / Hybrid", "Field / Hybrid"); filter on the words they contain. */
const MODES = [
  { k: 'all', l: 'Any mode' },
  { k: 'online', l: 'Online' },
  { k: 'hybrid', l: 'Hybrid' },
  { k: 'lab', l: 'Lab' },
  { k: 'field', l: 'Field' },
] as const;
type Mode = (typeof MODES)[number]['k'];

const SORTS = [
  { k: 'catalogue', l: 'Catalogue order' },
  { k: 'short', l: 'Shortest first' },
  { k: 'long', l: 'Longest first' },
  { k: 'fee', l: 'Lowest fee first' },
  { k: 'title', l: 'Title A–Z' },
] as const;
type Sort = (typeof SORTS)[number]['k'];

const ENTER_COUNT = 8;

function sortCourses(list: Course[], sort: Sort) {
  if (sort === 'catalogue') return list;
  const out = [...list];
  if (sort === 'short') out.sort((a, b) => a.hours - b.hours);
  else if (sort === 'long') out.sort((a, b) => b.hours - a.hours);
  else if (sort === 'fee') out.sort((a, b) => a.price - b.price);
  else out.sort((a, b) => a.title.localeCompare(b.title));
  return out;
}

export default function Explore() {
  useTitle('Explore internships');
  const { user } = useAuth();
  const q = useListCourses();
  const enrollments = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const [term, setTerm] = useState('');
  const [cat, setCat] = useState('All');
  const [dur, setDur] = useState<Duration>('all');
  const [mode, setMode] = useState<Mode>('all');
  const [sort, setSort] = useState<Sort>('catalogue');
  const searchRef = useRef<HTMLInputElement>(null);

  const courses = q.data ?? [];
  const mine = enrollments.data ?? [];
  const cats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of q.data ?? []) counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [q.data]);
  const enrolledIds = useMemo(() => new Set(mine.map((e) => e.course.id)), [mine]);
  const list = useMemo(() => {
    const t = term.trim().toLowerCase();
    return (q.data ?? []).filter(
      (c) =>
        (cat === 'All' || c.category === cat) &&
        (dur === 'all' || (dur === 'short' ? c.hours <= 60 : c.hours > 60)) &&
        (mode === 'all' || c.mode.toLowerCase().includes(mode)) &&
        (!t || [c.title, c.description, c.category, ...c.disciplines].join(' ').toLowerCase().includes(t)),
    );
  }, [q.data, term, cat, dur, mode]);
  const available = useMemo(() => sortCourses(list.filter((c) => !enrolledIds.has(c.id)), sort), [list, enrolledIds, sort]);
  const enrolledMatching = list.length - available.length;
  const loading = q.isLoading || (!!user && enrollments.isLoading);
  const filtered = !!term.trim() || cat !== 'All' || dur !== 'all' || mode !== 'all';
  const reset = () => { setTerm(''); setCat('All'); setDur('all'); setMode('all'); };

  // Stagger only the first visible cards, once, when results first appear.
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    if (loading || introDone) return;
    const t = setTimeout(() => setIntroDone(true), 900);
    return () => clearTimeout(t);
  }, [loading, introDone]);

  const chips = [
    term.trim() && { k: 'term', l: `“${term.trim()}”`, clear: () => setTerm('') },
    cat !== 'All' && { k: 'cat', l: themeFor(cat).short, clear: () => setCat('All') },
    dur !== 'all' && { k: 'dur', l: DURATIONS.find((d) => d.k === dur)!.l, clear: () => setDur('all') },
    mode !== 'all' && { k: 'mode', l: MODES.find((m) => m.k === mode)!.l, clear: () => setMode('all') },
  ].filter(Boolean) as { k: string; l: string; clear: () => void }[];

  return (
    <div className="space-y-6">
      <ExploreHero internships={courses.length} disciplines={cats.length} enrolled={user && enrollments.data ? mine.length : undefined}
        loading={q.isLoading} unavailable={!!q.error} />

      {user && mine.length > 0 && (
        <section aria-labelledby="enrolled-heading" data-testid="section-enrolled-internships">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="enrolled-heading" className="text-lg font-bold text-primary">Pick up where you left off</h2>
            <span className="text-xs text-muted-foreground">{mine.length} enrolled {mine.length === 1 ? 'pathway' : 'pathways'}</span>
          </div>
          <div className={`grid gap-3 ${mine.length > 1 ? 'xl:grid-cols-2' : ''}`}>{mine.map((e) => <EnrolledPathwayCard key={e.id} e={e} />)}</div>
        </section>
      )}

      <section aria-labelledby="available-heading" data-testid="section-available-internships">
        <h2 id="available-heading" className="sr-only">{user ? 'Other internships' : 'Internship blueprints'}</h2>
        <div className="z-20 -mx-4 space-y-3 bg-background/92 px-4 py-3 backdrop-blur md:sticky md:top-[65px] md:mx-0 md:px-0" data-testid="toolbar-explore">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-64">
              <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input ref={searchRef} type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search internships, skills or disciplines" aria-label="Search internships"
                className="h-11 w-full rounded-[10px] border border-border bg-white pl-10 pr-10 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
                data-testid="input-search" />
              {term && (
                <button type="button" onClick={() => { setTerm(''); searchRef.current?.focus(); }} aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-clear-search">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <FilterSelect value={dur} onChange={(v) => setDur(v as Duration)} options={DURATIONS} label="Duration" testId="select-duration" />
              <FilterSelect value={mode} onChange={(v) => setMode(v as Mode)} options={MODES} label="Learning mode" testId="select-mode" />
            </div>
          </div>
          {courses.length > 0 && <DisciplineNav cats={cats} total={courses.length} value={cat} onChange={setCat} />}
        </div>

        {loading ? (
          <div className="mm-grid mt-4" aria-busy="true" aria-label="Loading internships">{Array.from({ length: 6 }, (_, i) => <InternshipCardSkeleton key={i} />)}</div>
        ) : q.error ? (
          <div className="mt-4"><ErrorPanel error={q.error} onRetry={() => q.refetch()} /></div>
        ) : user && enrollments.error ? (
          <div className="mt-4"><ErrorPanel error={enrollments.error} onRetry={() => enrollments.refetch()} /></div>
        ) : (
          <>
            <div className="mb-4 mt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="text-sm text-muted-foreground" role="status" aria-live="polite" data-testid="text-result-count">
                  <strong className="font-bold tabular-nums text-primary">{available.length}</strong> {available.length === 1 ? 'internship' : 'internships'}
                  {enrolledMatching > 0 && <span> · {enrolledMatching} enrolled shown above</span>}
                </p>
                {chips.map((c) => (
                  <button key={c.k} type="button" onClick={c.clear} className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border bg-white px-2.5 text-xs font-medium text-primary hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Remove filter ${c.l}`} data-testid={`chip-${c.k}`}>
                    {c.l}<X aria-hidden className="h-3 w-3" />
                  </button>
                ))}
                {chips.length > 1 && <button type="button" onClick={reset} className="text-xs font-semibold text-accent hover:underline" data-testid="button-reset-filters-inline">Reset all</button>}
              </div>
              <FilterSelect value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS} label="Sort internships" testId="select-sort" prefix="Sort:" />
            </div>

            {available.length > 0 ? (
              <div className="mm-grid" data-testid="grid-internships">
                {available.map((c, i) => <InternshipCard key={c.id} course={c} enterIndex={!introDone && i < ENTER_COUNT ? i : undefined} />)}
              </div>
            ) : (
              <EmptyState
                title={courses.length === 0 ? 'Blueprints are still being imported' : enrolledMatching > 0 && !filtered ? 'You are enrolled in every internship' : enrolledMatching > 0 ? 'Only your enrolled internships match' : 'No internships found'}
                body={courses.length === 0 ? 'The internship workbooks have not loaded yet. Check back shortly.' : enrolledMatching > 0 ? 'They are listed above. Clear a filter to see other options.' : 'Try a broader word, another discipline or a different duration.'}
                onReset={filtered ? reset : undefined} />
            )}
          </>
        )}
      </section>
    </div>
  );
}

function FilterSelect({ value, onChange, options, label, testId, prefix }: { value: string; onChange: (v: string) => void; options: readonly { k: string; l: string }[]; label: string; testId: string; prefix?: string }) {
  const active = value !== options[0].k;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} data-testid={testId}
        className={`h-11 w-auto min-w-[8.5rem] gap-2 rounded-[10px] text-sm ${active && !prefix ? 'border-primary bg-primary/[.06] font-semibold text-primary' : 'bg-white'}`}>
        {prefix && <span className="text-muted-foreground">{prefix}</span>}<SelectValue />
      </SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.k} value={o.k}>{o.l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** Discipline chips: wrap on desktop, scroll horizontally on small screens (with an edge fade). Selection is shown by colour and a check-like weight change, plus aria-pressed. */
function DisciplineNav({ cats, total, value, onChange }: { cats: [string, number][]; total: number; value: string; onChange: (c: string) => void }) {
  const items: { k: string; label: string; count: number; Icon: typeof LayoutGrid }[] = [
    { k: 'All', label: 'All', count: total, Icon: LayoutGrid },
    ...cats.map(([c, n]) => ({ k: c, label: c, count: n, Icon: themeFor(c).NavIcon })),
  ];
  return (
    <nav aria-label="Disciplines" className="relative -mx-4 md:mx-0">
      <ul className="mm-chips flex gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap md:overflow-visible md:px-0 md:pb-0" data-testid="nav-disciplines">
        {items.map(({ k, label, count, Icon }) => {
          const on = value === k;
          return (
            <li key={k} className="shrink-0">
              <button type="button" onClick={() => onChange(k)} aria-pressed={on} data-testid={`button-cat-${k}`}
                className={`mm-press inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${on ? 'border-[#20245E] bg-[#20245E] font-semibold text-white' : 'border-border bg-white text-foreground hover:border-primary/35 hover:bg-secondary/60'}`}>
                <Icon aria-hidden className={`h-3.5 w-3.5 ${on ? 'text-white' : 'text-muted-foreground'}`} strokeWidth={1.9} />
                {label}
                <span className={`tabular-nums text-[11px] ${on ? 'text-white/70' : 'text-muted-foreground'}`}>{count}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent md:hidden" />
    </nav>
  );
}

function EmptyState({ title, body, onReset }: { title: string; body: string; onReset?: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-[15px] border border-dashed border-border bg-white/60 px-6 py-14 text-center" data-testid="empty-internships">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary"><SearchX aria-hidden className="h-6 w-6" /></span>
      <h3 className="mt-4 text-lg font-bold text-primary">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {onReset && <Button variant="outline" className="mt-5 min-h-11" onClick={onReset} data-testid="button-reset-filters">Clear filters</Button>}
    </div>
  );
}
