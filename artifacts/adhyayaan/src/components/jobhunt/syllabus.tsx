import type { ReactNode } from 'react';
import { AlertTriangle, BookOpenCheck, CheckCircle2, Circle, ExternalLink, Loader2, Sparkles } from 'lucide-react';
import type { NoticeSyllabus } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

type Studied = { isStudied: (topic: string) => boolean; toggle: (topic: string) => void };

/** Where a syllabus came from, said plainly: the notice itself, or an AI outline to confirm. */
export function SyllabusSourceBadge({ source }: { source: NoticeSyllabus['source'] }) {
  if (source === 'official_notice') return <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--ledger-soft))] px-2.5 py-1 text-xs font-bold text-[hsl(var(--ledger))]" data-testid="status-syllabus-source"><BookOpenCheck className="h-3.5 w-3.5" aria-hidden />From the official notice</span>;
  if (source === 'ai_outline') return <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--turmeric))]/15 px-2.5 py-1 text-xs font-bold text-foreground" data-testid="status-syllabus-source"><Sparkles className="h-3.5 w-3.5" aria-hidden />AI-prepared outline</span>;
  return null;
}

/** A topic the student can tick off; ticked topics count in every notice that includes them. */
export function TopicCheck({ topic, studied, trailing }: { topic: string; studied: Studied; trailing?: ReactNode }) {
  const done = studied.isStudied(topic);
  return <li>
    <button type="button" onClick={() => studied.toggle(topic)} aria-pressed={done}
      className="flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
      <span className={`min-w-0 flex-1 break-words ${done ? 'text-muted-foreground line-through decoration-muted-foreground/50' : 'text-foreground'}`}>{topic}</span>
      {trailing}
    </button>
  </li>;
}

export function StudyProgress({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return <div className="min-w-0" role="img" aria-label={`${label}: ${done} of ${total} topics studied`}>
    <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground"><span>{done} of {total} studied</span><span className="font-semibold tabular-nums text-primary">{percent}%</span></div>
    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-[hsl(var(--ledger))] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} /></div>
  </div>;
}

/** One notice's syllabus: its status, exam pattern and topics. */
export function NoticeSyllabusView({ syllabus, officialNoticeUrl, studied, onSave, saving }: {
  syllabus: NoticeSyllabus; officialNoticeUrl: string; studied: Studied; onSave?: () => void; saving?: boolean;
}) {
  if (syllabus.status === 'not_saved') return <div className="rounded-xl border border-dashed border-border p-5 text-sm" data-testid="status-syllabus-not-saved">
    <p className="font-semibold text-primary">Save this notice to get its syllabus.</p>
    <p className="mt-1 leading-6 text-muted-foreground">We read the official notice and prepare its syllabus for every notice you save. It also joins your combined study map.</p>
    {onSave && <Button type="button" className="mt-3 min-h-10" onClick={onSave} disabled={saving} data-testid="button-save-for-syllabus">{saving ? 'Saving…' : 'Save and prepare syllabus'}</Button>}
  </div>;
  if (syllabus.status === 'preparing') return <div className="space-y-3" data-testid="status-syllabus-preparing" role="status">
    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Reading the official notice for its syllabus. This usually takes under a minute.</p>
    <Skeleton className="h-5 w-48 bg-secondary" /><Skeleton className="h-24 rounded-lg bg-secondary" />
  </div>;
  if (syllabus.status !== 'ready') return <div className="flex gap-3 rounded-xl bg-secondary/60 p-4 text-sm" data-testid={`status-syllabus-${syllabus.status}`}>
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
    <div><p className="font-semibold text-primary">{syllabus.status === 'failed' ? 'The syllabus could not be prepared from this notice.' : 'Syllabus preparation is not available right now.'}</p>
      <p className="mt-1 text-muted-foreground">Check the syllabus in the <a href={officialNoticeUrl} target="_blank" rel="noreferrer" className="jobhunt-link">official notice</a> or on the authority's website.</p></div>
  </div>;

  const topics = syllabus.sections.flatMap((section) => section.topics);
  const done = topics.filter((topic) => studied.isStudied(topic)).length;
  return <div className="min-w-0 space-y-5" data-testid="panel-notice-syllabus">
    <div className="flex flex-wrap items-center gap-2">
      <SyllabusSourceBadge source={syllabus.source} />
      {syllabus.examName && <span className="text-sm font-semibold text-primary">{syllabus.examName}</span>}
    </div>
    {syllabus.source === 'ai_outline' && <p className="rounded-lg border border-[hsl(var(--turmeric))]/40 bg-[hsl(var(--turmeric))]/10 px-3 py-2 text-xs leading-5 text-foreground">
      This notice does not print a syllabus, so the AI prepared this outline from the posts and the usual pattern of this exam. Use it to start preparing, and confirm the syllabus with the recruiting authority.
    </p>}
    <StudyProgress done={done} total={topics.length} label="This notice" />
    {syllabus.stages.length > 0 && <section>
      <h3 className="text-sm font-semibold text-primary">Selection stages and exam pattern</h3>
      <ol className="mt-2 grid gap-2 sm:grid-cols-2">{syllabus.stages.map((stage, i) => <li key={`${i}-${stage.name}`} className="rounded-lg bg-secondary/60 p-3">
        <p className="font-mono text-[10px] uppercase tracking-wider text-accent">Stage {i + 1}</p>
        <p className="mt-0.5 text-sm font-semibold">{stage.name}</p>
        {stage.detail && <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{stage.detail}</p>}
      </li>)}</ol>
    </section>}
    <div className="grid gap-4 lg:grid-cols-2">
      {syllabus.sections.map((section) => {
        const sectionDone = section.topics.filter((topic) => studied.isStudied(topic)).length;
        return <section key={section.title} className="min-w-0 rounded-xl border border-border p-3">
          <header className="mb-1 flex items-baseline justify-between gap-2 px-2"><h3 className="text-sm font-semibold text-primary">{section.title}</h3><span className="text-xs tabular-nums text-muted-foreground">{sectionDone}/{section.topics.length}</span></header>
          <ul>{section.topics.map((topic) => <TopicCheck key={topic} topic={topic} studied={studied} />)}</ul>
        </section>;
      })}
    </div>
    {syllabus.evidence.length > 0 && <details className="rounded-lg bg-secondary/50 px-3 py-2 text-xs">
      <summary className="cursor-pointer font-semibold text-primary">What the notice says</summary>
      <ul className="mt-2 space-y-1.5">{syllabus.evidence.map((quote) => <li key={quote}><blockquote className="border-l-2 border-accent pl-2 leading-5 text-muted-foreground">{quote}</blockquote></li>)}</ul>
    </details>}
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {syllabus.note && <p className="min-w-0 flex-1">{syllabus.note}</p>}
      <a href={syllabus.documentUrl ?? officialNoticeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Open the official notice<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>
    </div>
  </div>;
}
