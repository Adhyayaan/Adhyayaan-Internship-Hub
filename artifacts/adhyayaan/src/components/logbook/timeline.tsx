import { forwardRef, useEffect, useState, type CSSProperties } from 'react';
import { Lightbulb, Loader2, MoreHorizontal, PenLine, Trash2 } from 'lucide-react';
import type { WorkLog } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { errMsg } from '@/lib/app';
import { fmtHours, groupByMonth } from './journal';
import { NotebookMark } from './hero';
import { EntryNotes } from './entry-notes';

const asDate = (key: string) => new Date(`${key}T00:00:00`);
const LONG = 280;
const INTRO = 6;

type Props = {
  /** Newest first. */
  logs: WorkLog[];
  titles: Record<string, string>;
  /** Entry just created: it alone animates in. */
  freshId: string | null;
  /** Entry confirmed deleted on the server, collapsing out. */
  leavingId: string | null;
  /** Entry opened from a notification: scrolled to and highlighted. */
  focusId?: string | null;
  onDelete: (id: string) => Promise<void>;
};

/** Month-grouped journal. Only the first few cards animate, once, when the journal first loads. */
export const JournalTimeline = forwardRef<HTMLHeadingElement, Props>(function JournalTimeline({ logs, titles, freshId, leavingId, focusId, onDelete }, headingRef) {
  const [introDone, setIntroDone] = useState(false);
  const [target, setTarget] = useState<WorkLog | null>(null);
  useEffect(() => { const t = setTimeout(() => setIntroDone(true), 700); return () => clearTimeout(t); }, []);
  const groups = groupByMonth(logs);
  let index = 0;

  return (
    <section aria-labelledby="lj-timeline-title" data-testid="logbook-timeline">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="lj-timeline-title" ref={headingRef} tabIndex={-1} className="rounded text-[22px] font-bold text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">Your timeline</h2>
        <span className="text-sm tabular-nums text-[#777487]" data-testid="text-entry-count">{logs.length} {logs.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      <div className="space-y-6">
        {groups.map((g) => (
          <div key={g.key}>
            <h3 className="mb-2.5 flex items-baseline justify-between gap-3 border-b border-[#E2DFD5] pb-1.5 text-xs">
              <span className="font-bold uppercase tracking-[0.12em] text-primary">{asDate(`${g.key}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span>
              <span className="tabular-nums text-[#777487]">{g.entries.length} {g.entries.length === 1 ? 'entry' : 'entries'} · {fmtHours(g.hours)} h</span>
            </h3>
            <ol className="space-y-3">
              {g.entries.map((l) => {
                const i = index++;
                const enter = l.id === freshId ? 'lj-new' : !introDone && i < INTRO ? 'lj-enter' : '';
                return (
                  <li key={l.id} id={`entry-${l.id}`} className={`lj-row scroll-mt-24 ${l.id === leavingId ? 'lj-leaving' : ''}`} data-testid={`log-${l.id}`}>
                    <div className="min-h-0">
                      <JournalEntryCard log={l} pathway={titles[l.enrollmentId] ?? 'Pathway'} className={`${enter} ${l.id === focusId ? 'lj-focus' : ''}`} style={enter === 'lj-enter' ? { animationDelay: `${i * 50}ms` } : undefined} onDelete={() => setTarget(l)} />
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
      <DeleteEntryConfirmation log={target} onClose={() => setTarget(null)} onConfirm={onDelete} />
    </section>
  );
});

function JournalEntryCard({ log, pathway, className, style, onDelete }: { log: WorkLog; pathway: string; className: string; style?: CSSProperties; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const long = log.activity.length + log.learning.length > LONG * 2 || log.activity.length > LONG || log.learning.length > LONG;
  const d = asDate(log.date);
  const clamp = long && !open ? 'line-clamp-4' : '';
  return (
    <article className={`lj-card relative rounded-[14px] border bg-white p-4 sm:p-5 ${className}`} style={style}
      aria-label={`${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}, ${fmtHours(log.hours)} hours, ${pathway}`}>
      <header className="flex items-start gap-3 sm:gap-4">
        <time dateTime={log.date} className="lj-date grid w-[54px] shrink-0 place-items-center rounded-[10px] py-1.5 text-primary">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5B5F8F]">{d.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
          <span className="text-[24px] font-extrabold leading-none tabular-nums">{d.getDate()}</span>
          <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B5F8F]">{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
        </time>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="break-words text-[13px] leading-snug text-[#777487]">{pathway}</p>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[22px] font-extrabold leading-none tabular-nums text-primary" data-testid={`text-log-hours-${log.id}`}>{fmtHours(log.hours)}</span>
            <span className="text-[13px] font-medium text-[#777487]">{log.hours === 1 ? 'hour' : 'hours'} logged</span>
          </p>
        </div>
        <EntryActionMenu id={log.id} onDelete={onDelete} />
      </header>

      <div className="mt-4 border-l-2 border-primary/25 pl-3.5">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#5B5F8F]">What I did</p>
        <p className={`mt-1 whitespace-pre-line break-words text-[14.5px] leading-relaxed text-primary ${clamp}`}>{log.activity}</p>
      </div>
      <LearningReflectionBlock text={log.learning} clamp={clamp} />
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="mt-2.5 rounded text-[13px] font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`button-expand-${log.id}`}>
          {open ? 'Show less' : 'Read full entry'}
        </button>
      )}
      <EntryNotes notes={log.notes} enrollmentId={log.enrollmentId} />
    </article>
  );
}

function LearningReflectionBlock({ text, clamp }: { text: string; clamp: string }) {
  return (
    <div className="lj-reflect relative mt-3 overflow-hidden rounded-[10px] bg-[#EDF4EF] p-3.5 pr-10">
      <svg className="lj-reflect-art pointer-events-none absolute -right-6 -top-6 h-24 w-24" viewBox="0 0 96 96" aria-hidden>
        <circle cx="48" cy="48" r="20" fill="none" stroke="#34796A" strokeOpacity=".18" />
        <circle cx="48" cy="48" r="32" fill="none" stroke="#34796A" strokeOpacity=".12" strokeDasharray="2 4" />
        <ellipse cx="48" cy="48" rx="44" ry="16" fill="none" stroke="#34796A" strokeOpacity=".14" transform="rotate(-24 48 48)" />
        <circle cx="12" cy="58" r="2.4" fill="#34796A" fillOpacity=".28" />
      </svg>
      <p className="relative flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#2C6B5D]">
        <Lightbulb aria-hidden className="lj-reflect-icon h-3.5 w-3.5" strokeWidth={2} />What I learned
      </p>
      <p className={`relative mt-1 whitespace-pre-line break-words text-[14.5px] leading-relaxed text-[#23453D] ${clamp}`}>{text}</p>
    </div>
  );
}

/** Only deletion is supported by the API, so it is the only action offered. */
function EntryActionMenu({ id, onDelete }: { id: string; onDelete: () => void }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Entry actions" className="-mr-1.5 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#777487] transition-colors hover:bg-[#F3F1EA] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-[#F3F1EA] data-[state=open]:text-primary" data-testid={`button-entry-actions-${id}`}>
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        <DropdownMenuItem onSelect={onDelete} className="gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive" data-testid={`button-delete-log-${id}`}>
          <Trash2 className="h-4 w-4" aria-hidden />Delete entry
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Stays open while the request is pending; closes only after the server confirms deletion. */
function DeleteEntryConfirmation({ log, onClose, onConfirm }: { log: WorkLog | null; onClose: () => void; onConfirm: (id: string) => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (log) setError(null); }, [log]);
  const confirm = async () => {
    if (!log) return;
    setPending(true);
    setError(null);
    try { await onConfirm(log.id); onClose(); }
    catch (e) { setError(errMsg(e)); }
    finally { setPending(false); }
  };
  return (
    <AlertDialog open={!!log} onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <AlertDialogContent className="lj-dialog rounded-[16px]">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
          <AlertDialogDescription>{log ? `${log.hours} hours on ${log.date} will be removed from your pathway total.${log.notes.length ? ` Your guide's ${log.notes.length === 1 ? 'note' : `${log.notes.length} notes`} on it will be deleted too.` : ''}` : ''}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="rounded-lg bg-destructive/10 p-2.5 text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep it</AlertDialogCancel>
          <Button onClick={confirm} disabled={pending} className="bg-destructive text-white hover:bg-destructive/90" data-testid={log ? `button-confirm-delete-${log.id}` : undefined}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}{pending ? 'Deleting…' : 'Delete'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function JournalEmptyState({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-[15px] border border-dashed border-[#D9D6CC] bg-white/70 px-6 py-10 text-center" data-testid="logbook-empty">
      <NotebookMark />
      <h3 className="mt-3 text-lg font-bold text-primary">Your learning story starts here.</h3>
      <p className="mt-1 max-w-sm text-sm text-[#777487]">Record your first practical activity and reflect on what it taught you.</p>
      <Button variant="outline" className="mt-4 min-h-11 gap-2" onClick={onStart} data-testid="button-start-entry"><PenLine className="h-4 w-4" aria-hidden />Write your first entry</Button>
    </div>
  );
}

export function JournalSkeleton({ n = 3 }: { n?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading your journal">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="rounded-[14px] border border-[#E2DFD5] bg-white p-4 sm:p-5">
          <div className="flex gap-4">
            <Skeleton className="h-[64px] w-[54px] rounded-[10px] bg-[#E9EBF7]" />
            <div className="flex-1 space-y-2 pt-1"><Skeleton className="h-3 w-1/2 bg-secondary" /><Skeleton className="h-5 w-24 bg-secondary" /></div>
          </div>
          <Skeleton className="mt-4 h-4 w-11/12 bg-secondary" />
          <Skeleton className="mt-2 h-4 w-3/4 bg-secondary" />
          <Skeleton className="mt-3 h-16 w-full rounded-[10px] bg-[#EDF4EF]" />
        </div>
      ))}
    </div>
  );
}
