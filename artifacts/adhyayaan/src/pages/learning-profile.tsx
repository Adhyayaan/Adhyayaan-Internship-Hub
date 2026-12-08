import { useState } from 'react';
import { Link, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CheckCircle2, Clock, Lock, Puzzle, UserRound } from 'lucide-react';
import {
  getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey, saveLearningProfileConsent,
  useGetLearningProfile, useGetLearningProfileReport, type LearningProfileState,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorPanel } from '@/components/app/bits';
import { useTitle } from '@/lib/app';
import { LANG_TAGS, fmtDate, tr, type Lang } from '@/lib/learning-profile-i18n';
import { LanguagePicker } from '@/components/learning-profile/shell';
import { AdaptList, InterestChart, ReasoningCard, ScaleGroup } from '@/components/learning-profile/report';

const profileKey = getGetLearningProfileQueryKey();
const reportKey = getGetLearningProfileReportQueryKey();

/** Dashboard card and profile prompt: what the student should do next with their learning profile. */
export function profileNextStep(state: LearningProfileState | undefined) {
  if (!state) return null;
  const [one, two] = state.sittings;
  if (!state.coreCompletedAt) return { kind: 'core' as const, href: '/onboarding', inProgress: one?.status === 'inProgress' };
  if (!state.fullCompletedAt && two) return { kind: 'full' as const, href: '/learning-profile/test/2', inProgress: two.status === 'inProgress', dueAt: state.dueAt, minutes: two.minutes };
  return null;
}

export default function LearningProfilePage() {
  useTitle('Learning profile');
  const qc = useQueryClient();
  const justDone = new URLSearchParams(useSearch()).get('done') === '1';
  const state = useGetLearningProfile({ query: { queryKey: profileKey } });
  const hasCore = !!state.data?.coreCompletedAt;
  const report = useGetLearningProfileReport({ query: { queryKey: reportKey, enabled: hasCore } });
  const [switching, setSwitching] = useState(false);
  const lang: Lang = report.data?.language ?? state.data?.language ?? 'en';

  const changeLang = async (l: Lang) => {
    if (!state.data) return;
    setSwitching(true);
    try {
      qc.setQueryData(profileKey, await saveLearningProfileConsent({ language: l, consentVersion: state.data.consentVersion }));
      await qc.invalidateQueries({ queryKey: reportKey });
    } finally { setSwitching(false); }
  };

  if (state.isLoading || (hasCore && report.isLoading)) {
    return <div className="space-y-4"><Skeleton className="h-28 rounded-xl bg-secondary" /><Skeleton className="h-96 rounded-xl bg-secondary" /></div>;
  }
  if (!state.data) return <ErrorPanel error={state.error} onRetry={() => state.refetch()} />;
  if (!hasCore) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-border bg-white p-6 text-center sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent"><UserRound aria-hidden className="h-6 w-6" /></span>
        <h1 className="font-display mt-3 text-2xl font-bold text-primary">{tr(lang, 'reportTitle')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{tr(lang, 'welcomeLead')}</p>
        <Button asChild className="mt-5 min-h-11"><Link href="/onboarding" data-testid="link-profile-start">{tr(lang, 'startPart', { n: 1 })}<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Link></Button>
      </section>
    );
  }
  if (!report.data) return <ErrorPanel error={report.error} onRetry={() => report.refetch()} />;
  const r = report.data;
  const work = r.scales.filter((s) => s.group === 'personality');
  const learn = r.scales.filter((s) => s.group === 'learning');
  const next = profileNextStep(state.data);
  const overdue = r.dueAt ? Date.parse(r.dueAt) < Date.now() : false;

  return (
    <div lang={LANG_TAGS[lang]} className="space-y-4">
      <header className="relative overflow-hidden rounded-2xl bg-primary px-5 py-5 text-primary-foreground sm:px-7">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 rounded-full bg-accent/25 blur-2xl" />
        <div className="relative flex flex-wrap items-start gap-4">
          <div className="min-w-0 grow basis-72">
            <h1 className="font-display text-2xl font-bold sm:text-[1.9rem]">{tr(lang, 'reportTitle')}</h1>
            <p className="mt-1 max-w-2xl text-sm text-primary-foreground/80">{tr(lang, 'reportLead')}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary-foreground/70">
              {r.coreCompletedAt && <span>{tr(lang, 'stepPartOne')} · {tr(lang, 'completedOn', { date: fmtDate(r.coreCompletedAt, lang) })}</span>}
              {r.fullCompletedAt && <span>{tr(lang, 'stepPartTwo')} · {tr(lang, 'completedOn', { date: fmtDate(r.fullCompletedAt, lang) })}</span>}
            </p>
          </div>
          <div className="rounded-lg bg-white px-1 py-1"><LanguagePicker lang={lang} onChange={(l) => void changeLang(l)} disabled={switching} /></div>
        </div>
      </header>

      {justDone && r.fullCompletedAt && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-[hsl(var(--ledger)/0.35)] bg-[hsl(var(--ledger-soft))] px-4 py-3 text-sm font-semibold text-[hsl(var(--ledger))]">
          <CheckCircle2 aria-hidden className="h-5 w-5" />{tr(lang, 'stepPartTwo')} · {tr(lang, 'completedOn', { date: fmtDate(r.fullCompletedAt, lang) })}
        </p>
      )}
      {r.quality.core === 'retake' && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-[hsl(var(--turmeric)/0.5)] bg-[hsl(var(--turmeric)/0.1)] p-4 text-sm">
          <p className="min-w-0 grow basis-64">{tr(lang, 'qualityRetake')}</p>
          <Button asChild size="sm" variant="outline" className="bg-white"><Link href="/learning-profile/test/1" data-testid="link-profile-retake">{tr(lang, 'retakePart')}</Link></Button>
        </div>
      )}
      {r.quality.full === 'retake' && r.quality.core !== 'retake' && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-[hsl(var(--turmeric)/0.5)] bg-[hsl(var(--turmeric)/0.1)] p-4 text-sm">
          <p className="min-w-0 grow basis-64">{tr(lang, 'qualityRetakeTwo')}</p>
          <Button asChild size="sm" variant="outline" className="bg-white"><Link href="/learning-profile/test/2" data-testid="link-profile-retake-2">{tr(lang, 'retakePart')}</Link></Button>
        </div>
      )}
      {next?.kind === 'full' && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-white px-4 py-3" aria-labelledby="profile-part2-cta">
          <Clock aria-hidden className="h-5 w-5 shrink-0 text-accent" />
          <div className="min-w-0 grow basis-60">
            <p id="profile-part2-cta" className="text-sm font-semibold text-primary">{tr(lang, 'partTwoPending')}</p>
            {r.dueAt && <p className={`text-xs ${overdue ? 'text-destructive' : 'text-muted-foreground'}`}>{tr(lang, overdue ? 'overdue' : 'dueBy', { date: fmtDate(r.dueAt, lang) })} · {tr(lang, 'minutes', { n: next.minutes })}</p>}
          </div>
          <Button asChild size="sm" className="min-h-9"><Link href={next.href} data-testid="link-profile-part2">{tr(lang, next.inProgress ? 'continuePart' : 'startPart', { n: 2 })}<ArrowRight aria-hidden className="ml-1.5 h-4 w-4" /></Link></Button>
        </section>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.95fr)]">
        <ScaleGroup id="profile-work" lang={lang} title={tr(lang, 'howYouWork')} scales={work} icon={<UserRound className="h-4 w-4" />} />
        <ScaleGroup id="profile-learn" lang={lang} title={tr(lang, 'howYouLearn')} scales={learn} icon={<BookOpen className="h-4 w-4" />} />
        <div className="space-y-4">
          <AdaptList lang={lang} adapt={r.adapt} />
          {r.interests ? <InterestChart lang={lang} interests={r.interests} /> : <Locked lang={lang} />}
          {r.reasoning && <ReasoningCard lang={lang} reasoning={r.reasoning} />}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{tr(lang, 'privacyNote')}</p>
    </div>
  );
}

function Locked({ lang }: { lang: Lang }) {
  return (
    <section className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-white/60 p-4 text-sm text-muted-foreground">
      <span className="flex gap-1" aria-hidden><Lock className="h-4 w-4" /><Puzzle className="h-4 w-4" /></span>
      {tr(lang, 'partTwoPending')}
    </section>
  );
}
