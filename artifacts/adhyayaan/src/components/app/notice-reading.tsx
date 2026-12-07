import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileSearch, Loader2, Sparkles } from 'lucide-react';
import { getListSuperadminJobhuntNoticesQueryKey, useReadSuperadminJobhuntNotice } from '@workspace/api-client-react';
import type { SuperadminJobNotice } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

const KIND_LABEL: Record<string, string> = {
  recruitment: 'Recruitment notice',
  corrigendum: 'Corrigendum (changes an earlier notice)',
  exam_update: 'Exam or interview update',
  result: 'Result or merit list',
  other: 'Not a vacancy notice',
};
const CONFIDENCE: Record<string, { label: string; tone: string }> = {
  high: { label: 'High confidence', tone: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' },
  medium: { label: 'Medium confidence', tone: 'bg-[hsl(var(--turmeric))]/15 text-foreground' },
  low: { label: 'Low confidence', tone: 'bg-destructive/10 text-destructive' },
};
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');

/**
 * What the AI notice reader found for a catalogue notice, the quotes behind it, and a
 * "Read with AI" action for auto-indexed and draft notices.
 */
export function NoticeReadingPanel({ notice }: { notice: SuperadminJobNotice }) {
  const reading = notice.reading ?? null;
  const qc = useQueryClient();
  const { toast } = useToast();
  const read = useReadSuperadminJobhuntNotice();
  const [open, setOpen] = useState(false);
  const canRead = notice.verificationState === 'indexed' || notice.verificationState === 'pending';
  if (!reading && !canRead) return null;

  const run = async () => {
    try {
      const updated = await read.mutateAsync({ id: notice.id });
      await qc.invalidateQueries({ queryKey: getListSuperadminJobhuntNoticesQueryKey() });
      const r = updated.reading;
      toast(r?.state === 'read'
        ? { title: 'Notice read', description: `${KIND_LABEL[r.kind ?? ''] ?? 'Read'} · ${updated.posts.length} ${updated.posts.length === 1 ? 'post' : 'posts'}` }
        : { title: 'Could not read this notice', description: r?.error ?? 'Please try again later.', variant: 'destructive' });
    } catch (e) {
      toast({ title: 'Could not read this notice', description: errMsg(e), variant: 'destructive' });
    }
  };

  const conf = reading?.confidence ? CONFIDENCE[reading.confidence] : null;
  return (
    <section className="mt-3 rounded-xl border border-border bg-card px-3 py-3 text-sm" aria-label="AI notice reading" data-testid={`panel-notice-reading-${notice.id}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-primary">
            <FileSearch className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            {!reading ? 'Not read yet'
              : reading.state === 'read' ? (KIND_LABEL[reading.kind ?? ''] ?? 'Read')
              : reading.state === 'pending' ? 'Waiting to be read'
              : reading.state === 'failed' ? 'Reading failed'
              : 'Could not be read'}
            {reading?.state === 'read' && conf && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${conf.tone}`}>{conf.label}</span>}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {!reading ? 'The AI reader opens the official notice and fills in dates, posts, qualifications, age limits and fee for you to check.'
              : reading.state === 'read' ? <>Read {reading.readAt ? new Date(reading.readAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''}{reading.model ? ` · ${reading.model}` : ''}. Check every value against the notice before publishing.</>
              : reading.error ?? 'It will be tried again automatically.'}
          </p>
          {reading?.state !== 'read' && reading?.error && reading.state === 'pending' && <p className="mt-1 text-xs text-muted-foreground">Attempt {reading.attempts} of 3.</p>}
        </div>
        {canRead && (
          <Button type="button" variant="outline" size="sm" className="min-h-10 shrink-0" onClick={run} disabled={read.isPending} data-testid={`button-read-notice-${notice.id}`}>
            {read.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Reading the notice…</> : <><Sparkles className="mr-2 h-4 w-4" />{reading?.state === 'read' ? 'Read again' : 'Read with AI'}</>}
          </Button>
        )}
      </div>
      {reading?.state === 'read' && reading.note && (
        <p className="mt-2 flex gap-2 rounded-lg bg-secondary/60 px-2.5 py-2 text-xs leading-5 text-foreground"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />{reading.note}</p>
      )}
      {reading?.state === 'read' && reading.evidence.length > 0 && (
        <div className="mt-2">
          <button type="button" className="text-xs font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid={`button-toggle-evidence-${notice.id}`}>
            {open ? 'Hide' : 'Show'} {reading.evidence.length} {reading.evidence.length === 1 ? 'quote' : 'quotes'} from the notice
          </button>
          {open && (
            <dl className="mt-2 space-y-1.5">
              {reading.evidence.map((e, i) => (
                <div key={i} className="grid gap-0.5 sm:grid-cols-[9rem_1fr] sm:gap-3">
                  <dt className="font-mono text-[11px] text-muted-foreground">{e.field}</dt>
                  <dd className="break-words border-l-2 border-accent/40 pl-2 text-xs leading-5">“{e.quote}”</dd>
                </div>
              ))}
            </dl>
          )}
          {reading.documentUrl && <a href={reading.documentUrl} target="_blank" rel="noreferrer" className="mt-2 block break-all text-xs text-muted-foreground underline-offset-2 hover:underline">Document read: {reading.documentUrl}</a>}
        </div>
      )}
    </section>
  );
}
