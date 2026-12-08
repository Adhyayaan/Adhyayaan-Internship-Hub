import { Compass, HandHeart, Sparkles, Target } from 'lucide-react';
import { getGetLearnerProfileSummaryQueryKey, useGetLearnerProfileSummary } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/**
 * What a guide or admin sees of a learner's profile: how to support them. Never raw trait scores or answers.
 */
export function LearnerProfileSummaryCard({ learnerId }: { learnerId: string }) {
  const q = useGetLearnerProfileSummary(learnerId, { query: { queryKey: getGetLearnerProfileSummaryQueryKey(learnerId), retry: false } });
  const status = (q.error as { status?: number } | null)?.status;
  return (
    <section aria-labelledby="learner-profile-summary" className="rounded-xl border border-border bg-white p-4 sm:p-5" data-testid="card-learner-profile-summary">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/10 text-accent"><Sparkles className="h-4 w-4" /></span>
        <h2 id="learner-profile-summary" className="text-base font-bold text-primary">Learning profile: how to support</h2>
        {q.data && (
          <span className="ml-auto text-xs text-muted-foreground">
            {q.data.fullCompletedAt ? `Complete · ${fmt(q.data.fullCompletedAt)}` : q.data.coreCompletedAt ? `Part 1 · ${fmt(q.data.coreCompletedAt)}` : ''}
            {q.data.quality === 'retake' && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-semibold text-primary">Answers looked rushed</span>}
          </span>
        )}
      </div>
      {q.isLoading ? <Skeleton className="mt-3 h-24 rounded-lg bg-secondary" /> : !q.data ? (
        <p className="mt-2 text-sm text-muted-foreground">{status === 404 ? 'This learner has not built their learning profile yet.' : 'The learning profile could not be loaded.'}</p>
      ) : (
        <>
          <p className="mt-2 text-sm font-medium text-foreground">{q.data.headline}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <List icon={<HandHeart className="h-3.5 w-3.5" />} title="How to help" items={q.data.support} empty="No specific support needs stood out." />
            <List icon={<Target className="h-3.5 w-3.5" />} title="Strengths" items={q.data.strengths} empty="No strong tendencies stood out." />
          </div>
          {q.data.interests.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
              <Compass aria-hidden className="h-3.5 w-3.5 text-accent" /><span className="font-semibold text-primary">Enjoys:</span>
              {q.data.interests.map((i) => <span key={i} className="rounded-full bg-secondary px-2 py-0.5 font-medium text-primary">{i}</span>)}
            </p>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">A self-reported snapshot to guide support. Do not use it to grade, rank or judge the learner.</p>
        </>
      )}
    </section>
  );
}

function List({ icon, title, items, empty }: { icon: React.ReactNode; title: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-lg bg-background px-3 py-2.5">
      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground"><span aria-hidden className="text-accent">{icon}</span>{title}</h3>
      {items.length ? (
        <ul className="mt-1.5 space-y-1 text-sm">{items.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" />{t}</li>)}</ul>
      ) : <p className="mt-1.5 text-sm text-muted-foreground">{empty}</p>}
    </div>
  );
}
