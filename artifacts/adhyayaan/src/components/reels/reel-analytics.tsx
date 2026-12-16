import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react';
import {
  getGetSuperadminReelAnalyticsQueryKey, useGetSuperadminReelAnalytics,
  type GetSuperadminReelAnalyticsDateRange, type GetSuperadminReelAnalyticsLanguage, type ReelAnalyticsRow,
} from '@workspace/api-client-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CardSkeletons, Empty, ErrorPanel } from '@/components/app/bits';
import { REEL_LANGUAGES, reelLanguageLabel } from '@/lib/reels';
import { LOW_COMPLETION, MIN_VIEWS_FOR_FLAG, completionRate, formatRate, isLowCompletion, toCsv } from '@/lib/reel-learning';

type SortKey = 'title' | 'language' | 'views' | 'completions' | 'completionRate' | 'shares' | 'practiceClickThroughs';
const RANGES: { value: GetSuperadminReelAnalyticsDateRange; label: string }[] = [
  { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: 'all', label: 'All time' },
];
const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: 'title', label: 'Reel' }, { key: 'language', label: 'Language' },
  { key: 'views', label: 'Views', numeric: true }, { key: 'completions', label: 'Finished', numeric: true },
  { key: 'completionRate', label: 'Finish rate', numeric: true }, { key: 'shares', label: 'Shares', numeric: true },
  { key: 'practiceClickThroughs', label: 'Next-step taps', numeric: true },
];
const nf = new Intl.NumberFormat('en-IN');

/** Superadmin reels analytics: totals, a language comparison and a per-reel table, for the chosen window and language. Counts come straight from the server. */
export function ReelAnalytics() {
  const [dateRange, setDateRange] = useState<GetSuperadminReelAnalyticsDateRange>('30d');
  const [language, setLanguage] = useState<GetSuperadminReelAnalyticsLanguage>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'views', desc: true });
  const params = { dateRange, language };
  const data = useGetSuperadminReelAnalytics(params, { query: { queryKey: getGetSuperadminReelAnalyticsQueryKey(params) } });

  const totals = useMemo(() => {
    const langs = data.data?.languages ?? [];
    const views = langs.reduce((s, l) => s + l.views, 0);
    const completions = langs.reduce((s, l) => s + l.completions, 0);
    return { views, completions, rate: completionRate(views, completions), shares: langs.reduce((s, l) => s + l.shares, 0) };
  }, [data.data]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (data.data?.reels ?? []).filter((r) => !needle || r.title.toLowerCase().includes(needle) || r.topicTag.includes(needle) || (r.linkedResourceTitle ?? '').toLowerCase().includes(needle));
    const value = (r: ReelAnalyticsRow) => sort.key === 'completionRate' ? (r.completionRate ?? -1) : r[sort.key];
    return [...list].sort((a, b) => {
      const x = value(a), y = value(b);
      const order = typeof x === 'string' ? x.localeCompare(String(y)) : (x as number) - (y as number);
      return sort.desc ? -order : order;
    });
  }, [data.data, q, sort]);

  const toggleSort = (key: SortKey) => setSort((s) => s.key === key ? { key, desc: !s.desc } : { key, desc: key !== 'title' && key !== 'language' });

  const exportCsv = () => {
    const csv = toCsv([
      ['Reel ID', 'Title', 'Language', 'Topic', 'Linked to', 'Hidden', 'Views', 'Finished', 'Finish rate (%)', 'Shares', 'Next-step taps'],
      ...rows.map((r) => [r.reelId, r.title, r.language, r.topicTag, r.linkedResourceTitle, r.hidden ? 'yes' : 'no', r.views, r.completions,
        r.completionRate === null ? null : Math.round(r.completionRate * 1000) / 10, r.shares, r.practiceClickThroughs]),
    ]);
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `reels-analytics-${dateRange}-${language}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const rangeLabel = RANGES.find((r) => r.value === dateRange)!.label.toLowerCase();

  return (
    <div className="grid gap-5" data-testid="reel-analytics">
      {/* Filters: one row above everything they change. */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <span id="ra-range" className="text-xs font-medium text-muted-foreground">Period</span>
          <Select value={dateRange} onValueChange={(v) => setDateRange(v as GetSuperadminReelAnalyticsDateRange)}>
            <SelectTrigger className="min-h-11 w-40" aria-labelledby="ra-range" data-testid="select-analytics-range"><SelectValue /></SelectTrigger>
            <SelectContent>{RANGES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-1">
          <span id="ra-lang" className="text-xs font-medium text-muted-foreground">Language</span>
          <Select value={language} onValueChange={(v) => setLanguage(v as GetSuperadminReelAnalyticsLanguage)}>
            <SelectTrigger className="min-h-11 w-40" aria-labelledby="ra-lang" data-testid="select-analytics-language"><SelectValue /></SelectTrigger>
            <SelectContent>{REEL_LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.code === 'all' ? 'All languages' : l.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {data.isLoading ? <CardSkeletons n={3} h="h-24" />
        : data.isError ? <ErrorPanel error={data.error} onRetry={() => void data.refetch()} />
        : !data.data?.reels.length ? <Empty title="No reels to measure" body="Upload a reel. Views and finishes appear here as students watch." />
        : (
          <>
            <section aria-label="Totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="Views" value={nf.format(totals.views)} hint={`Students who watched 2 s or more, ${rangeLabel}`} />
              <Kpi label="Finished" value={nf.format(totals.completions)} hint="Of those, watched to 90% or the end" />
              <Kpi label="Finish rate" value={formatRate(totals.rate)} hint="Finished ÷ views" />
              <Kpi label="Shares" value={nf.format(totals.shares)} hint={`Links shared or copied, ${rangeLabel}`} />
            </section>

            <section aria-labelledby="ra-lang-heading" className="ink-card p-4">
              <h2 id="ra-lang-heading" className="font-semibold text-primary">By language</h2>
              <p className="text-sm text-muted-foreground">The bar is the average finish rate of reels in that language that had views.</p>
              <ul className={`mt-3 grid gap-3 ${data.data.languages.length > 1 ? 'md:grid-cols-3' : ''}`}>
                {data.data.languages.map((l) => (
                  <li key={l.language} className="rounded-lg border p-3" data-testid={`analytics-language-${l.language}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">{reelLanguageLabel(l.language)}</span>
                      <span className="text-sm text-muted-foreground">{l.totalReels} {l.totalReels === 1 ? 'reel' : 'reels'} live</span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`Average finish rate ${formatRate(l.avgCompletionRate)}`}>
                        <div className="h-full rounded-full bg-[hsl(var(--ledger))]" style={{ width: `${Math.round((l.avgCompletionRate ?? 0) * 100)}%` }} />
                      </div>
                      <span className="w-10 text-right text-sm font-semibold tabular-nums">{formatRate(l.avgCompletionRate)}</span>
                    </div>
                    <dl className="mt-2 grid grid-cols-3 gap-1 text-sm">
                      <div><dt className="text-xs text-muted-foreground">Views</dt><dd className="tabular-nums">{nf.format(l.views)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Finished</dt><dd className="tabular-nums">{nf.format(l.completions)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Shares</dt><dd className="tabular-nums">{nf.format(l.shares)}</dd></div>
                    </dl>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="ra-table-heading" className="ink-card p-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="ra-table-heading" className="font-semibold text-primary">Each reel</h2>
                  <p className="text-sm text-muted-foreground">Flagged: finish rate under {Math.round(LOW_COMPLETION * 100)}% with at least {MIN_VIEWS_FOR_FLAG} views.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reels" aria-label="Search reels" className="min-h-11 w-56 max-w-full pl-9" data-testid="input-analytics-search" />
                  </div>
                  <Button type="button" variant="outline" className="min-h-11" onClick={exportCsv} disabled={!rows.length} data-testid="button-analytics-csv">
                    <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />Export CSV
                  </Button>
                </div>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[46rem] text-sm" data-testid="table-reel-analytics">
                  <caption className="sr-only">Reels, {rangeLabel}. Column buttons sort the table.</caption>
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      {COLUMNS.map((c) => {
                        const active = sort.key === c.key;
                        const Icon = !active ? ArrowUpDown : sort.desc ? ArrowDown : ArrowUp;
                        return (
                          <th key={c.key} scope="col" className={`py-1 font-medium ${c.numeric ? 'text-right' : ''}`} aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                            <button type="button" onClick={() => toggleSort(c.key)} className={`inline-flex min-h-11 items-center gap-1 px-2 hover:text-foreground ${active ? 'text-foreground' : ''}`} data-testid={`sort-${c.key}`}>
                              {c.label}<Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const low = isLowCompletion(r.views, r.completionRate);
                      return (
                        <tr key={r.reelId} className="border-b last:border-0 align-top" data-testid={`analytics-row-${r.reelId}`}>
                          <td className="max-w-[18rem] px-2 py-2.5">
                            <p className="font-medium">{r.title}</p>
                            <p className="text-xs text-muted-foreground">{r.topicTag === 'educational' ? 'Educational' : 'Motivational'}{r.linkedResourceTitle ? ` · Leads to ${r.linkedResourceTitle}` : ''}</p>
                            {r.hidden && <Badge variant="secondary" className="mt-1">Hidden</Badge>}
                          </td>
                          <td className="px-2 py-2.5">{reelLanguageLabel(r.language)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{nf.format(r.views)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{nf.format(r.completions)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">
                            {low ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-destructive" data-testid="flag-low-completion">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{formatRate(r.completionRate)}<span className="sr-only"> (low)</span>
                              </span>
                            ) : formatRate(r.completionRate)}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{nf.format(r.shares)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{r.linkedResourceTitle ? nf.format(r.practiceClickThroughs) : <span className="text-muted-foreground" title="No next step linked">–</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!rows.length && <p className="py-6 text-center text-sm text-muted-foreground">No reels match “{q}”.</p>}
              </div>
            </section>
          </>
        )}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="ink-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-primary" data-testid={`kpi-${label.toLowerCase().replace(/\s+/g, '-')}`}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
