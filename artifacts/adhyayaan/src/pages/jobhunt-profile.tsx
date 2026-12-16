import { useEffect, useMemo, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { JobHuntNav } from '@/components/jobhunt/ui';
import { Link, useLocation } from 'wouter';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, BellRing, Check, CircleAlert, GraduationCap, Loader2, Mail, MapPin, Pencil, Plus, ShieldCheck, Sparkles, Target, Trash2, UserRound, X,
} from 'lucide-react';
import {
  getGetJobhuntProfileQueryKey, getListJobhuntJobsQueryKey, useCreateJobhuntQualification, useDeleteJobhuntQualification,
  useGetJobhuntProfile, useUpdateJobhuntPreferences, useUpdateJobhuntProfile, useUpdateJobhuntQualification,
} from '@workspace/api-client-react';
import type { CareerProfile, CareerQualification, CareerQualificationLevel, CareerQualificationStatus } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { PageHeader, ErrorPanel } from '@/components/app/bits';
import { useToast } from '@/hooks/use-toast';
import { useTitle } from '@/lib/app';
import {
  CAREER_AREAS, DISABILITY_GROUPS, EXAM_LANGUAGES, GENDERS, GOVERNMENT_EMPLOYEE, GOVERNMENT_LEVELS, JOB_TYPES, LANGUAGES, LEVEL_ORDER, LEVELS,
  MARITAL_STATUSES, PLACES, SECTORS, SOCIAL_CATEGORIES, STATES, STATUSES, STUDY_MINUTES, UNION_TERRITORIES, WEST_BENGAL_DISTRICTS,
} from '@/lib/jobhunt-options';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');
const indiaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const THIS_YEAR = Number(indiaToday().slice(0, 4));
function ageOn(dob: string, on = indiaToday()) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [y, m, d] = on.split('-').map(Number);
  return y! - by! - (m! < bm! || (m === bm && d! < bd!) ? 1 : 0);
}
const fmtDate = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
/** Lowest first, the order students think in when choosing a level. */
const LEVEL_PICK_ORDER: CareerQualificationLevel[] = ['below_class10', 'class10', 'class12', 'iti', 'vocational', 'diploma', 'undergraduate', 'engineering', 'postgraduate', 'teaching', 'professional', 'other'];
const selectClass = 'min-h-11 w-full rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

type StepId = 'about' | 'eligibility' | 'qualifications' | 'preferences';
const STEPS: { id: StepId; label: string; icon: typeof UserRound }[] = [
  { id: 'about', label: 'About you', icon: UserRound },
  { id: 'eligibility', label: 'Category and eligibility', icon: ShieldCheck },
  { id: 'qualifications', label: 'Qualifications', icon: GraduationCap },
  { id: 'preferences', label: 'What you want', icon: Target },
];

/** What is still missing in each step, in plain words. */
function checklist(profile: CareerProfile) {
  const about = [
    !profile.dateOfBirth && 'date of birth',
    !profile.nationality && 'nationality',
    !profile.residenceState && 'state where you live',
    !profile.domicileState && 'domicile state',
  ].filter(Boolean) as string[];
  const eligibility = [
    !profile.socialCategory && 'category',
    !profile.gender && 'gender',
    profile.pwbd == null && 'disability',
  ].filter(Boolean) as string[];
  const p = profile.preferences;
  const hasPreference = [p.governmentLevels, p.sectors, p.preferredStates, p.jobTypes, p.careerDomains].some((list) => list.length > 0);
  return {
    about: { done: about.length === 0, note: about.length ? `Add your ${about.join(', ')}` : 'All set' },
    eligibility: { done: eligibility.length === 0, note: eligibility.length ? `Add your ${eligibility.join(', ')}` : 'All set' },
    qualifications: {
      done: profile.qualifications.some((q) => q.status === 'completed'),
      note: profile.qualifications.length
        ? `${profile.qualifications.length} added${profile.qualifications.some((q) => q.status === 'completed') ? '' : ' · none completed yet'}`
        : 'Add what you have studied',
    },
    preferences: { done: hasPreference, note: hasPreference ? 'Saved' : 'Choose what interests you' },
  } satisfies Record<StepId, { done: boolean; note: string }>;
}

function stepFromUrl(): StepId {
  const value = new URLSearchParams(window.location.search).get('step');
  return value === 'eligibility' || value === 'qualifications' || value === 'preferences' ? value : 'about';
}

export function JobHuntProfile({ onboarding = false }: { onboarding?: boolean }) {
  useTitle(onboarding ? 'Set up career profile · JobHunt' : 'Career profile · JobHunt');
  const query = useGetJobhuntProfile();
  const [step, setStepState] = useState<StepId>(stepFromUrl);
  const [dirty, setDirty] = useState<Record<StepId, boolean>>({ about: false, eligibility: false, qualifications: false, preferences: false });
  const markDirty = (id: StepId) => (value: boolean) => setDirty((current) => (current[id] === value ? current : { ...current, [id]: value }));
  const setStep = (id: StepId) => {
    setStepState(id);
    const url = new URL(window.location.href);
    url.searchParams.set('step', id);
    window.history.replaceState(null, '', url);
    document.getElementById('profile-step-heading')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const anyDirty = dirty.about || dirty.eligibility || dirty.preferences;
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  const header = <PageHeader
    kicker={onboarding ? 'JobHunt · First steps' : 'JobHunt · Your details'}
    title={onboarding ? 'Tell us where you are starting' : 'Your career profile'}
    sub="Four short steps. Add only what you know; you can change it at any time. Your details help explain each notice's rules. The recruiting authority makes the final decision."
  />;

  if (query.isLoading) return <Frame>{header}<div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]"><Skeleton className="h-64 rounded-2xl bg-secondary" /><Skeleton className="h-96 rounded-2xl bg-secondary" /></div></Frame>;
  if (query.error || !query.data) return <Frame>{header}<ErrorPanel error={query.error} onRetry={() => query.refetch()} /></Frame>;
  const profile = query.data;
  const status = checklist(profile);
  const index = STEPS.findIndex((s) => s.id === step);

  return <Frame>
    <Link href="/jobhunt" className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline" data-testid="link-back-jobhunt"><ArrowLeft className="h-4 w-4" />JobHunt</Link>
    {header}
    <div className="grid min-w-0 gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
      <ProgressPanel profile={profile} status={status} step={step} dirty={dirty} onStep={setStep} />
      <div className="min-w-0">
        <div hidden={step !== 'about'}><AboutStep profile={profile} onDirty={markDirty('about')} onDone={() => setStep('eligibility')} /></div>
        <div hidden={step !== 'eligibility'}><EligibilityStep profile={profile} onDirty={markDirty('eligibility')} onBack={() => setStep('about')} onDone={() => setStep('qualifications')} /></div>
        <div hidden={step !== 'qualifications'}><QualificationsStep profile={profile} onBack={() => setStep('eligibility')} onDone={() => setStep('preferences')} /></div>
        <div hidden={step !== 'preferences'}><PreferencesStep profile={profile} onboarding={onboarding} onDirty={markDirty('preferences')} onBack={() => setStep('qualifications')} /></div>
        <p className="mt-3 text-center text-xs text-muted-foreground lg:text-left">Step {index + 1} of {STEPS.length}</p>
      </div>
    </div>
  </Frame>;
}

function Frame({ children }: { children: ReactNode }) {
  return <div className="mx-auto min-w-0 max-w-6xl pb-10"><JobHuntNav />{children}</div>;
}

// ---------- Progress and step navigation ----------

function ProgressPanel({ profile, status, step, dirty, onStep }: {
  profile: CareerProfile; status: ReturnType<typeof checklist>; step: StepId; dirty: Record<StepId, boolean>; onStep: (id: StepId) => void;
}) {
  const percent = Math.max(0, Math.min(100, profile.completeness));
  return <aside className="jobhunt-panel min-w-0 p-4 sm:p-5 lg:sticky lg:top-20" aria-label="Profile progress">
    <div className="flex items-end justify-between gap-3">
      <div><p className="text-sm font-semibold text-primary">Profile ready</p><p className="text-xs text-muted-foreground">Better details, better notice matches</p></div>
      <p className="font-display text-3xl font-bold tabular-nums text-primary" data-testid="text-profile-completeness">{percent}%</p>
    </div>
    <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Profile completeness" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-[hsl(var(--ledger))] transition-[width] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
    </div>
    <nav aria-label="Profile steps" className="mt-4">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-1">
        {STEPS.map((s, i) => {
          const active = s.id === step;
          const done = status[s.id].done;
          return <li key={s.id} className="min-w-0">
            <button type="button" onClick={() => onStep(s.id)} aria-current={active ? 'step' : undefined}
              className={`flex h-full min-h-14 w-full min-w-0 flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:flex-row lg:items-start lg:gap-3 lg:px-3 lg:text-left ${active ? 'border-primary bg-primary/5' : 'border-transparent hover:bg-secondary/70'}`}
              data-testid={`button-step-${s.id}`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? 'bg-[hsl(var(--ledger))] text-white' : active ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground'}`} aria-hidden>
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-tight text-foreground sm:text-sm">{s.label}</span>
                <span className="hidden text-xs leading-snug text-muted-foreground lg:block">{status[s.id].note}</span>
                {dirty[s.id] && <span className="mt-0.5 block text-[11px] font-semibold text-accent">Unsaved changes</span>}
                <span className="sr-only">{done ? ' (complete)' : ' (not complete)'}</span>
              </span>
            </button>
          </li>;
        })}
      </ol>
    </nav>
    {profile.categories.length > 0 && <div className="mt-4 hidden border-t border-border pt-3 lg:block">
      <p className="text-xs font-semibold text-primary">Notice categories you can look at</p>
      <ul className="mt-2 space-y-1">{profile.categories.map((c) => <li key={c.code} className="text-xs text-muted-foreground"><span className="font-mono text-[11px] text-foreground">{c.code}</span> · {c.title}</li>)}</ul>
    </div>}
  </aside>;
}

function StepCard({ title, sub, icon, children, footer }: { title: string; sub: string; icon: ReactNode; children: ReactNode; footer: ReactNode }) {
  return <section className="jobhunt-panel min-w-0" aria-labelledby="profile-step-heading">
    <div className="flex items-start gap-3 border-b border-border p-4 sm:p-6">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary" aria-hidden>{icon}</span>
      <div className="min-w-0"><h2 id="profile-step-heading" tabIndex={-1} className="font-display text-xl font-bold text-primary focus:outline-none">{title}</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">{sub}</p></div>
    </div>
    <div className="p-4 sm:p-6">{children}</div>
    <div className="flex flex-col-reverse gap-2 border-t border-border bg-secondary/30 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">{footer}</div>
  </section>;
}

// ---------- Step 1: about you ----------

const aboutSchema = z.object({
  dateOfBirth: z.string().refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= indiaToday()), 'Enter a date in the past.')
    .refine((v) => !v || (ageOn(v) >= 14 && ageOn(v) <= 70), 'Check the year: this would make you younger than 14 or older than 70.'),
  nationality: z.string(),
  residenceState: z.string(),
  district: z.string().max(80, 'Use at most 80 characters.'),
  domicileState: z.string(),
  sameDomicile: z.boolean(),
});
type AboutValues = z.infer<typeof aboutSchema>;
const aboutValues = (p: CareerProfile): AboutValues => ({
  dateOfBirth: p.dateOfBirth?.slice(0, 10) ?? '',
  nationality: p.nationality ?? '',
  residenceState: p.residenceState ?? '',
  district: p.district ?? '',
  domicileState: p.domicileState ?? '',
  sameDomicile: !!p.residenceState && p.residenceState === p.domicileState,
});

function AboutStep({ profile, onDirty, onDone }: { profile: CareerProfile; onDirty: (dirty: boolean) => void; onDone: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const update = useUpdateJobhuntProfile();
  const form = useForm<AboutValues>({ resolver: zodResolver(aboutSchema), defaultValues: aboutValues(profile), mode: 'onTouched' });
  const [dob, residence, same] = useWatch({ control: form.control, name: ['dateOfBirth', 'residenceState', 'sameDomicile'] });
  const { isDirty } = form.formState;
  useEffect(() => onDirty(isDirty), [isDirty, onDirty]);
  useEffect(() => { if (same) form.setValue('domicileState', residence, { shouldDirty: true }); }, [same, residence, form]);
  const age = dob && /^\d{4}-\d{2}-\d{2}$/.test(dob) && dob <= indiaToday() ? ageOn(dob) : null;

  const submit = form.handleSubmit(async (values) => {
    if (!form.formState.isDirty) { onDone(); return; }
    try {
      const saved = await update.mutateAsync({ data: {
        dateOfBirth: values.dateOfBirth || null, nationality: values.nationality || null, residenceState: values.residenceState || null,
        district: values.district.trim() || null, domicileState: (values.sameDomicile ? values.residenceState : values.domicileState) || null,
      } });
      qc.setQueryData(getGetJobhuntProfileQueryKey(), saved);
      void qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() });
      form.reset(aboutValues(saved));
      toast({ title: 'Your details are saved' });
      onDone();
    } catch (e) { toast({ title: 'Could not save your details', description: errMsg(e), variant: 'destructive' }); }
  });

  return <Form {...form}><form onSubmit={submit} noValidate>
    <StepCard title="About you" sub="Used to check age limits and state-specific notices. Date of birth is used only when a notice has an age limit." icon={<UserRound className="h-5 w-5" />}
      footer={<>
        <p className="text-xs text-muted-foreground" aria-live="polite">{isDirty ? 'You have unsaved changes.' : 'Everything here is saved.'}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          {isDirty && <Button type="button" variant="ghost" className="min-h-11" onClick={() => form.reset(aboutValues(profile))} data-testid="button-about-discard">Discard changes</Button>}
          <Button type="submit" className="min-h-11" disabled={update.isPending} data-testid="button-save-career-details">{update.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : <>{isDirty ? 'Save and continue' : 'Continue'}<ArrowRight className="ml-2 h-4 w-4" /></>}</Button>
        </div>
      </>}>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField control={form.control} name="dateOfBirth" render={({ field }) => <FormItem>
          <FormLabel>Date of birth <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
          <FormControl><Input type="date" min="1950-01-01" max={indiaToday()} className="min-h-11" {...field} data-testid="input-career-dateOfBirth" /></FormControl>
          {age !== null && age >= 14 && age <= 70 ? <FormDescription>You are {age} today.</FormDescription> : <FormDescription>As written on your Class 10 certificate.</FormDescription>}
          <FormMessage />
        </FormItem>} />
        <FormField control={form.control} name="nationality" render={({ field }) => <FormItem>
          <FormLabel>Nationality</FormLabel>
          <FormControl><select className={selectClass} {...field} data-testid="input-career-nationality"><option value="">Choose…</option><option value="Indian">Indian</option><option value="Nepali">Nepali</option><option value="Bhutanese">Bhutanese</option><option value="Other">Other</option></select></FormControl>
          <FormDescription>Most government posts are open to Indian citizens; some also to citizens of Nepal or Bhutan.</FormDescription>
          <FormMessage />
        </FormItem>} />
        <FormField control={form.control} name="residenceState" render={({ field }) => <FormItem>
          <FormLabel>State or UT where you live</FormLabel>
          <FormControl><PlaceSelect {...field} testId="input-career-residenceState" /></FormControl>
          <FormMessage />
        </FormItem>} />
        <FormField control={form.control} name="district" render={({ field }) => <FormItem>
          <FormLabel>District <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
          <FormControl><Input className="min-h-11" list={residence === 'West Bengal' ? 'wb-districts' : undefined} autoComplete="address-level2" {...field} data-testid="input-career-district" /></FormControl>
          <datalist id="wb-districts">{WEST_BENGAL_DISTRICTS.map((d) => <option key={d} value={d} />)}</datalist>
          <FormMessage />
        </FormItem>} />
        <div className="space-y-2 sm:col-span-2">
          <FormField control={form.control} name="domicileState" render={({ field }) => <FormItem>
            <FormLabel>Domicile state</FormLabel>
            <FormControl><PlaceSelect {...field} disabled={same} testId="input-career-domicileState" /></FormControl>
            <FormDescription>The state on your domicile or residence certificate. State notices often reserve posts for its domiciles.</FormDescription>
            <FormMessage />
          </FormItem>} />
          <FormField control={form.control} name="sameDomicile" render={({ field }) => <FormItem>
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={field.value} onChange={(e) => field.onChange(e.target.checked)} disabled={!residence} data-testid="check-same-domicile" />
              Same as where I live
            </label>
          </FormItem>} />
        </div>
      </div>
    </StepCard>
  </form></Form>;
}

function PlaceSelect({ testId, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { testId: string }) {
  return <select className={selectClass} {...props} data-testid={testId}>
    <option value="">Choose…</option>
    <optgroup label="States">{STATES.map((p) => <option key={p} value={p}>{p}</option>)}</optgroup>
    <optgroup label="Union Territories">{UNION_TERRITORIES.map((p) => <option key={p} value={p}>{p}</option>)}</optgroup>
  </select>;
}

// ---------- Step 2: category and eligibility ----------

type Eligibility = Pick<CareerProfile, 'gender' | 'maritalStatus' | 'socialCategory' | 'pwbd' | 'disabilities' | 'disabilityPercent' | 'exServiceman' | 'governmentEmployee' | 'languages' | 'experienceYears' | 'experienceAreas'>;
const eligibilityValues = (p: CareerProfile): Eligibility => ({
  gender: p.gender, maritalStatus: p.maritalStatus, socialCategory: p.socialCategory, pwbd: p.pwbd, disabilities: p.disabilities,
  disabilityPercent: p.disabilityPercent, exServiceman: p.exServiceman, governmentEmployee: p.governmentEmployee, languages: p.languages,
  experienceYears: p.experienceYears, experienceAreas: p.experienceAreas,
});
const numberText = (n: number | null | undefined) => (n == null ? '' : String(n));

function EligibilityStep({ profile, onDirty, onBack, onDone }: { profile: CareerProfile; onDirty: (dirty: boolean) => void; onBack: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const update = useUpdateJobhuntProfile();
  const [saved, setSaved] = useState<Eligibility>(() => eligibilityValues(profile));
  const [v, setV] = useState<Eligibility>(saved);
  const [percent, setPercent] = useState(numberText(saved.disabilityPercent));
  const [years, setYears] = useState(numberText(saved.experienceYears));
  const set = <K extends keyof Eligibility>(key: K, value: Eligibility[K]) => setV((c) => ({ ...c, [key]: value }));
  const percentError = v.pwbd && percent && (!/^\d{1,3}$/.test(percent) || Number(percent) > 100) ? 'Enter a whole percentage from 0 to 100.' : '';
  const yearsError = years && (!/^\d{1,2}(\.\d)?$/.test(years) || Number(years) > 50) ? 'Enter years, for example 2 or 2.5, up to 50.' : '';
  const next: Eligibility = {
    ...v,
    disabilities: v.pwbd ? v.disabilities : [],
    disabilityPercent: v.pwbd && percent && !percentError ? Number(percent) : null,
    experienceYears: years && !yearsError ? Number(years) : null,
  };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const lowPercent = v.pwbd && percent && !percentError && Number(percent) < 40;

  const submit = async () => {
    if (percentError || yearsError) return;
    if (!dirty) { onDone(); return; }
    try {
      const result = await update.mutateAsync({ data: next });
      qc.setQueryData(getGetJobhuntProfileQueryKey(), result);
      void qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() });
      const fresh = eligibilityValues(result);
      setSaved(fresh); setV(fresh); setPercent(numberText(fresh.disabilityPercent)); setYears(numberText(fresh.experienceYears));
      toast({ title: 'Your eligibility details are saved', description: 'Notices are now checked against them.' });
      onDone();
    } catch (e) { toast({ title: 'Could not save your details', description: errMsg(e), variant: 'destructive' }); }
  };
  const discard = () => { setV(saved); setPercent(numberText(saved.disabilityPercent)); setYears(numberText(saved.experienceYears)); };

  return <StepCard title="Category and eligibility" sub="Many notices are open only to some categories, to women, to Persons with Benchmark Disabilities (PwBD), or give extra age limits. Answer what applies to you; it is used only to check notices for you."
    icon={<ShieldCheck className="h-5 w-5" />}
    footer={<>
      <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {dirty && <Button type="button" variant="ghost" className="min-h-11" onClick={discard} data-testid="button-eligibility-discard">Discard changes</Button>}
        <Button type="button" className="min-h-11" onClick={submit} disabled={update.isPending || !!percentError || !!yearsError} data-testid="button-save-eligibility">
          {update.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : <>{dirty ? 'Save and continue' : 'Continue'}<ArrowRight className="ml-2 h-4 w-4" /></>}
        </Button>
      </div>
    </>}>
    <div className="space-y-7">
      <SingleChoice title="Category" hint="As on your caste or EWS certificate. For state jobs it counts in the state that issued it; elsewhere you apply as General."
        options={SOCIAL_CATEGORIES} value={v.socialCategory} onChange={(x) => set('socialCategory', x)} id="category" />
      <div className="grid gap-7 md:grid-cols-2">
        <SingleChoice title="Gender" hint="Some posts are only for women or men." options={GENDERS} value={v.gender} onChange={(x) => set('gender', x)} id="gender" />
        <SingleChoice title="Marital status" hint="Some defence and police posts are for unmarried candidates." options={MARITAL_STATUSES} value={v.maritalStatus} onChange={(x) => set('maritalStatus', x)} id="marital" />
      </div>

      <fieldset className="rounded-xl border border-border p-4">
        <legend className="px-1 text-sm font-semibold text-foreground">Person with Benchmark Disability (PwBD)</legend>
        <p className="text-xs leading-5 text-muted-foreground">A disability of 40% or more on a certificate from a medical authority. Some posts are only for PwBD, and each post lists the disability types it suits.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Chip pressed={v.pwbd === false} onClick={() => set('pwbd', v.pwbd === false ? null : false)} testId="chip-pwbd-no">No</Chip>
          <Chip pressed={v.pwbd === true} onClick={() => set('pwbd', v.pwbd === true ? null : true)} testId="chip-pwbd-yes">Yes</Chip>
        </div>
        {v.pwbd && <div className="mt-4 space-y-4">
          <label className="block max-w-xs text-sm font-semibold text-foreground">Disability percentage on your certificate
            <Input value={percent} onChange={(e) => setPercent(e.target.value.trim())} inputMode="numeric" maxLength={3} className="mt-1.5 min-h-11" aria-invalid={!!percentError} placeholder="For example 45" data-testid="input-disability-percent" />
          </label>
          {percentError && <p className="text-sm text-destructive" role="alert">{percentError}</p>}
          {lowPercent && <p className="flex items-start gap-2 text-xs text-muted-foreground"><CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />Below 40% is not a benchmark disability, so PwBD reservation and relaxations do not apply.</p>}
          <div>
            <p className="text-sm font-semibold text-foreground">Type of disability <span className="font-normal text-muted-foreground">(as on your certificate; choose all that apply)</span></p>
            <div className="mt-2 space-y-3">{DISABILITY_GROUPS.map((g) => <div key={g.group}>
              <p className="text-xs font-semibold text-muted-foreground">{g.group}</p>
              <div className="mt-1.5 flex flex-wrap gap-2">{g.items.map(([code, label]) => {
                const on = v.disabilities.includes(code);
                return <Chip key={code} pressed={on} onClick={() => set('disabilities', on ? v.disabilities.filter((c) => c !== code) : [...v.disabilities, code])} testId={`chip-disability-${code}`}>{label} <span className={`font-mono text-[11px] ${on ? 'opacity-80' : 'text-muted-foreground'}`}>{code}</span></Chip>;
              })}</div>
            </div>)}</div>
          </div>
        </div>}
      </fieldset>

      <div className="grid gap-7 md:grid-cols-2">
        <fieldset>
          <legend className="text-sm font-semibold text-foreground">Ex-serviceman</legend>
          <p className="mt-0.5 text-xs text-muted-foreground">Served in the Armed Forces; gives extra age limit in many notices.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Chip pressed={v.exServiceman === false} onClick={() => set('exServiceman', v.exServiceman === false ? null : false)} testId="chip-exserviceman-no">No</Chip>
            <Chip pressed={v.exServiceman === true} onClick={() => set('exServiceman', v.exServiceman === true ? null : true)} testId="chip-exserviceman-yes">Yes</Chip>
          </div>
        </fieldset>
        <SingleChoice title="Government employee now" hint="Serving employees often get extra age limit." options={GOVERNMENT_EMPLOYEE} value={v.governmentEmployee} onChange={(x) => set('governmentEmployee', x)} id="govt" />
      </div>

      <ChipGroup title="Languages you can read and write" options={LANGUAGES} value={v.languages} onChange={(x) => set('languages', x)} id="language" />

      <fieldset>
        <legend className="text-sm font-semibold text-foreground">Work experience</legend>
        <p className="mt-0.5 text-xs text-muted-foreground">Full-time work after your qualification. Senior and specialist posts ask for years of experience in a field.</p>
        <div className="mt-2 grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <label className="text-sm text-foreground">Years
            <Input value={years} onChange={(e) => setYears(e.target.value.trim())} inputMode="decimal" maxLength={4} className="mt-1.5 min-h-11" aria-invalid={!!yearsError} placeholder="0 if none" data-testid="input-experience-years" />
          </label>
          <div className="min-w-0 text-sm text-foreground">In which fields
            <div className="mt-1.5"><SubjectInput value={v.experienceAreas} onChange={(x) => set('experienceAreas', x.slice(0, 8))} label="Add a field of experience" placeholder="For example Teaching, Accounts, Nursing" testId="input-experience-areas" /></div>
          </div>
        </div>
        {yearsError && <p className="mt-1 text-sm text-destructive" role="alert">{yearsError}</p>}
      </fieldset>
      <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />Only you can see these details. Tap a chosen option again to clear it. Keep the certificates ready: notices ask for them when you apply.</p>
    </div>
  </StepCard>;
}

function SingleChoice<T extends string>({ title, hint, options, value, onChange, id }: {
  title: string; hint?: string; options: { value: T; label: string; hint?: string }[]; value: T | null; onChange: (next: T | null) => void; id: string;
}) {
  const chosen = options.find((o) => o.value === value);
  return <fieldset>
    <legend className="text-sm font-semibold text-foreground">{title}</legend>
    {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    <div className="mt-2 flex flex-wrap gap-2">{options.map((o) => <Chip key={o.value} pressed={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)} testId={`chip-${id}-${o.value}`}>{o.label}</Chip>)}</div>
    {chosen?.hint && <p className="mt-1.5 text-xs text-muted-foreground">{chosen.hint}</p>}
  </fieldset>;
}

// ---------- Step 3: qualifications ----------

function QualificationsStep({ profile, onBack, onDone }: { profile: CareerProfile; onBack: () => void; onDone: () => void }) {
  const [editing, setEditing] = useState<CareerQualification | 'new' | null>(null);
  const [removing, setRemoving] = useState<CareerQualification | null>(null);
  const qc = useQueryClient();
  const { toast } = useToast();
  const remove = useDeleteJobhuntQualification();
  const list = useMemo(() => [...profile.qualifications].sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)), [profile.qualifications]);
  const hasLevel = (levels: CareerQualificationLevel[]) => profile.qualifications.some((q) => levels.includes(q.level));
  const suggestions = [!hasLevel(['class10']) && 'Class 10', !hasLevel(['class12', 'iti', 'diploma']) && 'Class 12'].filter(Boolean) as string[];

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await remove.mutateAsync({ id: removing.id });
      await Promise.all([qc.invalidateQueries({ queryKey: getGetJobhuntProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() })]);
      toast({ title: 'Qualification removed' });
    } catch (e) { toast({ title: 'Could not remove the qualification', description: errMsg(e), variant: 'destructive' }); }
    finally { setRemoving(null); }
  };

  return <StepCard title="Qualifications" sub="Add every qualification you have, with its subject or specialisation: many posts need a degree in a particular subject. A higher degree counts as proof of the lower ones it needs (a master's shows a bachelor's)."
    icon={<GraduationCap className="h-5 w-5" />}
    footer={<>
      <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>
      <Button type="button" className="min-h-11" onClick={onDone} data-testid="button-qualifications-continue">Continue<ArrowRight className="ml-2 h-4 w-4" /></Button>
    </>}>
    {list.length ? <ul className="grid gap-3" aria-label="Your qualifications">
      {list.map((q) => <QualificationCard key={q.id} q={q} onEdit={() => setEditing(q)} onRemove={() => setRemoving(q)} />)}
    </ul> : <div className="rounded-xl border border-dashed border-border bg-secondary/40 p-5 text-center" data-testid="text-no-qualifications">
      <GraduationCap className="mx-auto h-8 w-8 text-accent" aria-hidden />
      <p className="mt-2 font-semibold text-primary">No qualifications yet</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Start with your current course, then add Class 12 and Class 10.</p>
    </div>}
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {suggestions.length > 0 && list.length > 0 ? <p className="flex items-start gap-2 text-sm text-muted-foreground"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />Not added yet: {suggestions.join(' and ')}.</p> : <span />}
      <Button type="button" variant={list.length ? 'outline' : 'default'} className="min-h-11" onClick={() => setEditing('new')} disabled={profile.qualifications.length >= 12} data-testid="button-add-qualification"><Plus className="mr-2 h-4 w-4" />Add a qualification</Button>
    </div>
    {profile.categories.length > 0 && <div className="mt-5 rounded-xl bg-secondary/60 p-4 lg:hidden" data-testid="list-career-categories">
      <p className="text-sm font-semibold text-primary">Notice categories you can look at</p>
      <div className="mt-2 flex flex-wrap gap-2">{profile.categories.map((c) => <span key={c.code} className="rounded-full border border-primary/15 bg-card px-3 py-1 text-xs font-semibold text-primary">{c.code} · {c.title}</span>)}</div>
    </div>}
    {editing && <QualificationDialog qualification={editing === 'new' ? null : editing} existing={profile.qualifications} onClose={() => setEditing(null)} />}
    <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove “{removing?.title}”?</AlertDialogTitle>
          <AlertDialogDescription>Notices that need this qualification will no longer match your profile. You can add it again later.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Keep it</AlertDialogCancel>
          <AlertDialogAction className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); void confirmRemove(); }} disabled={remove.isPending} data-testid="button-confirm-remove-qualification">{remove.isPending ? 'Removing…' : 'Remove'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </StepCard>;
}

const STATUS_TONE: Record<CareerQualificationStatus, string> = {
  completed: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]',
  pursuing: 'bg-primary/10 text-primary',
  awaiting_results: 'bg-[hsl(var(--turmeric))]/15 text-foreground',
  discontinued: 'bg-secondary text-muted-foreground',
};

function QualificationCard({ q, onEdit, onRemove }: { q: CareerQualification; onEdit: () => void; onRemove: () => void }) {
  const marks = q.percentage != null ? `${q.percentage}%` : q.cgpa != null ? `CGPA ${q.cgpa}${q.cgpaScale ? ` / ${q.cgpaScale}` : ''}` : null;
  const when = q.status === 'completed' ? (q.passingYear ? `Passed ${q.passingYear}` : null)
    : q.status === 'pursuing' ? (q.expectedCompletionDate ? `Expected ${fmtDate(q.expectedCompletionDate)}` : null)
    : q.status === 'awaiting_results' ? (q.passingYear ? `Exam ${q.passingYear}` : null) : null;
  return <li className="min-w-0 rounded-xl border border-border bg-card p-4" data-testid={`row-qualification-${q.id}`}>
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold text-primary">{LEVELS[q.level].label}</span>
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONE[q.status]}`}>{STATUSES[q.status].label}</span>
          {q.recognized === false && <span className="rounded-md bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">Not recognised</span>}
        </div>
        <p className="mt-2 break-words font-semibold text-foreground">{q.title}{q.specialisation ? <span className="font-normal text-muted-foreground"> · {q.specialisation}</span> : null}</p>
        <p className="mt-0.5 break-words text-sm text-muted-foreground">{[q.institution, q.boardUniversity].filter(Boolean).join(' · ') || 'Institution not added'}</p>
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {when && <span>{when}</span>}{marks && <span>{marks}</span>}{q.stream && <span>{q.stream}</span>}
          {q.recognized === null && <span>Recognition not confirmed</span>}
        </p>
        {q.subjects.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Subjects">{q.subjects.map((s) => <li key={s} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-foreground">{s}</li>)}</ul>}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button type="button" variant="outline" className="min-h-10 flex-1 sm:flex-none" onClick={onEdit} data-testid={`button-edit-qualification-${q.id}`}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
        <Button type="button" variant="ghost" className="min-h-10 min-w-10" onClick={onRemove} aria-label={`Remove ${q.title}`} data-testid={`button-delete-qualification-${q.id}`}><Trash2 className="h-4 w-4" /></Button>
      </div>
    </div>
  </li>;
}

const decimal = (label: string, min: number, max: number) => z.string().trim().refine((v) => !v || (/^\d+(\.\d+)?$/.test(v) && Number(v) >= min && Number(v) <= max), `Enter ${label} between ${min} and ${max}.`);
const qualificationSchema = z.object({
  level: z.enum(Object.keys(LEVELS) as [CareerQualificationLevel, ...CareerQualificationLevel[]]),
  title: z.string().trim().min(2, 'Add the name of the qualification.').max(120, 'Use at most 120 characters.'),
  boardUniversity: z.string().trim().max(160, 'Use at most 160 characters.'),
  institution: z.string().trim().max(160, 'Use at most 160 characters.'),
  stream: z.string().trim().max(80, 'Use at most 80 characters.'),
  specialisation: z.string().trim().max(120, 'Use at most 120 characters.'),
  status: z.enum(Object.keys(STATUSES) as [CareerQualificationStatus, ...CareerQualificationStatus[]]),
  passingYear: z.string().trim(),
  expectedCompletionDate: z.string(),
  marksType: z.enum(['percentage', 'cgpa', 'none']),
  percentage: decimal('a percentage', 0, 100),
  cgpa: decimal('a CGPA', 0, 100),
  cgpaScale: decimal('a scale', 1, 100),
  subjects: z.array(z.string()).max(20, 'Add at most 20 subjects.'),
  recognized: z.enum(['yes', 'no', 'unsure']),
}).superRefine((v, ctx) => {
  const year = Number(v.passingYear);
  if (v.passingYear && (!/^\d{4}$/.test(v.passingYear) || year < 1950 || year > THIS_YEAR + 6)) ctx.addIssue({ code: 'custom', path: ['passingYear'], message: `Enter a year between 1950 and ${THIS_YEAR + 6}.` });
  else if (v.status === 'completed' && !v.passingYear) ctx.addIssue({ code: 'custom', path: ['passingYear'], message: 'Add the year you passed.' });
  else if (v.status === 'completed' && year > THIS_YEAR) ctx.addIssue({ code: 'custom', path: ['passingYear'], message: 'A completed qualification cannot be passed in a future year.' });
  if (v.status === 'pursuing' && !v.expectedCompletionDate) ctx.addIssue({ code: 'custom', path: ['expectedCompletionDate'], message: 'Add when you expect to finish.' });
  if (v.marksType === 'percentage' && !v.percentage) ctx.addIssue({ code: 'custom', path: ['percentage'], message: 'Add your percentage, or choose "Not known".' });
  if (v.marksType === 'cgpa') {
    if (!v.cgpa) ctx.addIssue({ code: 'custom', path: ['cgpa'], message: 'Add your CGPA, or choose "Not known".' });
    if (!v.cgpaScale) ctx.addIssue({ code: 'custom', path: ['cgpaScale'], message: 'Add the scale, for example 10.' });
    else if (v.cgpa && Number(v.cgpa) > Number(v.cgpaScale)) ctx.addIssue({ code: 'custom', path: ['cgpa'], message: 'Your CGPA cannot be higher than the scale.' });
  }
});
type QualificationValues = z.infer<typeof qualificationSchema>;

function qualificationValues(q: CareerQualification | null): QualificationValues {
  return {
    level: q?.level ?? 'undergraduate',
    title: q?.title ?? '',
    boardUniversity: q?.boardUniversity ?? '',
    institution: q?.institution ?? '',
    stream: q?.stream ?? '',
    specialisation: q?.specialisation ?? '',
    status: q?.status ?? 'pursuing',
    passingYear: q?.passingYear?.toString() ?? '',
    expectedCompletionDate: q?.expectedCompletionDate?.slice(0, 10) ?? '',
    marksType: q?.percentage != null ? 'percentage' : q?.cgpa != null ? 'cgpa' : 'none',
    percentage: q?.percentage?.toString() ?? '',
    cgpa: q?.cgpa?.toString() ?? '',
    cgpaScale: q?.cgpaScale?.toString() ?? (q ? '' : '10'),
    subjects: q?.subjects ?? [],
    recognized: q?.recognized === true ? 'yes' : q?.recognized === false ? 'no' : 'unsure',
  };
}

function QualificationDialog({ qualification, existing, onClose }: { qualification: CareerQualification | null; existing: CareerQualification[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateJobhuntQualification();
  const update = useUpdateJobhuntQualification();
  const [serverError, setServerError] = useState('');
  const form = useForm<QualificationValues>({ resolver: zodResolver(qualificationSchema), defaultValues: qualificationValues(qualification), mode: 'onTouched' });
  const [level, status, marksType] = useWatch({ control: form.control, name: ['level', 'status', 'marksType'] });
  const info = LEVELS[level];
  const pending = create.isPending || update.isPending;
  const school = level === 'class10' || level === 'class12' || level === 'below_class10';

  const submit = form.handleSubmit(async (v) => {
    setServerError('');
    const duplicate = existing.find((q) => q.id !== qualification?.id && q.level === v.level && q.title.trim().toLowerCase() === v.title.trim().toLowerCase());
    if (duplicate) { form.setError('title', { message: 'You already added this qualification. Edit that one instead.' }); return; }
    const data = {
      level: v.level, title: v.title.trim(), boardUniversity: v.boardUniversity.trim() || null, institution: v.institution.trim() || null,
      stream: v.stream.trim() || null, specialisation: v.specialisation.trim() || null, status: v.status,
      passingYear: v.status !== 'pursuing' && v.status !== 'discontinued' && v.passingYear ? Number(v.passingYear) : null,
      expectedCompletionDate: v.status === 'pursuing' || v.status === 'awaiting_results' ? v.expectedCompletionDate || null : null,
      percentage: v.marksType === 'percentage' && v.percentage ? Number(v.percentage) : null,
      cgpa: v.marksType === 'cgpa' && v.cgpa ? Number(v.cgpa) : null,
      cgpaScale: v.marksType === 'cgpa' && v.cgpaScale ? Number(v.cgpaScale) : null,
      subjects: v.subjects, recognized: v.recognized === 'yes' ? true : v.recognized === 'no' ? false : null,
    };
    try {
      if (qualification) await update.mutateAsync({ id: qualification.id, data });
      else await create.mutateAsync({ data });
      await Promise.all([qc.invalidateQueries({ queryKey: getGetJobhuntProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() })]);
      toast({ title: qualification ? 'Qualification updated' : 'Qualification added' });
      onClose();
    } catch (e) { setServerError(errMsg(e)); }
  });

  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
      <DialogHeader className="border-b border-border p-5 text-left">
        <DialogTitle>{qualification ? 'Edit qualification' : 'Add a qualification'}</DialogTitle>
        <DialogDescription>Write it as it appears on your certificate or marksheet.</DialogDescription>
      </DialogHeader>
      <Form {...form}><form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold text-primary">The qualification</legend>
            <FormField control={form.control} name="level" render={({ field }) => <FormItem>
              <FormLabel>Level</FormLabel>
              <FormControl><select className={selectClass} {...field} data-testid="select-qualification-level">{LEVEL_PICK_ORDER.map((l) => <option key={l} value={l}>{LEVELS[l].label}</option>)}</select></FormControl>
              <FormDescription>{info.hint}</FormDescription>
              <FormMessage />
            </FormItem>} />
            <FormField control={form.control} name="title" render={({ field }) => <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl><Input className="min-h-11" list="qualification-examples" placeholder={info.examples[0] ? `For example, ${info.examples[0]}` : ''} {...field} data-testid="input-qualification-title" /></FormControl>
              <datalist id="qualification-examples">{info.examples.map((e) => <option key={e} value={e} />)}</datalist>
              <FormMessage />
            </FormItem>} />
            <FormField control={form.control} name="boardUniversity" render={({ field }) => <FormItem>
              <FormLabel>{info.hasBoard === 'board' ? 'Board' : info.hasBoard === 'university' ? 'University' : 'Awarding body'} <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
              <FormControl><Input className="min-h-11" placeholder={info.hasBoard === 'board' ? 'For example, WBBSE or WBCHSE' : info.hasBoard === 'university' ? 'For example, University of Calcutta' : ''} {...field} data-testid="input-qualification-board" /></FormControl>
              <FormMessage />
            </FormItem>} />
            <FormField control={form.control} name="institution" render={({ field }) => <FormItem>
              <FormLabel>{school ? 'School' : 'College or institute'} <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
              <FormControl><Input className="min-h-11" {...field} data-testid="input-qualification-institution" /></FormControl>
              <FormMessage />
            </FormItem>} />
            {level !== 'class10' && level !== 'below_class10' && <>
              <FormField control={form.control} name="stream" render={({ field }) => <FormItem>
                <FormLabel>Stream <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                <FormControl><Input className="min-h-11" placeholder="Arts, Science, Commerce…" {...field} data-testid="input-qualification-stream" /></FormControl>
                <FormMessage />
              </FormItem>} />
              <FormField control={form.control} name="specialisation" render={({ field }) => <FormItem>
                <FormLabel>Main subject or specialisation <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                <FormControl><Input className="min-h-11" placeholder="For example, History (Honours)" {...field} data-testid="input-qualification-specialisation" /></FormControl>
                <FormMessage />
              </FormItem>} />
            </>}
          </fieldset>

          <FormField control={form.control} name="status" render={({ field }) => <FormItem>
            <FormLabel className="text-sm font-semibold text-primary">Where you are with it</FormLabel>
            <FormControl>
              <RadioGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-2" data-testid="select-qualification-status">
                {(Object.keys(STATUSES) as CareerQualificationStatus[]).map((s) => <label key={s} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${field.value === s ? 'border-primary bg-primary/5' : 'border-border hover:bg-secondary/60'}`}>
                  <RadioGroupItem value={s} className="mt-0.5" data-testid={`radio-status-${s}`} />
                  <span><span className="block text-sm font-semibold">{STATUSES[s].label}</span><span className="block text-xs text-muted-foreground">{STATUSES[s].hint}</span></span>
                </label>)}
              </RadioGroup>
            </FormControl>
            <FormMessage />
          </FormItem>} />

          {(status === 'completed' || status === 'awaiting_results' || status === 'pursuing') && <div className="grid gap-4 sm:grid-cols-2">
            {(status === 'completed' || status === 'awaiting_results') && <FormField control={form.control} name="passingYear" render={({ field }) => <FormItem>
              <FormLabel>{status === 'completed' ? 'Year you passed' : 'Year of the final exam'}{status === 'awaiting_results' && <span className="font-normal text-muted-foreground"> (optional)</span>}</FormLabel>
              <FormControl><Input className="min-h-11" inputMode="numeric" maxLength={4} placeholder={`For example, ${THIS_YEAR - 1}`} {...field} data-testid="input-qualification-year" /></FormControl>
              <FormMessage />
            </FormItem>} />}
            {(status === 'pursuing' || status === 'awaiting_results') && <FormField control={form.control} name="expectedCompletionDate" render={({ field }) => <FormItem>
              <FormLabel>{status === 'pursuing' ? 'Expected to finish' : 'Result expected by'}{status === 'awaiting_results' && <span className="font-normal text-muted-foreground"> (optional)</span>}</FormLabel>
              <FormControl><Input type="date" className="min-h-11" min="2000-01-01" {...field} data-testid="input-qualification-expected-date" /></FormControl>
              <FormDescription>Some notices accept final-year students who finish before a set date.</FormDescription>
              <FormMessage />
            </FormItem>} />}
          </div>}

          {status !== 'discontinued' && <fieldset>
            <legend className="mb-2 text-sm font-semibold text-primary">Marks <span className="font-normal text-muted-foreground">(optional, but some notices set a minimum)</span></legend>
            <FormField control={form.control} name="marksType" render={({ field }) => <div role="radiogroup" aria-label="How your marks are given" className="inline-flex rounded-lg border border-border bg-secondary/50 p-1">
              {([['percentage', 'Percentage'], ['cgpa', 'CGPA'], ['none', 'Not known']] as const).map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={field.value === value} onClick={() => field.onChange(value)}
                className={`min-h-9 rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${field.value === value ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`} data-testid={`button-marks-${value}`}>{label}</button>)}
            </div>} />
            {marksType === 'percentage' && <div className="mt-3 max-w-[12rem]"><FormField control={form.control} name="percentage" render={({ field }) => <FormItem>
              <FormLabel>Percentage</FormLabel>
              <FormControl><div className="relative"><Input className="min-h-11 pr-8" inputMode="decimal" {...field} data-testid="input-qualification-percentage" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span></div></FormControl>
              <FormMessage />
            </FormItem>} /></div>}
            {marksType === 'cgpa' && <div className="mt-3 grid max-w-sm grid-cols-2 gap-3">
              <FormField control={form.control} name="cgpa" render={({ field }) => <FormItem><FormLabel>CGPA</FormLabel><FormControl><Input className="min-h-11" inputMode="decimal" {...field} data-testid="input-qualification-cgpa" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="cgpaScale" render={({ field }) => <FormItem><FormLabel>Out of</FormLabel><FormControl><Input className="min-h-11" inputMode="decimal" {...field} data-testid="input-qualification-cgpa-scale" /></FormControl><FormMessage /></FormItem>} />
            </div>}
          </fieldset>}

          <FormField control={form.control} name="subjects" render={({ field }) => <FormItem>
            <FormLabel className="text-sm font-semibold text-primary">Subjects <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
            <FormControl><SubjectInput value={field.value} onChange={field.onChange} /></FormControl>
            <FormDescription>Some posts ask for particular subjects, such as Mathematics in Class 12.</FormDescription>
            <FormMessage />
          </FormItem>} />

          <FormField control={form.control} name="recognized" render={({ field }) => <FormItem>
            <FormLabel className="text-sm font-semibold text-primary">Is it from a recognised board, university or institute?</FormLabel>
            <FormControl>
              <RadioGroup value={field.value} onValueChange={field.onChange} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap" data-testid="select-qualification-recognition">
                {([['yes', 'Yes'], ['unsure', 'I am not sure'], ['no', 'No']] as const).map(([value, label]) => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"><RadioGroupItem value={value} />{label}</label>)}
              </RadioGroup>
            </FormControl>
            <FormDescription>Your own answer, not a document check. Government notices accept only recognised qualifications.</FormDescription>
          </FormItem>} />
        </div>
        <DialogFooter className="gap-2 border-t border-border bg-secondary/30 p-4 sm:items-center">
          {serverError && <p role="alert" className="mr-auto flex items-start gap-2 text-sm text-destructive"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{serverError}</p>}
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" className="min-h-11" disabled={pending} data-testid="button-save-qualification">{pending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : qualification ? 'Save changes' : 'Add qualification'}</Button>
        </DialogFooter>
      </form></Form>
    </DialogContent>
  </Dialog>;
}

function SubjectInput({ value, onChange, label = 'Add a subject', placeholder = 'Type a subject and press Enter', testId = 'input-qualification-subjects' }: {
  value: string[]; onChange: (next: string[]) => void; label?: string; placeholder?: string; testId?: string;
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const parts = raw.split(',').map((s) => s.trim().slice(0, 60)).filter(Boolean);
    const next = [...value];
    for (const p of parts) if (!next.some((s) => s.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next.slice(0, 20));
    setDraft('');
  };
  return <div className="rounded-md border border-input bg-card p-2 focus-within:ring-2 focus-within:ring-ring">
    {value.length > 0 && <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Added">{value.map((s) => <li key={s} className="flex items-center gap-1 rounded-full bg-secondary py-0.5 pl-2.5 pr-1 text-xs">
      {s}<button type="button" className="grid h-6 w-6 place-items-center rounded-full hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onChange(value.filter((x) => x !== s))} aria-label={`Remove ${s}`}><X className="h-3 w-3" /></button>
    </li>)}</ul>}
    <div className="flex gap-2">
      <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft); } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)); }}
        onBlur={() => draft.trim() && add(draft)} className="min-h-9 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none" placeholder={value.length ? 'Add another' : placeholder} aria-label={label} data-testid={testId} />
      <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => add(draft)} disabled={!draft.trim()}>Add</Button>
    </div>
  </div>;
}

// ---------- Step 4: what you want ----------

type Preferences = CareerProfile['preferences'];
const samePreferences = (a: Preferences, b: Preferences) => JSON.stringify(a) === JSON.stringify(b);

function PreferencesStep({ profile, onboarding, onDirty, onBack }: { profile: CareerProfile; onboarding: boolean; onDirty: (dirty: boolean) => void; onBack: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const save = useUpdateJobhuntPreferences();
  const [saved, setSaved] = useState<Preferences>(profile.preferences);
  const [prefs, setPrefs] = useState<Preferences>(profile.preferences);
  const [customMinutes, setCustomMinutes] = useState(() => (profile.preferences.dailyStudyMinutes != null && !STUDY_MINUTES.includes(profile.preferences.dailyStudyMinutes) ? String(profile.preferences.dailyStudyMinutes) : ''));
  const dirty = !samePreferences(prefs, saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setPrefs((current) => ({ ...current, [key]: value }));
  const minutesError = customMinutes && (!/^\d+$/.test(customMinutes) || Number(customMinutes) > 720) ? 'Enter whole minutes, up to 720.' : '';

  const submit = async () => {
    if (minutesError) return;
    if (!dirty) { if (onboarding) navigate('/jobhunt'); return; }
    try {
      const result = await save.mutateAsync({ data: prefs });
      const next = { ...prefs, ...result };
      setSaved(next); setPrefs(next);
      await Promise.all([qc.invalidateQueries({ queryKey: getGetJobhuntProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() })]);
      toast({ title: 'Preferences saved', description: 'Recommendations now follow your choices.' });
      if (onboarding) navigate('/jobhunt');
    } catch (e) { toast({ title: 'Could not save preferences', description: errMsg(e), variant: 'destructive' }); }
  };

  return <StepCard title="What you want" sub="Choose any that fit. These order your recommendations; they never hide a notice from search."
    icon={<Target className="h-5 w-5" />}
    footer={<>
      <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {dirty && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setPrefs(saved)} data-testid="button-preferences-discard">Discard changes</Button>}
        <Button type="button" className="min-h-11" onClick={submit} disabled={save.isPending || !!minutesError} data-testid="button-save-preferences">
          {save.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : onboarding ? <>Save and finish<Check className="ml-2 h-4 w-4" /></> : dirty ? 'Save preferences' : <><Check className="mr-2 h-4 w-4" />Saved</>}
        </Button>
      </div>
    </>}>
    <div className="space-y-7">
      <ChipGroup title="Government level" options={GOVERNMENT_LEVELS} value={prefs.governmentLevels} onChange={(v) => set('governmentLevels', v)} id="government-level" />
      <ChipGroup title="Sectors" options={SECTORS} value={prefs.sectors} onChange={(v) => set('sectors', v)} id="sector" />
      <StatePicker value={prefs.preferredStates} onChange={(v) => set('preferredStates', v)} home={profile.domicileState ?? profile.residenceState ?? null} />
      <ChipGroup title="Kind of job" options={JOB_TYPES} value={prefs.jobTypes} onChange={(v) => set('jobTypes', v)} id="job-type" />
      <ChipGroup title="Areas of work that interest you" options={CAREER_AREAS} value={prefs.careerDomains} onChange={(v) => set('careerDomains', v)} id="career-area" />
      <ChipGroup title="Languages you can take an exam in" options={EXAM_LANGUAGES} value={prefs.examLanguages} onChange={(v) => set('examLanguages', v)} id="exam-language" />
      <fieldset>
        <legend className="text-sm font-semibold text-foreground">Time you can study each day</legend>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {STUDY_MINUTES.map((m) => <Chip key={m} pressed={prefs.dailyStudyMinutes === m && !customMinutes} onClick={() => { setCustomMinutes(''); set('dailyStudyMinutes', prefs.dailyStudyMinutes === m ? null : m); }} testId={`chip-study-${m}`}>{m < 60 ? `${m} min` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`}</Chip>)}
          <label className="flex items-center gap-2 text-sm text-muted-foreground">or
            <Input value={customMinutes} inputMode="numeric" maxLength={3} className="h-11 w-20" aria-label="Minutes each day" aria-invalid={!!minutesError} placeholder="min"
              onChange={(e) => { const raw = e.target.value.trim(); setCustomMinutes(raw); set('dailyStudyMinutes', raw && /^\d+$/.test(raw) && Number(raw) <= 720 ? Number(raw) : raw ? prefs.dailyStudyMinutes : null); }} data-testid="input-study-minutes" />
            minutes</label>
        </div>
        {minutesError && <p className="mt-1 text-sm text-destructive" role="alert">{minutesError}</p>}
      </fieldset>
      <div className="flex min-w-0 items-start justify-between gap-4 rounded-xl border border-border p-4">
        <div className="flex min-w-0 gap-3"><BellRing className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0"><label htmlFor="jobhunt-reminders" className="text-sm font-semibold text-foreground">Remind me about deadlines</label>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">A notification 3 days before a notice you saved or track closes, and on the day a saved notice opens. Not sent once you mark it as applied.</p></div></div>
        <Switch id="jobhunt-reminders" checked={prefs.notificationsEnabled} onCheckedChange={(v) => set('notificationsEnabled', v)} className="mt-0.5 shrink-0" data-testid="switch-job-notifications" />
      </div>
      <div className="flex min-w-0 items-start justify-between gap-4 rounded-xl border border-border p-4">
        <div className="flex min-w-0 gap-3"><Mail className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0"><label htmlFor="jobhunt-digest" className="text-sm font-semibold text-foreground">Weekly email</label>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">On Mondays, an email to {profile.email || 'your account email'} listing notices you saved or track that open or close in the next 7 days. Only sent when there is something to list.</p></div></div>
        <Switch id="jobhunt-digest" checked={prefs.weeklyDigestEmail} onCheckedChange={(v) => set('weeklyDigestEmail', v)} className="mt-0.5 shrink-0" data-testid="switch-job-digest-email" />
      </div>
      <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />Notices are read by AI from official sources and matched against your profile. Always check the full official notice before you apply.</p>
    </div>
  </StepCard>;
}

function Chip({ pressed, onClick, children, testId }: { pressed: boolean; onClick: () => void; children: ReactNode; testId?: string }) {
  return <button type="button" aria-pressed={pressed} onClick={onClick} data-testid={testId}
    className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${pressed ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/60'}`}>
    {pressed && <Check className="h-3.5 w-3.5" aria-hidden />}{children}
  </button>;
}

function ChipGroup({ title, options, value, onChange, id }: { title: string; options: string[]; value: string[]; onChange: (next: string[]) => void; id: string }) {
  // Keep any saved value that is no longer offered, so saving never silently drops it.
  const all = [...options, ...value.filter((v) => !options.includes(v))];
  return <fieldset>
    <legend className="text-sm font-semibold text-foreground">{title}{value.length > 0 && <span className="ml-2 font-normal text-muted-foreground">{value.length} chosen</span>}</legend>
    <div className="mt-2 flex flex-wrap gap-2">{all.map((o) => <Chip key={o} pressed={value.includes(o)} onClick={() => onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o])} testId={`check-${id}-${o.toLowerCase().replaceAll(' ', '-')}`}>{o}</Chip>)}</div>
  </fieldset>;
}

function StatePicker({ value, onChange, home }: { value: string[]; onChange: (next: string[]) => void; home: string | null }) {
  const [adding, setAdding] = useState('');
  const left = PLACES.filter((p) => !value.includes(p));
  return <fieldset>
    <legend className="text-sm font-semibold text-foreground">States for state-level jobs</legend>
    <p className="mt-0.5 text-xs text-muted-foreground">Leave empty to see every state. Central jobs always show.</p>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {value.map((s) => <span key={s} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-primary bg-primary pl-3.5 pr-1 text-sm text-primary-foreground"><MapPin className="h-3.5 w-3.5" aria-hidden />{s}
        <button type="button" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onChange(value.filter((v) => v !== s))} aria-label={`Remove ${s}`}><X className="h-3.5 w-3.5" /></button></span>)}
      {home && !value.includes(home) && <Chip pressed={false} onClick={() => onChange([...value, home])} testId="chip-home-state"><Plus className="h-3.5 w-3.5" aria-hidden />{home}</Chip>}
      <select value={adding} onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); setAdding(''); }} className={`${selectClass} w-auto min-w-[11rem] rounded-full`} aria-label="Add a state or Union Territory" data-testid="select-add-preferred-state">
        <option value="">Add a state…</option>
        {left.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
    </div>
  </fieldset>;
}
