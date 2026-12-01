import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, Check, ExternalLink, FileCheck2, GraduationCap, Search, ShieldCheck, Trash2 } from 'lucide-react';
import {
  getGetJobhuntExamQueryKey, getGetJobhuntJobQueryKey, getGetJobhuntProfileQueryKey,
  getListJobhuntApplicationsQueryKey, getListJobhuntExamsQueryKey, getListJobhuntJobsQueryKey,
  getListJobhuntSavedJobsQueryKey, useCreateJobhuntApplication, useCreateJobhuntQualification,
  useDeleteJobhuntApplication, useDeleteJobhuntQualification, useGetJobhuntExam, useGetJobhuntJob,
  useGetJobhuntProfile, useListJobhuntApplications, useListJobhuntExams, useListJobhuntJobs,
  useListJobhuntSavedJobs, useRemoveJobhuntSavedJob, useSaveJobhuntJob, useUpdateJobhuntApplication,
  useUpdateJobhuntPreferences, useUpdateJobhuntProfile, useUpdateJobhuntQualification,
} from '@workspace/api-client-react';
import type { CareerApplication, CareerExamSummary, CareerJob, CareerQualification, CareerQualificationLevel, CareerQualificationStatus } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, ErrorPanel } from '@/components/app/bits';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import { useTitle } from '@/lib/app';

const jobParams = { page: 1 };
const examParams = {};
const indiaStates = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
];
const qualificationLevels: CareerQualificationLevel[] = ['below_class10','class10','class12','iti','vocational','diploma','undergraduate','engineering','postgraduate','teaching','professional','other'];
const qualificationStatuses: CareerQualificationStatus[] = ['completed','pursuing','awaiting_results','discontinued'];
const applicationStatuses = ['interested','planning','started','applied','admit_card_available','exam_completed','result_awaited','shortlisted','selected','not_selected','withdrawn'] as const;
const labelFor = (value: string) => value.replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase());
const lifecycleLabel = (value: CareerJob['lifecycle']) => ({
  upcoming: 'Opening soon',
  open: 'Applications open',
  closed: 'Applications closed',
  exam_announced: 'Exam or selection update',
  completed: 'Result or process completed',
  cancelled: 'Cancelled',
  archived: 'Archived',
  unknown: 'Dates not confirmed',
}[value] ?? 'Dates not confirmed');
const dateFor = (date?: string | null) => date ? new Date(date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : 'Not stated';
const textOr = (value?: string | null) => value || 'Not stated';

function PageFrame({children}:{children:ReactNode}) {
  return <div className="mx-auto min-w-0 max-w-6xl pb-8">{children}</div>;
}
function LoadingRows({count=3}:{count?:number}) {
  return <div className="space-y-3" aria-label="Loading"><Skeleton className="h-10 w-52 bg-secondary"/>{Array.from({length:count},(_,i)=><Skeleton key={i} className="h-32 rounded-2xl bg-secondary"/>)}</div>;
}
function EmptyNotice({title,body,href,action}:{title:string;body:string;href?:string;action?:string}) {
  return <div className="jobhunt-panel relative overflow-hidden p-7 sm:p-10" data-testid="status-catalogue-empty">
    <div className="absolute right-5 top-5 hidden text-accent/60 sm:block"><FileCheck2 className="h-12 w-12"/></div>
    <p className="font-mono text-xs uppercase tracking-[.15em] text-accent">{href&&action?'A clear next step':'Catalogue status'}</p>
    <h2 className="mt-2 max-w-xl font-display text-2xl font-bold text-primary">{title}</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{body}</p>
    {href&&action&&<Button asChild className="mt-5 min-h-11"><Link href={href} data-testid="link-empty-next">{action}<ArrowRight className="ml-2 h-4 w-4"/></Link></Button>}
  </div>;
}
function JobCard({job,onSave,saving=false}:{job:CareerJob;onSave?:()=>void;saving?:boolean}) {
  const checkedAt=job.sourceLastCheckedAt||job.lastVerifiedAt;
  return <article className="jobhunt-panel min-w-0 p-4 sm:p-6" data-testid={`card-job-${job.id}`}>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
         <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">{job.authority} · {job.governmentLevel}</p>
        <h3 className="mt-1 break-words font-display text-xl font-bold text-primary">{job.title}</h3>
        <p className="mt-1 break-words text-sm text-muted-foreground">{job.department || job.sector} · {job.state || 'All India'}</p>
      </div>
       <div className="flex max-w-full flex-wrap gap-2 sm:justify-end"><span className={`flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${job.verificationState==='verified'?'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]':'bg-accent/10 text-primary'}`} data-testid={`status-job-verification-${job.id}`}>{job.verificationState==='verified'?<><ShieldCheck className="h-4 w-4"/>Reviewed catalogue</>:<>Indexed · review pending</>}</span><span className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground" data-testid={`status-job-lifecycle-${job.id}`}>{lifecycleLabel(job.lifecycle)}</span></div>
    </div>
    <div className="mt-4 rounded-lg border border-border/80 bg-secondary/45 px-3 py-2.5 text-xs leading-5 text-muted-foreground" data-testid={`text-job-source-attribution-${job.id}`}>
      <p><strong className="text-primary">{job.sourceOrigin==='official_portal'?'Discovered from an official portal':'Added to the manual catalogue'}</strong>{checkedAt?` · Last checked ${dateFor(checkedAt)}`:' · Check date not stated'}</p>
      {job.verificationState==='indexed'&&<p className="mt-1 font-semibold text-primary">Indexed listing: check the full official notice for dates, eligibility and application instructions. Extracted details are not independently verified.</p>}
    </div>
    <div className="mt-5 grid gap-3 border-t pt-4 text-sm sm:grid-cols-3">
       <div className="min-w-0"><span className="text-muted-foreground">{job.lifecycle==='upcoming'?'Opens':'Last date'}</span><p className="break-words font-semibold">{dateFor(job.lifecycle==='upcoming'?job.openDate:job.closeDate)}</p></div>
       <div className="min-w-0"><span className="text-muted-foreground">Qualification</span><p className="break-words font-semibold">{job.qualificationSummary || 'See notice'}</p></div>
       <div className="min-w-0"><span className="text-muted-foreground">Eligibility check</span><p className="break-words font-semibold">{labelFor(job.eligibility.status)}</p></div>
    </div>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <Button asChild className="min-h-11"><Link href={`/jobhunt/jobs/${job.id}`} data-testid={`link-job-details-${job.id}`}>Read notice summary<ArrowRight className="ml-2 h-4 w-4"/></Link></Button>
      <Button asChild variant="outline" className="min-h-11"><a href={job.officialNoticeUrl} target="_blank" rel="noreferrer" data-testid={`link-job-official-notice-${job.id}`}>Full official notice<ExternalLink className="ml-2 h-4 w-4"/></a></Button>
      {onSave && <Button variant="outline" className="min-h-11" onClick={onSave} disabled={saving} data-testid={`button-save-job-${job.id}`}><Bookmark className="mr-2 h-4 w-4"/>{saving?'Saving…':job.saved?'Saved':'Save'}</Button>}
    </div>
  </article>;
}
function JobsList({jobs,onSave}:{jobs:CareerJob[];onSave?:(job:CareerJob)=>void}) {
  const [pending,setPending]=useState<string|null>(null);
  const save=useSaveJobhuntJob();
  const remove=useRemoveJobhuntSavedJob();
  const client=useQueryClient();
  const {toast}=useToast();
  const toggle=async(job:CareerJob)=>{
    setPending(job.id);
    try {
      if(job.saved) await remove.mutateAsync({jobId:job.id}); else await save.mutateAsync({jobId:job.id});
      await Promise.all([
        client.invalidateQueries({queryKey:getListJobhuntSavedJobsQueryKey()}),
        client.invalidateQueries({queryKey:getListJobhuntJobsQueryKey(jobParams)}),
      ]);
      toast({title:job.saved?'Removed from saved':'Saved for later'});
    } catch(e) { toast({title:'Could not update saved jobs',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'}); }
    finally {setPending(null);}
  };
  if(!jobs.length) return <EmptyNotice title="No official notices match this view yet" body="Try another keyword, state or lifecycle filter. Indexed records can have unknown dates; open the full official notice before you act." href="/jobhunt/profile" action="Review your profile"/>;
  return <div className="space-y-4">{jobs.map(job=><JobCard key={job.id} job={job} onSave={onSave?()=>onSave(job):()=>toggle(job)} saving={pending===job.id}/>)}</div>;
}

export function JobHuntHome() {
  useTitle('JobHunt · Adhyayaan');
  const profile=useGetJobhuntProfile();
  const params={view:'recommended' as const,page:1};
  const listing=useListJobhuntJobs(params,{query:{queryKey:getListJobhuntJobsQueryKey(params)}});
  const saved=useListJobhuntSavedJobs({query:{queryKey:getListJobhuntSavedJobsQueryKey()}});
  const applications=useListJobhuntApplications({query:{queryKey:getListJobhuntApplicationsQueryKey()}});
  return <PageFrame>
    <PageHeader kicker="Adhyayaan · JobHunt" title={<>A steady path to<br className="hidden sm:block"/> public-service work.</>} sub="Start with what you have studied. We will help you read each official notice carefully."/>
    {profile.isLoading?<LoadingRows count={1}/>:profile.error?<ErrorPanel error={profile.error} onRetry={()=>profile.refetch()}/>:<section className="jobhunt-panel mb-7 overflow-hidden p-5 sm:p-7" data-testid="panel-career-profile">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
       <div className="min-w-0 max-w-xl"><p className="font-mono text-xs uppercase tracking-[.16em] text-accent">Your starting point</p><h2 className="mt-2 break-words font-display text-2xl font-bold text-primary">Welcome{profile.data?.name?`, ${profile.data.name.split(' ')[0]}`:''}.</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">{profile.data?.completeness ?? 0}% of your career profile is ready. Your profile helps compare notice rules; it does not decide selection.</p></div>
        <div className="flex flex-wrap gap-2"><Button asChild><Link href={profile.data?.qualifications.length?'/jobhunt/profile':'/jobhunt/onboarding'} data-testid="link-complete-career-profile">{profile.data?.qualifications.length?'Review your profile':'Set up your profile'}<ArrowRight className="ml-2 h-4 w-4"/></Link></Button><Button variant="outline" asChild><Link href="/jobhunt/jobs" data-testid="link-browse-jobs">Browse all notices</Link></Button></div>
      </div>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Profile completeness" aria-valuenow={profile.data?.completeness??0} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-accent transition-transform" style={{transform:`scaleX(${(profile.data?.completeness??0)/100})`,transformOrigin:'left'}}/></div>
    </section>}
    <div className="mb-8 grid min-w-0 gap-3 sm:grid-cols-3">
      {[{label:'Saved notices',value:saved.data?.savedJobs.length,href:'/jobhunt/saved'},{label:'Applications you track',value:applications.data?.applications.length,href:'/jobhunt/applications'},{label:'Exam guides',value:'Catalogue',href:'/jobhunt/exams'}].map(item=><Link href={item.href} key={item.label} className="jobhunt-panel flex min-h-24 items-center justify-between p-4 transition-transform hover:-translate-y-0.5" data-testid={`link-overview-${item.label.toLowerCase().replaceAll(' ','-')}`}><div><p className="text-sm text-muted-foreground">{item.label}</p><p className="mt-1 font-display text-xl font-bold text-primary">{item.value ?? '—'}</p></div><ArrowRight className="h-5 w-5 text-accent"/></Link>)}
    </div>
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className="font-mono text-xs uppercase tracking-[.15em] text-accent">Based on your profile</p><h2 className="mt-1 font-display text-2xl font-bold text-primary">Recommended opportunities</h2></div><Button variant="outline" asChild><Link href="/jobhunt/recommended" data-testid="link-all-recommendations">See recommendations<ArrowRight className="ml-2 h-4 w-4"/></Link></Button></div>
    {listing.isLoading?<LoadingRows/>:listing.error?<ErrorPanel error={listing.error} onRetry={()=>listing.refetch()}/>:listing.data?.jobs.length?<div className="space-y-4">{listing.data.jobs.slice(0,3).map(job=><JobCard key={job.id} job={job}/>)}</div>:<EmptyNotice title="Official-source matches will appear here" body="There are no matching notices in the current index. We do not fill this space with sample vacancies. Your profile and exam guides are still useful while sources are checked." href="/jobhunt/exams" action="Browse exam guides"/>}
  </PageFrame>;
}

export function JobHuntJobs({recommended=false}:{recommended?:boolean}) {
  useTitle(recommended?'Recommended opportunities · JobHunt':'Browse jobs · JobHunt');
  const [search,setSearch]=useState('');
  const [state,setState]=useState('');
  const [lifecycle,setLifecycle]=useState<''|'upcoming'|'open'|'closed'|'exam_announced'|'completed'|'cancelled'|'archived'|'unknown'>('');
  const [sector,setSector]=useState('');
  const [view,setView]=useState<'all'|'recommended'|'eligible'|'potential'|'upcoming'|'future'>(recommended?'recommended':'all');
  const [page,setPage]=useState(1);
  const params=useMemo(()=>({page,view,...(search?{search}:{}),...(state?{state}:{}),...(sector?{sector}:{}),...(lifecycle?{lifecycle}:{})}),[page,view,search,state,sector,lifecycle]);
  const query=useListJobhuntJobs(params,{query:{queryKey:getListJobhuntJobsQueryKey(params)}});
  return <PageFrame><PageHeader kicker="JobHunt · Official-source search" title={recommended?'Recommended for you':'Browse opportunities'} sub="Search official central, state and Union Territory portals. Check each full notice before you apply."/>
    <section className="jobhunt-panel mb-5 p-4 sm:p-5" aria-label="Search official-source listings">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <label className="jobhunt-label">Search notices<div className="relative jobhunt-field"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pl-9" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Role, authority or notice ID" data-testid="input-job-search"/></div></label>
        <label className="jobhunt-label">State or Union Territory<div className="jobhunt-field"><select value={state} onChange={e=>{setState(e.target.value);setPage(1);}} className="min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm" data-testid="select-job-state"><option value="">All India · every state and UT</option>{indiaStates.map(place=><option key={place} value={place}>{place}</option>)}</select></div></label>
        <label className="jobhunt-label">Sector<div className="jobhunt-field"><Input value={sector} onChange={e=>{setSector(e.target.value);setPage(1);}} placeholder="For example, education" data-testid="input-job-sector"/></div></label>
        <label className="jobhunt-label">Application lifecycle<div className="jobhunt-field"><select value={lifecycle} onChange={e=>{setLifecycle(e.target.value as typeof lifecycle);setPage(1);}} className="min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm" data-testid="select-job-lifecycle"><option value="">All lifecycle stages</option><option value="upcoming">Upcoming</option><option value="open">Application open</option><option value="closed">Closed</option><option value="exam_announced">Exam announced</option><option value="completed">Result or process completed</option><option value="unknown">Unknown dates</option><option value="cancelled">Cancelled</option><option value="archived">Archived</option></select></div></label>
        <label className="jobhunt-label">Show<div className="jobhunt-field"><select value={view} onChange={e=>{setView(e.target.value as typeof view);setPage(1);}} className="min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm" data-testid="select-job-view"><option value="all">All notices</option><option value="recommended">Recommended for you</option><option value="eligible">Matches your profile</option><option value="potential">Needs more detail</option><option value="upcoming">Opening later</option><option value="future">Future opportunities</option></select></div></label>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">Indexed notices are discovery records, not verified vacancy details. Open the full official notice before relying on dates, eligibility or application instructions.</p>
    </section>
    <p className="mb-4 text-sm text-muted-foreground" data-testid="text-job-result-count">{query.data?`${query.data.matchCount} official notices`: 'Searching official sources'}</p>
    {query.isLoading?<LoadingRows/>:query.error?<ErrorPanel error={query.error} onRetry={()=>query.refetch()}/>:query.data?.jobs.length?<JobsList jobs={query.data.jobs}/>:query.data&&!query.data.verifiedCatalogueReady?<EmptyNotice title="No official notices indexed yet" body="No approved source has returned a notice yet. Source health is visible to Superadmins. We do not fill search results with sample vacancies."/>:<JobsList jobs={[]}/>}
    {query.data&&query.data.matchCount>query.data.pageSize&&<div className="mt-5 flex items-center justify-between gap-3"><Button variant="outline" onClick={()=>setPage(value=>Math.max(1,value-1))} disabled={page<=1} data-testid="button-jobs-previous">Previous</Button><span className="text-sm text-muted-foreground" data-testid="text-jobs-page">Page {page} of {Math.ceil(query.data.matchCount/query.data.pageSize)}</span><Button variant="outline" onClick={()=>setPage(value=>Math.min(Math.ceil(query.data!.matchCount/query.data!.pageSize),value+1))} disabled={page*query.data.pageSize>=query.data.matchCount} data-testid="button-jobs-next">Next</Button></div>}
  </PageFrame>;
}

export function JobHuntJobDetail() {
  const {id=''}=useParams<{id:string}>();
  useTitle('Notice details · JobHunt');
  const query=useGetJobhuntJob(id,{query:{enabled:!!id,queryKey:getGetJobhuntJobQueryKey(id)}});
  const client=useQueryClient();
  const {toast}=useToast();
  const [working,setWorking]=useState(false);
  const save=useSaveJobhuntJob();
  const remove=useRemoveJobhuntSavedJob();
  const addApplication=useCreateJobhuntApplication();
  const job=query.data;
  const startTracking=async()=>{if(!job)return;setWorking(true);try{await addApplication.mutateAsync({data:{jobId:job.id,status:'interested'}});await client.invalidateQueries({queryKey:getListJobhuntApplicationsQueryKey()});toast({title:'Added to your application tracker'});}catch(e){toast({title:'Could not add this notice',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}finally{setWorking(false);}};
  const toggleSave=async()=>{if(!job)return;setWorking(true);try{if(job.saved)await remove.mutateAsync({jobId:job.id});else await save.mutateAsync({jobId:job.id});await client.invalidateQueries({queryKey:getGetJobhuntJobQueryKey(id)});await client.invalidateQueries({queryKey:getListJobhuntSavedJobsQueryKey()});toast({title:job.saved?'Removed from saved':'Saved for later'});}catch(e){toast({title:'Could not update saved jobs',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}finally{setWorking(false);}};
  if(query.isLoading)return <PageFrame><LoadingRows count={2}/></PageFrame>;
  if(query.error)return <PageFrame><ErrorPanel error={query.error} onRetry={()=>query.refetch()}/></PageFrame>;
  if(!job)return <PageFrame><EmptyNotice title="This notice could not be found" body="It may no longer be available in JobHunt." href="/jobhunt/jobs" action="Return to job search"/></PageFrame>;
  const eligibility=job.eligibility;
   return <PageFrame><Link href="/jobhunt/jobs" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline" data-testid="link-back-jobs"><ArrowLeft className="h-4 w-4"/>All opportunities</Link>
     <div className="jobhunt-panel p-5 sm:p-8">
         <div className="flex min-w-0 flex-col items-start justify-between gap-4 sm:flex-row"><div className="min-w-0 flex-1"><p className="break-words font-mono text-xs uppercase tracking-wider text-accent">{job.authority} · {job.noticeId}</p><h1 className="mt-2 break-words font-display text-2xl font-bold text-primary sm:text-3xl">{job.title}</h1><p className="mt-2 break-words text-muted-foreground">{job.department||job.sector} · {job.state||'All India'}</p></div><div className="flex max-w-full flex-wrap gap-2"><span className={`flex max-w-full items-center gap-2 rounded-full px-3 py-2 text-sm font-bold ${job.verificationState==='verified'?'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]':'bg-accent/10 text-primary'}`} data-testid="status-job-detail-verification">{job.verificationState==='verified'?<><ShieldCheck className="h-4 w-4 shrink-0"/>Reviewed catalogue</>:<>Indexed · review pending</>}</span><span className="rounded-full border border-border bg-card px-3 py-2 text-sm font-semibold text-muted-foreground" data-testid="status-job-detail-lifecycle">{lifecycleLabel(job.lifecycle)}</span></div></div>
       <div className="mt-4 rounded-lg border border-border bg-secondary/45 px-3 py-3 text-sm leading-6 text-muted-foreground" data-testid="text-job-detail-attribution"><strong className="text-primary">{job.sourceOrigin==='official_portal'?'Discovered from an official portal':'Added to the manual catalogue'}</strong>{job.sourceLastCheckedAt?` · Last checked ${dateFor(job.sourceLastCheckedAt)}`:job.lastVerifiedAt?` · Last catalogue review ${dateFor(job.lastVerifiedAt)}`:''}{job.verificationState==='indexed'&&<p className="mt-1 font-semibold text-primary">This is an indexed discovery record. Extracted details have not been independently verified; check the full official notice before acting.</p>}</div>
      <div className="mt-7 grid gap-4 border-y py-5 sm:grid-cols-2 lg:grid-cols-4">{[['Last date',dateFor(job.closeDate)],['Vacancies',job.vacancies?.toLocaleString('en-IN')||'Not stated'],['Pay range',textOr(job.payRange)],['Application fee',job.applicationFee===null?'See notice':`₹${job.applicationFee}`]].map(([k,v])=><div key={k}><p className="text-sm text-muted-foreground">{k}</p><p className="mt-1 font-semibold">{v}</p></div>)}</div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
         <section className="min-w-0"><h2 className="font-display text-xl font-bold text-primary">What the role involves</h2><p className="mt-2 whitespace-pre-line break-words leading-7 text-muted-foreground">{job.description||'Read the official notice for role details.'}</p><h3 className="mt-6 font-semibold text-primary">Qualification summary</h3><p className="mt-2 break-words text-sm leading-6">{job.qualificationSummary||'Please check the notice for exact qualification wording.'}</p><p className="mt-2 break-words text-sm text-muted-foreground">Required subjects: {job.requiredSubjects.length?job.requiredSubjects.join(', '):'No subject list provided'}</p>{job.allowsPursuing&&<p className="mt-3 border-l-2 border-accent pl-3 text-sm leading-6">The catalogue says pursuing students may be allowed. Check the notice for the exact completion date and proof rule.</p>}</section>
        <aside className="min-w-0 rounded-xl bg-secondary/70 p-4 sm:p-5"><h2 className="font-display text-xl font-bold text-primary">How your details compare</h2><p className="mt-1 text-sm text-muted-foreground">A guide to what the notice says, not a selection decision.</p><p className="mt-4 rounded-lg border bg-card p-3 text-sm font-semibold" data-testid="text-eligibility-status">{labelFor(eligibility.status)}</p><ul className="mt-3 space-y-3">{eligibility.reasons.map((reason,i)=><li key={`${reason.label}-${i}`} className="min-w-0 break-words border-b border-border/70 pb-3 text-sm"><p className="font-semibold">{reason.label} · {labelFor(reason.result)}</p><p className="mt-1 leading-5 text-muted-foreground">{reason.detail}</p>{reason.sourceUrl&&<a href={reason.sourceUrl} target="_blank" rel="noreferrer" className="jobhunt-link mt-1 inline-block max-w-full break-all" data-testid={`link-eligibility-source-${i}`}>Open the official notice for this rule</a>}{reason.sourceExcerpt&&<blockquote className="mt-1 break-words border-l-2 pl-2 text-xs text-muted-foreground">{reason.sourceExcerpt}</blockquote>}</li>)}</ul><p className="mt-4 break-words text-xs leading-5 text-muted-foreground">{eligibility.disclaimer}</p><p className="mt-2 text-xs text-muted-foreground">Checked against profile on {dateFor(eligibility.evaluatedAt)}. Read the official notice yourself.</p></aside>
      </div>
       <section className="mt-7 border-t pt-5"><h2 className="font-display text-xl font-bold text-primary">Dates and official links</h2><div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p>Notice published: <strong>{dateFor(job.publishedAt)}</strong></p><p>Applications open: <strong>{dateFor(job.openDate)}</strong></p><p>Last source check: <strong>{dateFor(job.sourceLastCheckedAt)}</strong></p><p>Last catalogue review: <strong>{dateFor(job.lastVerifiedAt)}</strong></p><p>Selection stages: <strong>{job.selectionStages.join(' → ')||'See notice'}</strong></p></div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap"><Button variant="outline" className="w-full sm:w-auto" onClick={toggleSave} disabled={working} data-testid="button-detail-save"><Bookmark className="mr-2 h-4 w-4"/>{job.saved?'Remove saved notice':'Save notice'}</Button><Button variant="outline" className="w-full sm:w-auto" onClick={startTracking} disabled={working||Boolean(job.applicationStatus)} data-testid="button-track-application">{job.applicationStatus?'Already in your tracker':'Track this application'}</Button><Button asChild className="w-full sm:w-auto"><a href={job.officialNoticeUrl} target="_blank" rel="noreferrer" data-testid="link-official-notice">Open official notice<ExternalLink className="ml-2 h-4 w-4"/></a></Button>{job.applicationUrl&&<Button variant="secondary" asChild className="w-full sm:w-auto"><a href={job.applicationUrl} target="_blank" rel="noreferrer" data-testid="link-official-application">Official application page<ExternalLink className="ml-2 h-4 w-4"/></a></Button>}</div>
      </section>
    </div>
  </PageFrame>;
}

export function JobHuntSaved() {
  useTitle('Saved notices · JobHunt');
  const query=useListJobhuntSavedJobs({query:{queryKey:getListJobhuntSavedJobsQueryKey()}});
  const [pending,setPending]=useState('');
  const remove=useRemoveJobhuntSavedJob();
  const client=useQueryClient();
  const {toast}=useToast();
  const discard=async(id:string)=>{setPending(id);try{await remove.mutateAsync({jobId:id});await client.invalidateQueries({queryKey:getListJobhuntSavedJobsQueryKey()});toast({title:'Notice removed from saved'});}catch(e){toast({title:'Could not remove notice',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}finally{setPending('');}};
  return <PageFrame><PageHeader kicker="JobHunt · Your list" title="Saved notices" sub="Keep a short list of official notices you want to review."/>{query.isLoading?<LoadingRows/>:query.error?<ErrorPanel error={query.error} onRetry={()=>query.refetch()}/>:query.data?.savedJobs.length?<div className="space-y-4">{query.data.savedJobs.map(({job})=><div key={job.id} className="min-w-0"><JobCard job={job}/><div className="mt-2 flex justify-end"><Button variant="outline" className="min-h-10" aria-label={`Remove ${job.title} from saved`} onClick={()=>discard(job.id)} disabled={pending===job.id} data-testid={`button-unsave-${job.id}`}><Trash2 className="mr-2 h-4 w-4"/>Remove saved notice</Button></div></div>)}</div>:<EmptyNotice title="Your saved list is clear" body="Save a notice when you want to return to it. We will keep the official link with it." href="/jobhunt/jobs" action="Browse notices"/>}</PageFrame>;
}

const statusLabels:Record<string,string>={interested:'Interested',planning:'Planning',started:'Started form',applied:'Applied',admit_card_available:'Admit card available',exam_completed:'Exam completed',result_awaited:'Result awaited',shortlisted:'Shortlisted',selected:'Selected',not_selected:'Not selected',withdrawn:'Withdrawn'};
export function JobHuntApplications() {
  useTitle('Application tracker · JobHunt');
  const query=useListJobhuntApplications({query:{queryKey:getListJobhuntApplicationsQueryKey()}});
  const client=useQueryClient();
  const update=useUpdateJobhuntApplication();
  const remove=useDeleteJobhuntApplication();
  const {toast}=useToast();
  const [pending,setPending]=useState('');
  const [editing,setEditing]=useState<CareerApplication|null>(null);
  const change=async(app:CareerApplication,status:string)=>{setPending(app.id);try{await update.mutateAsync({id:app.id,data:{status:status as CareerApplication['status']}});await client.invalidateQueries({queryKey:getListJobhuntApplicationsQueryKey()});toast({title:'Application status updated'});}catch(e){toast({title:'Could not update status',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}finally{setPending('');}};
  const drop=async(id:string)=>{if(!window.confirm('Remove this item from your application tracker?'))return;setPending(id);try{await remove.mutateAsync({id});await client.invalidateQueries({queryKey:getListJobhuntApplicationsQueryKey()});toast({title:'Removed from tracker'});}catch(e){toast({title:'Could not remove item',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}finally{setPending('');}};
  return <PageFrame><PageHeader kicker="JobHunt · Your record" title="Application tracker" sub="You maintain this list. Statuses are your own updates, not information from the recruiting authority."/>
    {query.isLoading?<LoadingRows/>:query.error?<ErrorPanel error={query.error} onRetry={()=>query.refetch()}/>:query.data?.applications.length?<div className="space-y-4">{query.data.applications.map(app=><article key={app.id} className="jobhunt-panel min-w-0 p-4 sm:p-5" data-testid={`card-application-${app.id}`}><div className="flex min-w-0 items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words text-xs uppercase tracking-wider text-accent">{app.job.authority}</p><h2 className="mt-1 break-words font-display text-xl font-bold text-primary">{app.job.title}</h2><p className="mt-1 break-words text-sm text-muted-foreground">{app.userReported?'Status reported by you':'Added to your tracker'} · Updated {dateFor(app.updatedAt)}</p></div><Button variant="ghost" className="shrink-0" aria-label={`Remove ${app.job.title} from tracker`} onClick={()=>drop(app.id)} disabled={pending===app.id} data-testid={`button-delete-application-${app.id}`}><Trash2 className="h-4 w-4"/></Button></div>
      {editing?.id===app.id?<ApplicationEditForm app={app} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);void query.refetch();}}/>:<div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"><label className="jobhunt-label">Your current status<div className="jobhunt-field"><select value={app.status} onChange={e=>change(app,e.target.value)} className="min-h-11 w-full rounded-md border border-input bg-card px-3 text-sm" aria-label={`Status for ${app.job.title}`} data-testid={`select-application-status-${app.id}`}>{applicationStatuses.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></div></label><Button variant="outline" className="min-h-11" onClick={()=>setEditing(app)} data-testid={`button-edit-application-${app.id}`}>Add details</Button></div>}
      {(app.applicationDate||app.referenceNumber||app.notes)&&<div className="mt-3 rounded-lg bg-secondary/70 p-3 text-sm"><p>Application date: {dateFor(app.applicationDate)}</p>{app.referenceNumber&&<p>Reference: {app.referenceNumber}</p>}{app.notes&&<p className="mt-1 whitespace-pre-line text-muted-foreground">{app.notes}</p>}</div>}
    </article>)}</div>:<EmptyNotice title="Nothing to track yet" body="Open an official notice and choose “Track this application”. You can then record your own dates, reference and progress." href="/jobhunt/jobs" action="Find a notice"/>}
  </PageFrame>;
}
function ApplicationEditForm({app,onClose,onSaved}:{app:CareerApplication;onClose:()=>void;onSaved:()=>void}) {
  const client=useQueryClient();const {toast}=useToast();const update=useUpdateJobhuntApplication();
  const form=useForm({defaultValues:{applicationDate:app.applicationDate||'',referenceNumber:app.referenceNumber||'',notes:app.notes}});
  return <Form {...form}><form className="mt-4 grid gap-3" onSubmit={form.handleSubmit(async values=>{try{await update.mutateAsync({id:app.id,data:{applicationDate:values.applicationDate||null,referenceNumber:values.referenceNumber||null,notes:values.notes}});await client.invalidateQueries({queryKey:getListJobhuntApplicationsQueryKey()});toast({title:'Your application notes are saved'});onSaved();}catch(e){toast({title:'Could not save application details',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}})}>
    <div className="grid gap-3 sm:grid-cols-2"><FormField control={form.control} name="applicationDate" render={({field})=><FormItem><FormLabel>Application date</FormLabel><FormControl><Input type="date" {...field} data-testid={`input-application-date-${app.id}`}/></FormControl><FormMessage/></FormItem>}/><FormField control={form.control} name="referenceNumber" render={({field})=><FormItem><FormLabel>Reference number</FormLabel><FormControl><Input {...field} data-testid={`input-application-reference-${app.id}`}/></FormControl><FormMessage/></FormItem>}/></div>
    <FormField control={form.control} name="notes" render={({field})=><FormItem><FormLabel>Your notes</FormLabel><FormControl><Textarea rows={3} {...field} data-testid={`input-application-notes-${app.id}`}/></FormControl><FormMessage/></FormItem>}/>
    <div className="flex flex-col gap-2 sm:flex-row"><Button className="min-h-11 w-full sm:w-auto" type="submit" disabled={update.isPending} data-testid={`button-save-application-details-${app.id}`}>{update.isPending?'Saving…':'Save details'}</Button><Button className="min-h-11 w-full sm:w-auto" type="button" variant="outline" onClick={onClose} data-testid={`button-cancel-application-edit-${app.id}`}>Cancel</Button></div>
  </form></Form>;
}

export function JobHuntExams() {
  useTitle('Exam catalogue · JobHunt');
  const [search,setSearch]=useState('');
  const params=useMemo(()=>search?{search}:{},[search]);
  const query=useListJobhuntExams(params,{query:{queryKey:getListJobhuntExamsQueryKey(params)}});
  return <PageFrame><PageHeader kicker="JobHunt · Exam guides" title="Exams and syllabus" sub="Use these verified outlines to understand the exam. Always follow the recruiting authority's latest notice."/>
    <label className="jobhunt-label mb-5 block">Search exams<div className="relative jobhunt-field"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Exam name or authority" data-testid="input-exam-search"/></div></label>
    {query.isLoading?<LoadingRows/>:query.error?<ErrorPanel error={query.error} onRetry={()=>query.refetch()}/>:query.data?.exams.length?<div className="space-y-3">{query.data.exams.map((exam:CareerExamSummary)=><Link href={`/jobhunt/exams/${exam.id}`} key={exam.id} className="jobhunt-panel flex flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5 sm:flex-row sm:items-center sm:justify-between" data-testid={`link-exam-${exam.id}`}><div className="flex gap-3"><GraduationCap className="mt-1 h-5 w-5 shrink-0 text-accent"/><div><p className="font-display text-lg font-bold text-primary">{exam.name}</p><p className="text-sm text-muted-foreground">{exam.authority} · {exam.cycle||'Cycle not stated'}</p><p className="mt-1 text-xs text-muted-foreground">{exam.stageCount} stages · Languages: {exam.languages.join(', ')||'Not stated'}</p></div></div><ArrowRight className="h-5 w-5 text-accent"/></Link>)}</div>:<EmptyNotice title="No verified exam guides yet" body="The exam catalogue has no records right now. We will not add sample syllabi. Check the recruiting authority's official website for current information." href="/jobhunt" action="Return to JobHunt"/>}
  </PageFrame>;
}
export function JobHuntExamDetail() {
  const {id=''}=useParams<{id:string}>();useTitle('Exam guide · JobHunt');
  const query=useGetJobhuntExam(id,{query:{enabled:!!id,queryKey:getGetJobhuntExamQueryKey(id)}});
  if(query.isLoading)return <PageFrame><LoadingRows count={2}/></PageFrame>;
  if(query.error)return <PageFrame><ErrorPanel error={query.error} onRetry={()=>query.refetch()}/></PageFrame>;
  const exam=query.data;
  if(!exam)return <PageFrame><EmptyNotice title="This exam guide is not available" body="It may no longer be in the verified catalogue." href="/jobhunt/exams" action="Browse exam catalogue"/></PageFrame>;
  return <PageFrame><Link href="/jobhunt/exams" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline" data-testid="link-back-exams"><ArrowLeft className="h-4 w-4"/>Exam catalogue</Link><article className="jobhunt-panel p-5 sm:p-8"><p className="font-mono text-xs uppercase tracking-wider text-accent">{exam.authority} · version {exam.version}</p><h1 className="mt-2 font-display text-3xl font-bold text-primary">{exam.name}</h1><p className="mt-2 text-muted-foreground">{exam.cycle||'Cycle not stated'} · Last verified {dateFor(exam.lastVerifiedAt)}</p>
    <dl className="mt-6 grid gap-4 border-y py-5 sm:grid-cols-2 lg:grid-cols-4">{[['Mode',textOr(exam.mode)],['Duration',exam.durationMinutes?`${exam.durationMinutes} minutes`:'Not stated'],['Questions',exam.questionCount?.toString()||'Not stated'],['Total marks',exam.totalMarks?.toString()||'Not stated'],['Negative marking',textOr(exam.negativeMarking)],['Languages',exam.languages.join(', ')||'Not stated']].map(([k,v])=><div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}</dl>
    <section className="mt-6"><h2 className="font-display text-xl font-bold text-primary">Stages</h2><ol className="mt-3 grid gap-2 sm:grid-cols-2">{exam.stages.map((stage,i)=><li key={`${i}-${stage}`} className="rounded-lg bg-secondary/70 p-3"><span className="font-mono text-xs text-accent">STAGE {i+1}</span><p className="mt-1 font-semibold">{stage}</p></li>)}</ol></section>
    <section className="mt-7"><h2 className="font-display text-xl font-bold text-primary">Syllabus</h2>{exam.sections.length?<div className="mt-3 space-y-3">{exam.sections.map(section=><div key={section.id} className="border-l-2 border-accent pl-4"><h3 className="font-semibold">{section.title}</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{section.topics.map(topic=><li key={topic}>{topic}</li>)}</ul></div>)}</div>:<p className="mt-2 text-sm text-muted-foreground">No section details are listed in this guide yet.</p>}</section>
    {exam.officialSyllabusUrl&&<Button asChild className="mt-7"><a href={exam.officialSyllabusUrl} target="_blank" rel="noreferrer" data-testid="link-exam-official-syllabus">Open official syllabus<ExternalLink className="ml-2 h-4 w-4"/></a></Button>}
    <p className="mt-4 text-xs leading-5 text-muted-foreground">This outline is for orientation. Verify the current cycle, paper structure and syllabus on the authority's official notice before preparing.</p>
  </article></PageFrame>;
}

const profileSchema=z.object({dateOfBirth:z.string(),nationality:z.string(),residenceState:z.string(),district:z.string(),domicileState:z.string()});
const qualificationSchema=z.object({level:z.enum(qualificationLevels as [CareerQualificationLevel,...CareerQualificationLevel[]]),title:z.string().min(1,'Add the qualification name.'),institution:z.string(),boardUniversity:z.string(),stream:z.string(),specialisation:z.string(),status:z.enum(qualificationStatuses as [CareerQualificationStatus,...CareerQualificationStatus[]]),passingYear:z.string(),expectedCompletionDate:z.string(),percentage:z.string(),cgpa:z.string(),cgpaScale:z.string(),subjects:z.string(),recognized:z.enum(['yes','no','unsure'])});
const preferenceSchema=z.object({governmentLevels:z.array(z.string()),sectors:z.array(z.string()),preferredStates:z.array(z.string()),jobTypes:z.array(z.string()),careerDomains:z.array(z.string()),examLanguages:z.array(z.string()),dailyStudyMinutes:z.string(),notificationsEnabled:z.boolean()});
const governmentLevels=['Central','State','Local'];
const sectors=['Administration','Education','Health','Police and public safety','Railways','Finance','Engineering','Agriculture'];
const commonStates=['West Bengal','Assam','Bihar','Jharkhand','Odisha','Delhi','Maharashtra','Uttar Pradesh','Other'];
const jobsTypes=['Permanent','Contract','Apprenticeship','Any'];
const languages=['English','Bengali','Hindi','Other'];
const careerDomains=['Public administration','Community development','Teaching','Public finance','Health services','Environment','Law and justice','Research'];
function MultiChoice({title,options,selected,onChange,id}:{title:string;options:string[];selected:string[];onChange:(next:string[])=>void;id:string}) {
  return <fieldset className="space-y-2"><legend className="jobhunt-label">{title}</legend><div className="flex flex-wrap gap-x-4 gap-y-2">{options.map(option=><label key={option} className="flex min-h-10 items-center gap-2 text-sm"><Checkbox checked={selected.includes(option)} onCheckedChange={checked=>onChange(checked?[...selected,option]:selected.filter(s=>s!==option))} data-testid={`check-${id}-${option.toLowerCase().replaceAll(' ','-')}`}/>{option}</label>)}</div></fieldset>;
}
export function JobHuntProfile({onboarding=false}:{onboarding?:boolean}) {
  useTitle(onboarding?'Set up career profile · JobHunt':'Career profile · JobHunt');
  const query=useGetJobhuntProfile();
  const client=useQueryClient();
  const {toast}=useToast();
  const updateProfile=useUpdateJobhuntProfile();
  const updatePreferences=useUpdateJobhuntPreferences();
  const createQualification=useCreateJobhuntQualification();
  const updateQualification=useUpdateJobhuntQualification();
  const deleteQualification=useDeleteJobhuntQualification();
  const [editing,setEditing]=useState<CareerQualification|null>(null);
  const profileForm=useForm({resolver:zodResolver(profileSchema),values:{dateOfBirth:query.data?.dateOfBirth?.slice(0,10)||'',nationality:query.data?.nationality||'',residenceState:query.data?.residenceState||'',district:query.data?.district||'',domicileState:query.data?.domicileState||''}});
  const preferenceForm=useForm({resolver:zodResolver(preferenceSchema),values:{governmentLevels:query.data?.preferences.governmentLevels||[],sectors:query.data?.preferences.sectors||[],preferredStates:query.data?.preferences.preferredStates||[],jobTypes:query.data?.preferences.jobTypes||[],careerDomains:query.data?.preferences.careerDomains||[],examLanguages:query.data?.preferences.examLanguages||[],dailyStudyMinutes:query.data?.preferences.dailyStudyMinutes?.toString()||'',notificationsEnabled:query.data?.preferences.notificationsEnabled??false}});
  const qualForm=useForm<z.infer<typeof qualificationSchema>>({resolver:zodResolver(qualificationSchema),defaultValues:{level:'undergraduate',title:'',institution:'',boardUniversity:'',stream:'',specialisation:'',status:'pursuing',passingYear:'',expectedCompletionDate:'',percentage:'',cgpa:'',cgpaScale:'',subjects:'',recognized:'unsure'}});
  const resetQualification=(qualification?:CareerQualification)=>{setEditing(qualification||null);qualForm.reset(qualification?{level:qualification.level,title:qualification.title,institution:qualification.institution||'',boardUniversity:qualification.boardUniversity||'',stream:qualification.stream||'',specialisation:qualification.specialisation||'',status:qualification.status,passingYear:qualification.passingYear?.toString()||'',expectedCompletionDate:qualification.expectedCompletionDate?.slice(0,10)||'',percentage:qualification.percentage?.toString()||'',cgpa:qualification.cgpa?.toString()||'',cgpaScale:qualification.cgpaScale?.toString()||'',subjects:qualification.subjects.join(', '),recognized:qualification.recognized===true?'yes':qualification.recognized===false?'no':'unsure'}:{level:'undergraduate',title:'',institution:'',boardUniversity:'',stream:'',specialisation:'',status:'pursuing',passingYear:'',expectedCompletionDate:'',percentage:'',cgpa:'',cgpaScale:'',subjects:'',recognized:'unsure'});};
  const done=async(title:string)=>{await client.invalidateQueries({queryKey:getGetJobhuntProfileQueryKey()});toast({title});};
  const submitProfile=profileForm.handleSubmit(async values=>{try{await updateProfile.mutateAsync({data:{dateOfBirth:values.dateOfBirth||null,nationality:values.nationality||null,residenceState:values.residenceState||null,district:values.district||null,domicileState:values.domicileState||null}});await done('Career details saved');}catch(e){toast({title:'Could not save career details',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}});
  const submitPreferences=preferenceForm.handleSubmit(async values=>{try{await updatePreferences.mutateAsync({data:{...values,dailyStudyMinutes:values.dailyStudyMinutes?Number(values.dailyStudyMinutes):null}});await done('Preferences saved');}catch(e){toast({title:'Could not save preferences',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}});
  const submitQualification=qualForm.handleSubmit(async values=>{const payload={level:values.level,title:values.title,institution:values.institution||null,boardUniversity:values.boardUniversity||null,stream:values.stream||null,specialisation:values.specialisation||null,status:values.status,passingYear:values.passingYear?Number(values.passingYear):null,expectedCompletionDate:values.expectedCompletionDate||null,percentage:values.percentage?Number(values.percentage):null,cgpa:values.cgpa?Number(values.cgpa):null,cgpaScale:values.cgpaScale?Number(values.cgpaScale):null,subjects:values.subjects.split(',').map(s=>s.trim()).filter(Boolean),recognized:values.recognized==='yes'?true:values.recognized==='no'?false:null};try{if(editing)await updateQualification.mutateAsync({id:editing.id,data:payload});else await createQualification.mutateAsync({data:payload});await done(editing?'Qualification updated':'Qualification added');resetQualification();}catch(e){toast({title:'Could not save qualification',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}});
  const dropQualification=async(id:string)=>{if(!window.confirm('Remove this qualification from your profile?'))return;try{await deleteQualification.mutateAsync({id});await done('Qualification removed');}catch(e){toast({title:'Could not remove qualification',description:e instanceof Error?e.message:'Please try again.',variant:'destructive'});}};
  if(query.isLoading)return <PageFrame><LoadingRows count={2}/></PageFrame>;
  if(query.error)return <PageFrame><ErrorPanel error={query.error} onRetry={()=>query.refetch()}/></PageFrame>;
  const textInput=(name:keyof z.infer<typeof profileSchema>,label:string,type='text')=><FormField key={name} control={profileForm.control} name={name} render={({field})=><FormItem><FormLabel>{label}</FormLabel><FormControl><Input type={type} {...field} data-testid={`input-career-${name}`}/></FormControl><FormMessage/></FormItem>}/>;
  return <PageFrame><PageHeader kicker={onboarding?'JobHunt · First steps':'JobHunt · Your details'} title={onboarding?'Tell us where you are starting':'Your career profile'} sub="Add only what you know. The details help us explain notice rules; you can change them at any time."/>
    {onboarding&&<div className="jobhunt-panel mb-5 border-l-4 border-l-accent p-4 text-sm leading-6"><strong>We will not guess equivalence.</strong> Your qualifications are self-reported. The recruiting authority decides whether they meet its rules.</div>}
    <div className="space-y-5">
      <section className="jobhunt-panel p-5 sm:p-7"><div className="mb-5"><h2 className="font-display text-xl font-bold text-primary">Personal and location details</h2><p className="mt-1 text-sm text-muted-foreground">Date of birth is optional. We use it only when a notice includes an age rule.</p></div>
        <Form {...profileForm}><form onSubmit={submitProfile} className="grid gap-4 sm:grid-cols-2">{textInput('dateOfBirth','Date of birth (optional)','date')}{textInput('nationality','Nationality')}{textInput('residenceState','State where you live')}{textInput('district','District')}{textInput('domicileState','Domicile state')}<div className="flex items-end"><Button type="submit" className="min-h-11" disabled={updateProfile.isPending} data-testid="button-save-career-details">{updateProfile.isPending?'Saving…':'Save details'}</Button></div></form></Form>
      </section>
      <section className="jobhunt-panel p-5 sm:p-7"><div className="mb-5"><h2 className="font-display text-xl font-bold text-primary">Qualifications</h2><p className="mt-1 text-sm text-muted-foreground">Add the exact qualification and current status. For pursuing students, a notice may set a specific completion date.</p></div>
         {query.data?.qualifications.length?<div className="mb-5 divide-y rounded-xl border">{query.data.qualifications.map(q=><div key={q.id} className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid={`row-qualification-${q.id}`}><div className="min-w-0"><p className="break-words font-semibold text-primary">{q.title}</p><p className="break-words text-sm text-muted-foreground">{labelFor(q.level)} · {labelFor(q.status)}{q.passingYear?` · ${q.passingYear}`:''}</p><p className="break-words text-xs text-muted-foreground">{q.institution||q.boardUniversity||'Institution not provided'}{q.subjects.length?` · ${q.subjects.join(', ')}`:''}</p></div><div className="flex shrink-0 gap-2"><Button className="min-h-10 flex-1 sm:flex-none" variant="outline" onClick={()=>resetQualification(q)} data-testid={`button-edit-qualification-${q.id}`}>Edit</Button><Button className="min-h-10" variant="ghost" aria-label={`Delete ${q.title}`} onClick={()=>dropQualification(q.id)} data-testid={`button-delete-qualification-${q.id}`}><Trash2 className="h-4 w-4"/></Button></div></div>)}</div>:<p className="mb-5 rounded-lg bg-secondary/60 p-4 text-sm text-muted-foreground" data-testid="text-no-qualifications">No qualifications added yet. Start with your latest or current course.</p>}
         {query.data&&query.data.categories.length>0&&<div className="mb-5 rounded-xl bg-secondary/60 p-4" data-testid="list-career-categories"><h3 className="font-semibold text-primary">Career categories from your profile</h3><div className="mt-3 flex flex-wrap gap-2">{query.data.categories.map(category=><span key={category.code} className="rounded-full border border-primary/15 bg-card px-3 py-1.5 text-xs font-semibold text-primary" data-testid={`tag-career-category-${category.code}`}>{category.code} · {category.title}</span>)}</div><p className="mt-3 text-xs leading-5 text-muted-foreground">These labels organise notices. They do not confirm that you meet a specific authority's rules.</p></div>}
        <Form {...qualForm}><form onSubmit={submitQualification} className="grid gap-4 border-t pt-5 sm:grid-cols-2">
          <FormField control={qualForm.control} name="title" render={({field})=><FormItem><FormLabel>Qualification name</FormLabel><FormControl><Input placeholder="For example, B.A. History" {...field} data-testid="input-qualification-title"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="level" render={({field})=><FormItem><FormLabel>Qualification level</FormLabel><FormControl><select {...field} className="min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm" data-testid="select-qualification-level">{qualificationLevels.map(s=><option value={s} key={s}>{labelFor(s)}</option>)}</select></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="institution" render={({field})=><FormItem><FormLabel>College or institution</FormLabel><FormControl><Input {...field} data-testid="input-qualification-institution"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="boardUniversity" render={({field})=><FormItem><FormLabel>Board or university</FormLabel><FormControl><Input {...field} data-testid="input-qualification-board"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="stream" render={({field})=><FormItem><FormLabel>Stream</FormLabel><FormControl><Input {...field} data-testid="input-qualification-stream"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="specialisation" render={({field})=><FormItem><FormLabel>Specialisation</FormLabel><FormControl><Input {...field} data-testid="input-qualification-specialisation"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="status" render={({field})=><FormItem><FormLabel>Status</FormLabel><FormControl><select {...field} className="min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm" data-testid="select-qualification-status">{qualificationStatuses.map(s=><option value={s} key={s}>{labelFor(s)}</option>)}</select></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="passingYear" render={({field})=><FormItem><FormLabel>Passing year (if known)</FormLabel><FormControl><Input type="number" min="1900" max="2200" {...field} data-testid="input-qualification-year"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="expectedCompletionDate" render={({field})=><FormItem><FormLabel>Expected completion date</FormLabel><FormControl><Input type="date" {...field} data-testid="input-qualification-expected-date"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="percentage" render={({field})=><FormItem><FormLabel>Percentage (optional)</FormLabel><FormControl><Input type="number" min="0" max="100" step="0.01" {...field} data-testid="input-qualification-percentage"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="cgpa" render={({field})=><FormItem><FormLabel>CGPA (optional)</FormLabel><FormControl><Input type="number" min="0" step="0.01" {...field} data-testid="input-qualification-cgpa"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={qualForm.control} name="cgpaScale" render={({field})=><FormItem><FormLabel>CGPA scale</FormLabel><FormControl><Input type="number" min="0.01" step="0.1" placeholder="For example, 10" {...field} data-testid="input-qualification-cgpa-scale"/></FormControl><FormMessage/></FormItem>}/>
           <FormField control={qualForm.control} name="subjects" render={({field})=><FormItem><FormLabel>Subjects (comma separated)</FormLabel><FormControl><Input {...field} data-testid="input-qualification-subjects"/></FormControl><FormMessage/></FormItem>}/>
           <FormField control={qualForm.control} name="recognized" render={({field})=><FormItem><FormLabel>Is this an officially recognised qualification?</FormLabel><FormControl><select {...field} className="min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm" data-testid="select-qualification-recognition"><option value="unsure">I am not sure</option><option value="yes">Yes, to the best of my knowledge</option><option value="no">No</option></select></FormControl><p className="text-xs leading-5 text-muted-foreground">This is your own answer, not a document check. Verify the authority's rules before applying.</p><FormMessage/></FormItem>}/>
          <div className="flex items-end gap-2"><Button type="submit" className="min-h-11" disabled={createQualification.isPending||updateQualification.isPending} data-testid="button-save-qualification">{editing?'Save changes':'Add qualification'}</Button>{editing&&<Button type="button" variant="outline" onClick={()=>resetQualification()} data-testid="button-cancel-qualification-edit">Cancel</Button>}</div>
        </form></Form>
      </section>
      <section className="jobhunt-panel p-5 sm:p-7"><div className="mb-5"><h2 className="font-display text-xl font-bold text-primary">What you want to explore</h2><p className="mt-1 text-sm text-muted-foreground">Choose any that fit. These preferences guide recommendations.</p></div>
        <Form {...preferenceForm}><form onSubmit={submitPreferences} className="space-y-5">
          <MultiChoice title="Government level" options={governmentLevels} selected={preferenceForm.watch('governmentLevels')} onChange={v=>preferenceForm.setValue('governmentLevels',v)} id="government-level"/>
          <MultiChoice title="Sectors" options={sectors} selected={preferenceForm.watch('sectors')} onChange={v=>preferenceForm.setValue('sectors',v)} id="sector"/>
          <MultiChoice title="Preferred states" options={commonStates} selected={preferenceForm.watch('preferredStates')} onChange={v=>preferenceForm.setValue('preferredStates',v)} id="preferred-state"/>
          <MultiChoice title="Job types" options={jobsTypes} selected={preferenceForm.watch('jobTypes')} onChange={v=>preferenceForm.setValue('jobTypes',v)} id="job-type"/>
          <MultiChoice title="Career areas" options={careerDomains} selected={preferenceForm.watch('careerDomains')} onChange={v=>preferenceForm.setValue('careerDomains',v)} id="career-area"/>
          <MultiChoice title="Exam languages" options={languages} selected={preferenceForm.watch('examLanguages')} onChange={v=>preferenceForm.setValue('examLanguages',v)} id="exam-language"/>
          <FormField control={preferenceForm.control} name="dailyStudyMinutes" render={({field})=><FormItem className="max-w-xs"><FormLabel>Study time each day (minutes)</FormLabel><FormControl><Input type="number" min="0" max="720" {...field} data-testid="input-study-minutes"/></FormControl><FormMessage/></FormItem>}/>
          <FormField control={preferenceForm.control} name="notificationsEnabled" render={({field})=><FormItem className="flex min-w-0 items-center justify-between gap-3 rounded-lg border p-3 sm:max-w-md"><FormLabel className="mb-0 min-w-0">Notify me about relevant updates</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} className="shrink-0" data-testid="switch-job-notifications"/></FormControl></FormItem>}/>
          <Button type="submit" className="min-h-11" disabled={updatePreferences.isPending} data-testid="button-save-preferences">{updatePreferences.isPending?'Saving…':'Save preferences'}</Button>
        </form></Form>
      </section>
    </div>
    <div className="mt-5 flex flex-wrap gap-2">{onboarding?<Button asChild data-testid="button-finish-onboarding"><Link href="/jobhunt">Finish profile<Check className="ml-2 h-4 w-4"/></Link></Button>:<Button variant="outline" asChild><Link href="/jobhunt">Back to JobHunt</Link></Button>}</div>
  </PageFrame>;
}
