import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { Avatar } from '@/components/guide/insights';
import { SkeletonBlock } from '@/components/assessment/parts';

export type SortDir = 'asc' | 'desc';
export type SortState<K extends string> = { key: K; dir: SortDir };
type SortKind = 'text' | 'date' | 'number' | 'rank';
const KIND: Record<SortKind, { first: SortDir; asc: string; desc: string }> = {
  text: { first: 'asc', asc: 'A–Z', desc: 'Z–A' },
  date: { first: 'desc', asc: 'oldest first', desc: 'newest first' },
  number: { first: 'desc', asc: 'fewest first', desc: 'most first' },
  rank: { first: 'desc', asc: 'lowest first', desc: 'highest first' },
};
const kindOf = <T, K extends string>(c: PeopleColumn<T, K>) => KIND[c.kind ?? 'text'];

export type PeopleColumn<T, K extends string> = {
  id: string;
  header: ReactNode;
  /** Server sort key. Columns without one are not sortable. */
  sort?: K;
  /** What the column holds. It sets the first direction (text A→Z, the rest high to low) and the sort labels. */
  kind?: SortKind;
  cell: (row: T) => ReactNode;
  /** Classes for the header and body cells, for example a width or `text-right`. */
  className?: string;
  /** Hide the column below this breakpoint so the table never scrolls sideways. */
  from?: 'lg' | 'xl';
};

const FROM = { lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' } as const;
const INTERACTIVE = 'a,button,select,input,textarea,label,[role="menuitem"]';

/**
 * The people directory used by the admin and superadmin workspaces: sortable
 * column headers, avatar rows, optional whole-row links, cards on small
 * screens, skeleton rows while loading and a range-and-pages footer.
 */
export function PeopleTable<T, K extends string>({
  label, rows, rowKey, columns, sort, onSort, href, card, loading, busy, empty, page, pageSize, total, onPage, noun, testid,
}: {
  /** Accessible table caption. */
  label: string;
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  columns: PeopleColumn<T, K>[];
  sort: SortState<K>;
  onSort: (next: SortState<K>) => void;
  /** When set, the whole row opens this link (the name stays the keyboard target). */
  href?: (row: T) => string;
  /** The card shown for each row below the `md` breakpoint. */
  card: (row: T) => ReactNode;
  loading?: boolean;
  busy?: boolean;
  /** Shown inside the frame when there are no rows. */
  empty: ReactNode;
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  /** Singular and plural nouns for the range text, for example ['learner', 'learners']. */
  noun: [string, string];
  testid: string;
}) {
  const [, navigate] = useLocation();
  const sortable = columns.filter((c) => c.sort);
  const choose = (c: PeopleColumn<T, K>) => {
    if (!c.sort) return;
    onSort(sort.key === c.sort ? { key: c.sort, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: c.sort, dir: kindOf(c).first });
  };
  const openRow = (row: T, event: MouseEvent<HTMLTableRowElement>) => {
    if (!href || (event.target as HTMLElement).closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return; // let people copy an email without leaving
    if (event.metaKey || event.ctrlKey) window.open(href(row), '_blank', 'noopener');
    else navigate(href(row));
  };
  const showRows = !loading && rows && rows.length > 0;

  return (
    <div className="space-y-3" data-testid={testid}>
      {sortable.length > 0 && <MobileSort columns={sortable} sort={sort} onSort={onSort} testid={testid} />}
      <div className={`overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-opacity ${busy && !loading ? 'opacity-70' : ''}`} aria-busy={loading || busy || undefined}>
        <table className="hidden w-full table-fixed text-sm md:table">
          <caption className="sr-only">{label}</caption>
          <thead className="border-b border-border bg-secondary/40 text-left">
            <tr>
              {columns.map((c) => {
                const active = c.sort && sort.key === c.sort;
                return (
                  <th key={c.id} scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={`px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground first:pl-5 last:pr-5 ${c.from ? FROM[c.from] : ''} ${c.className ?? ''}`}>
                    {c.sort ? (
                      <button type="button" onClick={() => choose(c)} className={`group -mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 uppercase tracking-wider transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? 'text-primary' : ''}`} data-testid={`${testid}-sort-${c.sort}`}>
                        {c.header}
                        {active ? (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-60" />}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? Array.from({ length: 6 }, (_, i) => (
              <tr key={i}>
                {columns.map((c, j) => (
                  <td key={c.id} className={`px-4 py-2.5 first:pl-5 last:pr-5 ${c.from ? FROM[c.from] : ''}`}>
                    {j === 0 ? <div className="flex items-center gap-3"><SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" /><div className="flex-1 space-y-1.5"><SkeletonBlock className="h-3.5 w-3/4" /><SkeletonBlock className="h-3 w-1/2" /></div></div>
                      : <SkeletonBlock className="h-3.5 w-2/3" />}
                  </td>
                ))}
              </tr>
            )) : showRows ? rows.map((row) => (
              <tr key={rowKey(row)} onClick={(e) => openRow(row, e)}
                className={`group align-middle transition-colors hover:bg-secondary/40 ${href ? 'cursor-pointer' : ''}`} data-testid={`${testid}-row-${rowKey(row)}`}>
                {columns.map((c) => <td key={c.id} className={`px-4 py-2.5 first:pl-5 last:pr-5 ${c.from ? FROM[c.from] : ''} ${c.className ?? ''}`}>{c.cell(row)}</td>)}
              </tr>
            )) : null}
          </tbody>
        </table>

        {loading ? (
          <ul className="divide-y divide-border md:hidden">{[0, 1, 2, 3].map((i) => <li key={i} className="flex items-center gap-3 p-4"><SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" /><div className="flex-1 space-y-1.5"><SkeletonBlock className="h-3.5 w-2/3" /><SkeletonBlock className="h-3 w-1/2" /></div></li>)}</ul>
        ) : showRows ? (
          <ul className="divide-y divide-border md:hidden">{rows.map((row) => <li key={rowKey(row)} data-testid={`${testid}-card-${rowKey(row)}`}>{card(row)}</li>)}</ul>
        ) : null}

        {!loading && !showRows && <div className="p-4 sm:p-6">{empty}</div>}

        {!loading && total > 0 && <TableFooter page={page} pageSize={pageSize} total={total} onPage={onPage} busy={busy} noun={noun} testid={testid} />}
      </div>
    </div>
  );
}

/** Sort control for the card layout, where there are no column headers. */
function MobileSort<T, K extends string>({ columns, sort, onSort, testid }: { columns: PeopleColumn<T, K>[]; sort: SortState<K>; onSort: (s: SortState<K>) => void; testid: string }) {
  const options = columns.flatMap((c) => {
    const name = typeof c.header === 'string' ? c.header : c.id;
    const k = kindOf(c);
    const order: SortDir[] = k.first === 'asc' ? ['asc', 'desc'] : ['desc', 'asc'];
    return order.map((dir) => ({ value: `${c.sort}:${dir}`, label: `${name} · ${k[dir]}` }));
  });
  return (
    <label className="flex items-center justify-end gap-2 text-xs font-semibold text-muted-foreground md:hidden">
      Sort
      <span className="relative">
        <select value={`${sort.key}:${sort.dir}`} onChange={(e) => { const [key, dir] = e.target.value.split(':'); onSort({ key: key as K, dir: dir as SortDir }); }}
          className="h-9 appearance-none rounded-full border border-border bg-card pl-3 pr-8 text-xs font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`${testid}-sort-mobile`}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
      </span>
    </label>
  );
}

/** Page numbers with the first, last and two neighbours, gaps as an ellipsis. */
export function pageList(page: number, pages: number): (number | 'gap')[] {
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1]! > 1) out.push(p - sorted[i - 1]! === 2 ? p - 1 : 'gap');
    out.push(p);
  });
  return out;
}

function TableFooter({ page, pageSize, total, onPage, busy, noun, testid }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; busy?: boolean; noun: [string, string]; testid: string }) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const btn = 'inline-grid h-9 min-w-9 place-items-center rounded-lg px-2 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';
  return (
    <div className="flex flex-col gap-3 border-t border-border bg-secondary/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <p className="text-xs text-muted-foreground" aria-live="polite" data-testid={`${testid}-range`}>
        {pages > 1 ? <>Showing <span className="font-semibold tabular-nums text-primary">{from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')}</span> of </> : null}
        <span className="font-semibold tabular-nums text-primary">{total.toLocaleString('en-IN')}</span> {total === 1 ? noun[0] : noun[1]}
      </p>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-1">
          <button type="button" className={`${btn} text-muted-foreground hover:bg-secondary hover:text-primary`} disabled={page <= 1 || busy} onClick={() => onPage(page - 1)} aria-label="Previous page" data-testid={`${testid}-prev`}><ChevronLeft className="h-4 w-4" /></button>
          {pageList(page, pages).map((p, i) => p === 'gap'
            ? <span key={`gap-${i}`} className="px-1 text-sm text-muted-foreground" aria-hidden>…</span>
            : <button key={p} type="button" className={`${btn} ${p === page ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-primary'}`} disabled={busy && p !== page} onClick={() => p !== page && onPage(p)} aria-current={p === page ? 'page' : undefined} aria-label={`Page ${p}`} data-testid={`${testid}-page-${p}`}>{p}</button>)}
          <button type="button" className={`${btn} text-muted-foreground hover:bg-secondary hover:text-primary`} disabled={page >= pages || busy} onClick={() => onPage(page + 1)} aria-label="Next page" data-testid={`${testid}-next`}><ChevronRight className="h-4 w-4" /></button>
        </nav>
      )}
    </div>
  );
}

/** Avatar, name and email; the name is a link when `href` is given. */
export function PersonCell({ name, email, href, tag, testid }: { name: string; email: string; href?: string; tag?: ReactNode; testid?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={name} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          {href ? <Link href={href} className="truncate font-bold text-primary hover:text-accent focus-visible:underline focus-visible:outline-none" data-testid={testid}>{name}</Link>
            : <span className="truncate font-bold text-primary" data-testid={testid}>{name}</span>}
          {tag}
        </div>
        <p className="truncate text-xs text-muted-foreground" title={email}>{email}</p>
      </div>
    </div>
  );
}

/** Two stacked lines that truncate, for college and discipline. */
export function TwoLine({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) {
  return <div className="min-w-0"><p className="truncate" title={typeof top === 'string' ? top : undefined}>{top || <span className="text-muted-foreground">—</span>}</p>{bottom ? <p className="truncate text-xs text-muted-foreground" title={typeof bottom === 'string' ? bottom : undefined}>{bottom}</p> : null}</div>;
}

