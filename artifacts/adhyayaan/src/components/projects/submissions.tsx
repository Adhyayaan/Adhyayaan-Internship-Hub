import { useState } from 'react';
import { AlertCircle, Archive, ArrowUpRight, Check, ChevronDown, Crosshair, ExternalLink, FileText, Info, Loader2, MessageCircleQuestion, Sparkles, type LucideIcon } from 'lucide-react';
import type { Enrollment, StudentProjectAssignment } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { keyFocus, scoreBand, type ScoreBand } from '@/lib/project-rubric';

type ProjectFile = Enrollment['portfolioFiles'][number];
type AiEvaluation = NonNullable<NonNullable<StudentProjectAssignment['latestSubmission']>['evaluation']>;

/** One row of the submissions list: a guide-assigned project or a pathway reflection. */
export type SubmissionRow = {
  key: string;
  kind: 'guide' | 'pathway';
  title: string;
  course: string;
  submittedAt: string | null;
  version: number;
  status: string;
  files: ProjectFile[];
  reflection: string;
  projectUrl: string;
  review: { status: 'pending' | 'ready' | 'failed'; evaluation: AiEvaluation | null } | null;
};

const validUrl = (s: string) => { try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; } };
const fileSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`;
const shortDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
};

/* ---------- Row summary ---------- */

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1 md:items-center">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

const chip = 'inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold tabular-nums';

function ReviewChip({ review }: { review: SubmissionRow['review'] }) {
  if (!review) return <span className={`${chip} bg-secondary text-muted-foreground`}>Mentor review</span>;
  if (review.status === 'pending') return <span className={`${chip} bg-secondary text-primary`}><Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />Reviewing…</span>;
  if (review.status === 'failed') return <span className={`${chip} bg-secondary text-muted-foreground`}><AlertCircle aria-hidden className="h-3.5 w-3.5 text-accent" />Not available</span>;
  if (!review.evaluation) return <span className={`${chip} bg-secondary text-muted-foreground`}>Refresh to load</span>;
  const score = review.evaluation.overallScore;
  return <span className={`${chip} bg-accent/10 text-accent`}>{score === null ? 'Not scored' : `${score}/100`}</span>;
}

/* ---------- AI review ---------- */

function ScoreRing({ score }: { score: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 112 112" className="h-32 w-32 -rotate-90" role="img" aria-label={`AI review score ${score} out of 100`}>
      <circle cx="56" cy="56" r={r} fill="none" stroke="hsl(var(--secondary))" strokeWidth="10" />
      {score > 0 && <circle cx="56" cy="56" r={r} fill="none" stroke="hsl(var(--accent))" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />}
      <text x="56" y="52" transform="rotate(90 56 56)" textAnchor="middle" dominantBaseline="central" className="fill-primary text-[30px] font-semibold" data-testid="ai-overall-score">{score}</text>
      <text x="56" y="76" transform="rotate(90 56 56)" textAnchor="middle" dominantBaseline="central" className="fill-muted-foreground text-[12px]">/ 100</text>
    </svg>
  );
}

const bandStyle: Record<ScoreBand, { bar: string; label: string | null; badge: string }> = {
  strong: { bar: 'bg-[hsl(var(--ledger))]', label: null, badge: '' },
  fair: { bar: 'bg-[hsl(var(--turmeric))]', label: null, badge: '' },
  attention: { bar: 'bg-accent', label: 'Needs attention', badge: 'bg-accent/10 text-accent' },
  focus: { bar: 'bg-accent', label: 'Focus area', badge: 'bg-destructive/10 text-destructive' },
};

/** A bar in five equal segments, so a score reads at a glance in fifths. */
function SegmentedBar({ score, max, band }: { score: number; max: number; band: ScoreBand }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (score / max) * 100)) : 0;
  return (
    <div aria-hidden className="flex h-2 w-full gap-0.5">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(100, (pct - i * 20) * 5));
        return (
          <span key={i} className="h-full flex-1 overflow-hidden rounded-[2px] bg-secondary">
            <span className={`block h-full ${bandStyle[band].bar}`} style={{ width: `${fill}%` }} />
          </span>
        );
      })}
    </div>
  );
}

const feedbackTabs: Array<{ id: 'improve' | 'strengths' | 'questions' | 'limits'; label: string; Icon: LucideIcon; tone: string; empty: string }> = [
  { id: 'improve', label: 'To improve', Icon: ArrowUpRight, tone: 'text-accent', empty: 'No improvements were listed.' },
  { id: 'strengths', label: 'Strengths', Icon: Check, tone: 'text-[hsl(var(--ledger))]', empty: 'No strengths were listed.' },
  { id: 'questions', label: 'Guide questions', Icon: MessageCircleQuestion, tone: 'text-primary', empty: 'No questions were suggested.' },
  { id: 'limits', label: 'Not checked', Icon: Info, tone: 'text-muted-foreground', empty: 'The AI did not report any limits.' },
];

function FeedbackTabs({ ev }: { ev: AiEvaluation }) {
  const [tab, setTab] = useState<(typeof feedbackTabs)[number]['id']>('improve');
  const lists = { improve: ev.improvements, strengths: ev.strengths, questions: ev.guideQuestions, limits: ev.limitations };
  const current = feedbackTabs.find((t) => t.id === tab)!;
  const items = lists[tab];
  return (
    <div className="ink-card p-4 sm:p-5">
      <div role="tablist" aria-label="AI feedback" className="flex flex-wrap gap-1.5">
        {feedbackTabs.map(({ id, label, Icon, tone }) => {
          const selected = id === tab;
          return (
            <button key={id} type="button" role="tab" id={`ai-tab-${id}`} aria-selected={selected} aria-controls="ai-feedback-panel" onClick={() => setTab(id)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm ${selected ? 'border-accent/40 bg-accent/10 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-secondary'}`}
              data-testid={`ai-tab-${id}`}>
              <Icon aria-hidden className={`h-4 w-4 ${tone}`} />{label}
              <span className="rounded-full bg-background px-1.5 text-[10px] tabular-nums text-muted-foreground">{lists[id].length}</span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="ai-feedback-panel" aria-labelledby={`ai-tab-${tab}`} className="mt-4">
        {tab === 'questions' && items.length > 0 && <p className="mb-3 text-xs text-muted-foreground">Your guide may ask questions like these. Practise explaining your answers in your own words.</p>}
        {items.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {items.map((item, i) => (
              <li key={i} className="flex min-w-0 gap-3 rounded-xl border border-border bg-card p-3 text-sm leading-6 text-foreground/85">
                <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary"><current.Icon className={`h-4 w-4 ${current.tone}`} /></span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{current.empty}</p>}
      </div>
    </div>
  );
}

function AiReview({ review }: { review: NonNullable<SubmissionRow['review']> }) {
  if (review.status === 'pending') {
    return <p role="status" className="flex items-center gap-2 rounded-xl bg-card p-4 text-sm text-muted-foreground"><Loader2 aria-hidden className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none" />The AI review is being prepared. This page updates by itself.</p>;
  }
  if (review.status === 'failed') {
    return <p className="flex items-start gap-2 rounded-xl bg-card p-4 text-sm text-muted-foreground"><AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />The AI review could not be completed. Your guide can run it again. Your files are saved.</p>;
  }
  if (!review.evaluation) {
    return <p className="flex items-start gap-2 rounded-xl bg-card p-4 text-sm text-muted-foreground"><AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />Your AI review is ready, but this page could not load it. Refresh the page to see it.</p>;
  }
  const ev = review.evaluation;
  const focus = keyFocus(ev.criteria);
  return (
    <div className="space-y-4" data-testid="ai-review">
      <div className="grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="ink-card flex flex-col items-center p-5 text-center">
          {ev.overallScore === null ? (
            <p className="flex h-32 items-center text-lg font-semibold text-primary">Not scored</p>
          ) : <ScoreRing score={ev.overallScore} />}
          <p className="mt-2 flex items-center gap-1.5 font-display text-lg font-semibold text-primary"><Sparkles aria-hidden className="h-4 w-4 text-accent" />AI review score</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">A draft to learn from, not an official grade. Your guide makes the final decision.</p>
        </div>
        <div className="ink-card min-w-0 p-5">
          <h4 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Summary</h4>
          <p className="mt-3 max-w-prose break-words rounded-r-xl border-l-4 border-accent/50 bg-secondary/40 px-4 py-3 text-[15px] leading-7 text-foreground/90">{ev.summary}</p>
          {focus && (
            <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-[hsl(var(--ledger))]/25 bg-[hsl(var(--ledger))]/[0.06] px-3 py-1 text-xs font-semibold text-[hsl(var(--ledger))]" data-testid="ai-key-focus">
              <Crosshair aria-hidden className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 break-words">Key focus: {focus.criterion}</span>
            </p>
          )}
        </div>
      </div>

      {ev.criteria.length > 0 && (
        <div className="ink-card p-4 sm:p-5">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-display text-lg font-semibold text-primary">Scores by rubric criterion</h4>
            <p className="text-xs text-muted-foreground">Open a criterion to read its feedback and evidence.</p>
          </div>
          <ul className="divide-y divide-border" data-testid="ai-criteria">
            {ev.criteria.map((c, i) => {
              const band = scoreBand(c.score, c.maxScore);
              const pct = c.maxScore > 0 ? Math.round((c.score / c.maxScore) * 100) : 0;
              const { label, badge } = bandStyle[band];
              return (
                <li key={i}>
                  <details className="group">
                    <summary className="grid min-h-12 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid-cols-[minmax(0,1fr)_minmax(10rem,18rem)_7rem_6.5rem_1rem] [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 break-words text-sm text-primary">{c.criterion}</span>
                      <span className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto"><SegmentedBar score={c.score} max={c.maxScore} band={band} /></span>
                      <span className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto md:justify-self-start">{label && <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${badge}`}>{label}</span>}</span>
                      <span className="hidden text-right text-sm tabular-nums md:block"><span className="font-semibold text-primary">{c.score}/{c.maxScore}</span><span className="ml-2 text-muted-foreground">{pct}%</span></span>
                      <ChevronDown aria-hidden className="hidden h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none md:block" />
                      <span className="col-span-2 text-xs tabular-nums text-muted-foreground md:hidden">{c.score}/{c.maxScore} · {pct}%</span>
                    </summary>
                    <div className="mb-3 space-y-2 rounded-xl bg-secondary/40 px-4 py-3">
                      <p className="max-w-prose break-words text-sm leading-6 text-foreground/85">{c.feedback}</p>
                      {c.evidence && <p className="max-w-prose break-words border-l-2 border-accent/40 pl-3 text-xs leading-5 text-muted-foreground"><span className="font-semibold text-foreground/70">Evidence · </span>{c.evidence}</p>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <FeedbackTabs ev={ev} />
    </div>
  );
}

/* ---------- Expanded row ---------- */

function SubmissionDetail({ row, id }: { row: SubmissionRow; id: string }) {
  return (
    <div id={id} className="space-y-4 border-t border-border bg-secondary/25 p-4 sm:p-5">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h4 className="text-sm font-semibold text-primary">Your submission <span className="font-normal text-muted-foreground">· {row.files.length} {row.files.length === 1 ? 'file' : 'files'}</span></h4>
          {row.projectUrl && validUrl(row.projectUrl) && (
            <a href={row.projectUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ExternalLink aria-hidden className="h-4 w-4" />Open project link
            </a>
          )}
        </div>
        {row.files.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {row.files.map((file) => <li key={file.id} className="min-w-0 max-w-full">
              <a href={file.downloadUrl} className="flex min-h-10 min-w-0 max-w-full items-center gap-2 rounded-lg border bg-card px-3 text-sm hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {file.isArchive ? <Archive aria-hidden className="h-4 w-4 shrink-0 text-[hsl(var(--turmeric))]" /> : <FileText aria-hidden className="h-4 w-4 shrink-0 text-accent" />}
                <span className="min-w-0 truncate font-medium text-primary">{file.fileName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">({fileSize(file.size)})</span>
              </a>
            </li>)}
          </ul>
        ) : <p className="mt-2 text-sm text-muted-foreground">No files were attached.</p>}
        {row.reflection && (
          <details className="mt-3 rounded-xl border border-border bg-card px-3 py-2">
            <summary className="min-h-8 cursor-pointer py-1 text-sm font-semibold text-primary">Your reflection</summary>
            <p className="mt-1 max-w-prose whitespace-pre-wrap break-words pb-2 text-sm leading-6 text-foreground/85">{row.reflection}</p>
          </details>
        )}
        {!row.review && <p className="mt-3 text-sm text-muted-foreground">Your mentor will review this work. This is a submission, not approval or certification.</p>}
      </div>
      {row.review && <AiReview review={row.review} />}
    </div>
  );
}

/* ---------- List ---------- */

export function SubmissionsList({ rows, openRow, onToggle }: { rows: SubmissionRow[]; openRow: string | null; onToggle: (key: string) => void }) {
  const ready = rows.filter((r) => r.review?.status === 'ready' && r.review.evaluation).length;
  const pending = rows.filter((r) => r.review?.status === 'pending').length;
  return (
    <section className="ink-card overflow-hidden" aria-labelledby="submissions-heading" data-testid="table-submissions">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[hsl(var(--ledger))]/[0.07] px-5 py-4">
        <h2 id="submissions-heading" className="font-display text-xl font-semibold text-primary">Your submissions</h2>
        <p className="text-sm text-muted-foreground" data-testid="submissions-summary">
          {rows.length} submitted · {ready} AI {ready === 1 ? 'review' : 'reviews'} ready{pending ? ` · ${pending} in progress` : ''}
        </p>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((row) => {
          const open = openRow === row.key;
          const detailId = `submission-detail-${row.key.replace(':', '-')}`;
          return (
            <li key={row.key} data-testid={`submission-row-${row.key}`}>
              <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 ${open ? 'bg-card' : ''}`}>
                <div className="min-w-0 basis-full md:basis-0 md:grow">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{row.kind === 'guide' ? 'Guide project' : 'Pathway reflection'}</p>
                  <p className="break-words font-semibold text-primary">{row.title}</p>
                  <p className="break-words text-xs text-muted-foreground">{row.course} · {row.status}</p>
                </div>
                <Meta label="Submitted"><span className={`${chip} bg-secondary text-primary`}>{row.submittedAt ? shortDate(row.submittedAt) : '—'}{row.version > 1 ? ` · v${row.version}` : ''}</span></Meta>
                <Meta label="Files"><span className={`${chip} bg-secondary text-primary`}>{row.files.length}</span></Meta>
                <Meta label="AI review score"><ReviewChip review={row.review} /></Meta>
                <Button type="button" variant="outline" size="sm" className={`ml-auto min-h-10 ${open ? 'border-[hsl(var(--turmeric))]/50 bg-[hsl(var(--turmeric))]/10' : 'bg-card'}`} aria-expanded={open} aria-controls={detailId} onClick={() => onToggle(row.key)} data-testid={`button-toggle-${row.key}`}>
                  {open ? 'Hide' : 'View'}<ChevronDown aria-hidden className={`ml-1.5 h-4 w-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
                </Button>
              </div>
              {open && <SubmissionDetail row={row} id={detailId} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
