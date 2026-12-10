import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowUpRight, Ban, CalendarDays, Check, CheckCheck, ChevronDown, ChevronRight, CircleAlert, Download, FileText,
  Image as ImageIcon, Info, Loader2, LockKeyhole, MessageCircle, Paperclip, Plus, Search, Send, ShieldCheck, Smile, UsersRound, Video, X,
} from 'lucide-react';
import {
  getDownloadSupportGroupAttachmentQueryKey, getGetGuideSupportReviewQueryKey,
  getListEnrollmentsQueryKey, getListSupportGroupMessagesQueryKey, getListSupportGroupsQueryKey, useListEnrollments,
  useAnswerSupportGroupQuestion, useCreateGuideSupportGroup, useDownloadSupportGroupAttachment,
  useDeleteSupportGroupMessage, useEditSupportGroupMessage, useToggleSupportGroupMessageReaction,
  useGetGuideSupportReview, useListSupportGroupMessages, useListSupportGroups,
  useRequestSupportGroupUpload, useSendSupportGroupMessage,
  useUpdateGuideSupportGroupMembers, type GuideSupportLearner, type SupportGroup,
  type SupportGroupMessage, type SupportGroupMember,
  type AnswerSupportGroupQuestionMutationVariables, type CreateGuideSupportGroupMutationVariables,
  type RequestSupportGroupUploadMutationVariables, type SendSupportGroupMessageMutationVariables,
  type SupportGroupMessagesResponse, type Enrollment,
  type UpdateGuideSupportGroupMembersMutationVariables,
  type ChatReactionInputReaction,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { AVATAR_TONES, GroupSidebar, NoGroupSelected, groupTone, initials as groupInitials } from '@/components/support/group-list';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { GroupInfoPanel, SharedSpaceNote, ThreadStatus } from '@/components/support/group-thread';
import { useAuth, errMsg, useTitle } from '@/lib/app';
import { EmptyPanel, ErrorPanel, PageSkeleton } from '@/components/assessment/parts';
import { MessageToolbar, ReactionPills } from '@/components/chat/message-controls';
import { AudioNotePlayer, VoiceNoteRecorder } from '@/components/chat/voice-note';
import { MAX_VOICE_NOTE_BYTES, VOICE_NOTE_TYPES } from '@/components/chat/voice-note-config';
import { markChatRead, sendChatTyping, subscribeChatRealtime } from '@/lib/chat-realtime';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const inputClass = 'min-h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const softButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-bold text-primary transition-colors hover:bg-secondary/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-55';

function stamp(date: string | null | undefined) {
  if (!date) return 'No messages yet';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Date unavailable';
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}
function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function initials(name: string) { return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase(); }
function LoadingCards() { return <div className="grid gap-3 sm:grid-cols-2" aria-label="Loading support groups" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl border border-border bg-card/70" />)}</div>; }

function GroupCard({ group }: { group: SupportGroup }) {
  return <Link href={`/support-groups/${encodeURIComponent(group.id)}`} data-testid={`link-support-group-${group.id}`}
    className="support-enter group min-w-0 rounded-2xl border border-border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-[hsl(var(--support-moss))]/45 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5">
    <span className="flex min-w-0 items-start justify-between gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]"><UsersRound className="h-5 w-5" /></span>
       <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">{group.unreadCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[hsl(var(--support-moss))] px-1.5 text-[10px] text-white" data-testid={`status-support-group-unread-${group.id}`}>{group.unreadCount}</span>}{group.memberCount} members <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
    </span>
    <span className="mt-4 block text-[11px] font-bold uppercase tracking-[.12em] text-[hsl(var(--support-moss))]">{group.courseTitle}</span>
    <span className="mt-1 block break-words font-display text-lg font-black leading-snug text-primary">{group.name}</span>
    <span className="mt-1 block line-clamp-2 text-sm leading-relaxed text-muted-foreground">{group.purpose}</span>
    <span className="mt-4 flex min-w-0 items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
      <span className="min-w-0 truncate">{group.lastMessagePreview || 'A new shared space'}</span>
      <span className="shrink-0">{stamp(group.lastMessageAt)}</span>
    </span>
  </Link>;
}

function SupportLearnerRow({ learner, checked, onChange }: { learner: GuideSupportLearner; checked: boolean; onChange: () => void }) {
  return <label className={`block cursor-pointer rounded-xl border p-3.5 transition-colors ${checked ? 'border-[hsl(var(--support-moss))]/55 bg-[hsl(var(--support-wash))]/70' : 'border-border bg-card hover:bg-secondary/30'}`}>
    <span className="flex min-w-0 items-start gap-3">
      <input aria-label={`Invite ${learner.name}`} type="checkbox" checked={checked} onChange={onChange} className="mt-1 h-4 w-4 shrink-0 accent-[hsl(var(--support-moss))]" data-testid={`checkbox-support-learner-${learner.enrollmentId}`} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5"><span className="font-bold text-primary">{learner.name}</span><span className="text-xs tabular-nums text-muted-foreground">{learner.completedPercent}% complete · {learner.expectedPercent}% expected</span></span>
        <span className="mt-0.5 block break-all text-xs text-muted-foreground">{learner.email} · {learner.hours} hours</span>
        <span className="mt-2 flex flex-wrap gap-1.5">
          {learner.pace.triggered && <span className="rounded-md bg-accent/10 px-2 py-1 text-[11px] font-bold text-foreground">Pace: {Math.abs(learner.pace.deltaDays)} days behind plan</span>}
          {learner.learningChecks.count < learner.learningChecks.minimumChecks
            ? <span className="rounded-md bg-secondary px-2 py-1 text-[11px] font-semibold text-muted-foreground">Learning checks: not enough evidence ({learner.learningChecks.count}/{learner.learningChecks.minimumChecks})</span>
            : learner.learningChecks.triggered && <span className="rounded-md bg-[hsl(var(--support-wash))] px-2 py-1 text-[11px] font-bold text-[hsl(var(--support-moss))]">Learning checks: {learner.learningChecks.securePercent ?? 0}% secure</span>}
        </span>
        {learner.reasons.length > 0 && <span className="mt-2 block text-xs leading-relaxed text-muted-foreground">{learner.reasons.join(' · ')}</span>}
      </span>
    </span>
  </label>;
}

export function GuideSupportPage() {
  useTitle('Course support');
  const { user, isLoading: authLoading } = useAuth();
  const [courseId, setCourseId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [creationStep, setCreationStep] = useState<1 | 2 | 3>(1);
  const [createError, setCreateError] = useState('');
  const [notice, setNotice] = useState('');
  const qc = useQueryClient();
  const reviewParams = courseId ? { courseId } : {};
  const query = useGetGuideSupportReview(reviewParams, { query: { enabled: !!user?.isGuide, queryKey: getGetGuideSupportReviewQueryKey(reviewParams) } });
  const groups = useListSupportGroups({ query: { enabled: !!user?.isGuide, queryKey: getListSupportGroupsQueryKey() } });
  const create = useCreateGuideSupportGroup();
  const review = query.data;
  useEffect(() => { if (review?.selectedCourseId && !courseId) setCourseId(review.selectedCourseId); }, [review?.selectedCourseId, courseId]);
  const selectedMembers = useMemo(() => review?.learners.filter((learner) => selected.includes(learner.enrollmentId)) ?? [], [review?.learners, selected]);

  async function createGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setCreateError(''); setNotice('');
    if (!review?.selectedCourseId || selected.length < 2 || selected.length > 20) { setCreateError('Choose a course and 2 to 20 learners. You decide who to invite.'); return; }
    try {
      const selectedCourseId = review.selectedCourseId;
      const variables: CreateGuideSupportGroupMutationVariables = { data: { courseId: selectedCourseId, name: name.trim(), purpose: purpose.trim(), enrollmentIds: selected } };
      const group = await create.mutateAsync(variables);
      await Promise.all([qc.invalidateQueries({ queryKey: getListSupportGroupsQueryKey() }), qc.invalidateQueries({ queryKey: getGetGuideSupportReviewQueryKey({ courseId: selectedCourseId }) })]);
      setSelected([]); setName(''); setPurpose(''); setFormOpen(false); setNotice(`“${group.name}” is ready. The selected learners were invited.`);
    } catch (error) { setCreateError(errMsg(error)); }
  }
  if (authLoading) return <main className="mx-auto max-w-6xl p-4 sm:p-8"><PageSkeleton /></main>;
  if (!user) return <main className="mx-auto max-w-4xl p-4 sm:p-8"><EmptyPanel title="Sign in to review course support" icon={<LockKeyhole className="h-6 w-6" />}><p>Guide access is needed to review course signals and invite learners.</p><Button asChild variant="outline" className="mt-4"><Link href="/login">Sign in</Link></Button></EmptyPanel></main>;
  if (!user.isGuide) return <main className="mx-auto max-w-4xl p-4 sm:p-8"><EmptyPanel title="Guide access required" icon={<ShieldCheck className="h-6 w-6" />}><p>This workspace is for authorised guides.</p></EmptyPanel></main>;
  return <main className="mx-auto max-w-6xl space-y-6 p-3 pb-24 sm:space-y-7 sm:p-7">
    <header className="support-enter rounded-[1.5rem] border border-primary/10 bg-card">
      <div className="rounded-t-[1.5rem] bg-primary px-5 py-6 text-primary-foreground sm:px-8 sm:py-8">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.15em] text-[hsl(var(--turmeric))]"><ShieldCheck className="h-4 w-4" /> Guide workspace</p>
        <h1 className="mt-2 font-display text-3xl font-black sm:text-4xl">A timely check-in can help.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-primary-foreground/80">Review course activity, then decide whether a shared group would be useful. These signals describe course activity, not a learner’s ability.</p>
      </div>
       <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
         <label className="block min-w-0 flex-1"><span className="mb-1.5 block text-sm font-bold text-primary">Course to review</span><select value={courseId} onChange={(e) => { setCourseId(e.target.value); setSelected([]); setCreationStep(1); setCreateError(''); }} className={inputClass} data-testid="select-support-course"><option value="">Choose a course</option>{review?.supportedCourses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
         <Button type="button" onClick={() => { setFormOpen((open) => !open); setCreationStep(1); }} disabled={!review?.supportedCourses.length} className="min-h-11 w-full sm:w-auto" data-testid="button-create-support-group"><Plus className="mr-2 h-4 w-4" />{formOpen ? 'Close group form' : 'Create a group'}</Button>
      </div>
    </header>
    {notice && <p role="status" className="flex items-start gap-2 rounded-xl border border-[hsl(var(--support-moss))]/25 bg-[hsl(var(--support-wash))]/70 p-3.5 text-sm text-[hsl(var(--support-moss))]" data-testid="status-support-created"><Check className="mt-0.5 h-4 w-4 shrink-0" />{notice}</p>}
     {formOpen && <section className="support-enter rounded-2xl border border-[hsl(var(--support-moss))]/30 bg-[hsl(var(--support-wash))]/35 p-4 sm:p-5" aria-labelledby="create-support-heading">
       <div className="flex flex-col gap-4 border-b border-[hsl(var(--support-moss))]/15 pb-4 sm:flex-row sm:items-start sm:justify-between">
         <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-card text-[hsl(var(--support-moss))]"><UsersRound className="h-5 w-5" /></span><div><h2 id="create-support-heading" className="font-display text-lg font-black text-primary">Create a course group</h2><p className="mt-1 text-sm leading-relaxed text-muted-foreground">You choose the course, every member and the shared purpose. No one is added automatically.</p></div></div>
         <ol className="grid grid-cols-3 gap-1 text-center text-[11px] sm:w-[24rem]" aria-label="Group creation steps">
           {(['Course', 'Learners', 'Details'] as const).map((label, index) => <li key={label} aria-current={creationStep === index + 1 ? 'step' : undefined} className={`rounded-lg px-2 py-2 font-bold ${creationStep === index + 1 ? 'bg-primary text-primary-foreground' : creationStep > index + 1 ? 'bg-card text-[hsl(var(--support-moss))]' : 'bg-card/60 text-muted-foreground'}`}><span className="mr-1">{index + 1}.</span>{label}</li>)}
         </ol>
       </div>
       <form onSubmit={createGroup} className="mt-4 space-y-4">
         {creationStep === 1 && <div className="max-w-xl space-y-3">
           <div><h3 className="text-sm font-bold text-primary">Step 1 · Confirm the course</h3><p className="mt-1 text-xs text-muted-foreground">Use the course selector above. Group members must be assigned to the same course.</p></div>
           <p className="rounded-xl border border-border bg-card px-3 py-3 text-sm font-semibold text-primary">{review?.supportedCourses.find((course) => course.id === courseId)?.title || 'Choose a course above to continue'}</p>
         </div>}
         {creationStep === 2 && <div className="space-y-3">
           <div className="flex flex-wrap items-baseline justify-between gap-2"><div><h3 className="text-sm font-bold text-primary">Step 2 · Choose learners</h3><p className="mt-1 text-xs text-muted-foreground">Select 2–20 learners. Review the course evidence, then make your own decision.</p></div><span className="text-xs font-bold text-[hsl(var(--support-moss))]">{selected.length} selected</span></div>
           <div className="grid gap-2 md:grid-cols-2">{review?.learners.map((learner) => <SupportLearnerRow key={learner.enrollmentId} learner={learner} checked={selected.includes(learner.enrollmentId)} onChange={() => setSelected((prev) => prev.includes(learner.enrollmentId) ? prev.filter((id) => id !== learner.enrollmentId) : prev.length < 20 ? [...prev, learner.enrollmentId] : prev)} />)}</div>
           <p className="rounded-xl border border-border bg-card/80 p-3 text-xs leading-relaxed text-muted-foreground"><strong className="text-primary">Reading the evidence:</strong> Pace compares progress with the course plan. Learning checks show recorded course work only. Fewer than {review?.learners[0]?.learningChecks.minimumChecks ?? 3} checks is insufficient evidence, not a support flag.</p>
         </div>}
         {creationStep === 3 && <div className="grid gap-3 sm:grid-cols-2">
           <div className="sm:col-span-2"><h3 className="text-sm font-bold text-primary">Step 3 · Give the group a name and purpose</h3><p className="mt-1 text-xs text-muted-foreground">{selected.length} learners invited · {review?.supportedCourses.find((c) => c.id === review.selectedCourseId)?.title}</p></div>
           <label className="block"><span className="mb-1.5 block text-sm font-semibold">Group name</span><input required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="For example, Project planning circle" data-testid="input-support-group-name" /></label>
           <label className="block"><span className="mb-1.5 block text-sm font-semibold">Shared purpose</span><input required minLength={10} maxLength={500} value={purpose} onChange={(e) => setPurpose(e.target.value)} className={inputClass} placeholder="What could the group work through together?" data-testid="input-support-group-purpose" /></label>
           <div className="sm:col-span-2 rounded-xl border border-border bg-card p-3">
             <h4 className="text-xs font-bold text-primary">Confirm invited learners</h4>
             <ul className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="list-support-group-invite-preview">
               {selectedMembers.map((learner) => <li key={learner.enrollmentId} className="flex min-w-0 items-center gap-2 rounded-lg bg-background px-3 py-2">
                 <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[hsl(var(--support-wash))] text-xs font-bold text-[hsl(var(--support-moss))]">{initials(learner.name)}</span>
                 <span className="min-w-0"><span className="block truncate text-sm font-semibold text-primary">{learner.name}</span><span className="block truncate text-xs text-muted-foreground">{learner.email}</span></span>
               </li>)}
             </ul>
             <button type="button" className="mt-2 min-h-10 rounded-lg px-2 text-xs font-bold text-[hsl(var(--support-moss))] hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setCreationStep(2)} data-testid="button-edit-support-group-members">Edit learner selection</button>
           </div>
         </div>}
         {createError && <p className="text-sm text-destructive" role="alert" data-testid="status-create-group-error">{createError}</p>}
         <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[hsl(var(--support-moss))]/15 pt-3">
           <button type="button" className={softButton} onClick={() => { if (creationStep === 1) { setFormOpen(false); setCreateError(''); } else setCreationStep((creationStep - 1) as 1 | 2 | 3); }} data-testid="button-group-step-back">{creationStep === 1 ? 'Cancel' : 'Back'}</button>
           {creationStep < 3 ? <Button type="button" className="min-h-11" disabled={creationStep === 1 ? !courseId || query.isLoading || review?.selectedCourseId !== courseId : selected.length < 2} onClick={() => { setCreateError(''); setCreationStep((creationStep + 1) as 1 | 2 | 3); }} data-testid="button-group-step-next">{creationStep === 1 ? 'Choose learners' : 'Review group details'}</Button>
             : <Button type="submit" disabled={create.isPending || selected.length < 2 || review?.selectedCourseId !== courseId} className="min-h-11" data-testid="button-save-support-group">{create.isPending ? 'Creating group…' : 'Create group and invite selected learners'}</Button>}
         </div>
       </form>
     </section>}
    <section aria-labelledby="signals-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-[.13em] text-[hsl(var(--support-moss))]">Course review</p><h2 id="signals-heading" className="mt-1 font-display text-xl font-black text-primary">Support signals</h2><p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">A review prompt appears when one or both signals apply: pace is at least 7 days behind, or at least 3 recorded study checks are fewer than 50% secure. This is a prompt for a human check-in, not a diagnosis or fixed label.</p></div>{review && <span className="text-xs text-muted-foreground">{review.learners.filter((l) => l.needsSupportReview).length} learners marked for review</span>}</div>
      {query.isLoading ? <div className="space-y-2" aria-busy="true" aria-label="Loading course support review">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-card" />)}</div>
        : query.isError ? <ErrorPanel title="Course support review did not load" message={errMsg(query.error)} onRetry={() => void query.refetch()} />
          : !courseId ? <div className="rounded-2xl border border-dashed border-border bg-card p-7 text-center"><CircleAlert className="mx-auto h-5 w-5 text-[hsl(var(--support-moss))]" /><p className="mt-2 font-bold text-primary">Choose a course to review</p><p className="mt-1 text-sm text-muted-foreground">The course list will appear after the review loads.</p></div>
            : !review?.learners.length ? <EmptyPanel title="No learners in this course view" icon={<UsersRound className="h-6 w-6" />}><p>There are no learner records to review for this course.</p></EmptyPanel>
              : <div className="space-y-2">{review.learners.map((learner) => <article key={learner.enrollmentId} className="rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid={`card-support-learner-${learner.enrollmentId}`}>
                <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[hsl(var(--support-wash))] font-bold text-[hsl(var(--support-moss))]">{initials(learner.name)}</span><div className="min-w-0"><h3 className="break-words font-bold text-primary">{learner.name}</h3><p className="break-all text-xs text-muted-foreground">{learner.email} · {learner.hours} hour pathway</p></div></div><span className={`rounded-lg px-3 py-1.5 text-xs font-bold ${learner.needsSupportReview ? 'bg-accent/10 text-foreground' : 'bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]'}`}>{learner.needsSupportReview ? 'Review may help' : 'No current review signal'}</span></div>
                <div className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                  <div><p className="text-xs font-bold text-primary">Progress against course plan</p><p className="mt-1 text-sm text-muted-foreground">{learner.completedPercent}% complete · {learner.expectedPercent}% expected · {learner.pace.status.replace(/_/g, ' ')}</p>{learner.pace.triggered && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">The current pace is {Math.abs(learner.pace.deltaDays)} days behind the plan threshold of {learner.pace.thresholdDays} days. Ask about timing or barriers before deciding what support fits.</p>}</div>
                  <div><p className="text-xs font-bold text-primary">Learning checks</p><p className="mt-1 text-sm text-muted-foreground">{learner.learningChecks.count} checks · {learner.learningChecks.secureCount} secure · {learner.learningChecks.nonSecureCount} still developing</p>{learner.learningChecks.count < learner.learningChecks.minimumChecks ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Insufficient evidence: the sample is below {learner.learningChecks.minimumChecks} checks. This is not a support flag.</p> : <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{learner.learningChecks.securePercent ?? 0}% secure against a {learner.learningChecks.requiredSecurePercent}% review threshold. This describes checks, not ability.</p>}</div>
                </div>
                {!!learner.reasons.length && <p className="mt-3 rounded-xl bg-secondary/45 px-3 py-2.5 text-xs leading-relaxed text-foreground"><strong>Observed reasons:</strong> {learner.reasons.join(' · ')}</p>}
              </article>)}</div>}
    </section>
    <section className="space-y-3" aria-labelledby="groups-managed-heading"><div className="flex items-end justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-[.13em] text-accent">Private spaces</p><h2 id="groups-managed-heading" className="mt-1 font-display text-xl font-black text-primary">Groups you guide</h2></div><Link href="/support-groups" className="text-sm font-bold text-[hsl(var(--support-moss))] underline underline-offset-4">View all groups</Link></div>
      {groups.isLoading ? <LoadingCards /> : groups.isError ? <ErrorPanel title="Your groups did not load" message={errMsg(groups.error)} onRetry={() => void groups.refetch()} /> : !groups.data?.length ? <div className="rounded-2xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">Groups you create will appear here. A guide creates each group after reviewing the course context and choosing its members.</div> : <div className="grid gap-3 sm:grid-cols-2">{groups.data.map((group) => <GroupCard key={group.id} group={group} />)}</div>}
    </section>
  </main>;
}

function GroupAttachment({ attachment, onError, onPreview }: { attachment: SupportGroupMessage['attachments'][number]; onError: (message: string) => void; onPreview: (url: string, name: string) => void }) {
  // Images load straight into the chat as thumbnails, as in a phone messenger; documents download on tap.
  const query = useDownloadSupportGroupAttachment(attachment.id, { query: { enabled: attachment.isImage, staleTime: Infinity, queryKey: getDownloadSupportGroupAttachmentQueryKey(attachment.id) } });
  const [thumb, setThumb] = useState('');
  useEffect(() => {
    if (!attachment.isImage || !query.data) return;
    const url = URL.createObjectURL(query.data);
    setThumb(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment.isImage, query.data]);
  async function open() {
    onError('');
    try {
      const blob = attachment.isImage && query.data ? query.data : (await query.refetch()).data;
      if (!blob) throw new Error('This file could not be opened. Try again.');
      const url = URL.createObjectURL(blob);
      if (attachment.isImage) onPreview(url, attachment.fileName);
      else {
        const a = document.createElement('a'); a.href = url; a.download = attachment.fileName; a.rel = 'noopener'; a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      }
    } catch (error) { onError(errMsg(error)); }
  }
  if (attachment.isImage && !query.isError) return <button type="button" onClick={() => void open()} aria-label={`View image ${attachment.fileName}`} className="block w-72 max-w-full overflow-hidden rounded-xl bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`button-open-group-attachment-${attachment.id}`}>
    {thumb ? <img src={thumb} alt={attachment.fileName} className="max-h-72 w-full object-cover" />
      : <span className="grid h-44 w-full animate-pulse place-items-center text-xs text-muted-foreground"><ImageIcon className="h-6 w-6" /><span className="sr-only">Loading image</span></span>}
  </button>;
  const ext = (attachment.fileName.split('.').pop() ?? '').slice(0, 4).toUpperCase();
  return <button type="button" onClick={() => void open()} disabled={query.isFetching} className="flex w-72 max-w-full items-center gap-3 rounded-xl bg-background/70 p-2.5 text-left transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70" data-testid={`button-open-group-attachment-${attachment.id}`}>
    <span className="grid h-10 w-9 shrink-0 place-items-center rounded-md bg-[hsl(var(--support-moss))] text-[9px] font-black text-white">{attachment.isImage ? <ImageIcon className="h-4 w-4" /> : ext || <FileText className="h-4 w-4" />}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-foreground">{attachment.fileName}</span><span className="block text-[11px] text-muted-foreground">{formatBytes(attachment.size)}{ext ? ` · ${ext}` : ''}</span></span>
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border text-muted-foreground">{query.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}<span className="sr-only">{query.isFetching ? 'Opening file' : `Download ${attachment.fileName}`}</span></span>
  </button>;
}

function GroupAudioNote({ attachment }: { attachment: SupportGroupMessage['attachments'][number] }) {
  const query = useDownloadSupportGroupAttachment(attachment.id, { query: { enabled: false, queryKey: getDownloadSupportGroupAttachmentQueryKey(attachment.id) } });
  async function loadAudio() {
    const result = await query.refetch();
    if (!result.data) throw new Error('This voice note could not be loaded.');
    return result.data;
  }
  return <AudioNotePlayer id={attachment.id} label={attachment.fileName} load={loadAudio} />;
}

function QuestionThread({ question, messages, groupId }: { question: SupportGroupMessage; messages: SupportGroupMessage[]; groupId: string }) {
  const answer = useAnswerSupportGroupQuestion();
  const qc = useQueryClient();
  const [response, setResponse] = useState('');
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const responses = messages.filter((m) => m.replyToMessageId === question.id);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); const clean = (question.question?.type === 'multiple_choice' ? choice : response).trim(); if (!clean) return;
    setError(''); setSaved(false);
    try {
      const variables: AnswerSupportGroupQuestionMutationVariables = { groupId, questionId: question.id, data: { response: clean } };
      const savedMessage = await answer.mutateAsync(variables);
      qc.setQueryData<SupportGroupMessagesResponse>(getListSupportGroupMessagesQueryKey(groupId), (current) => {
        if (!current) return current;
        const updated = current.messages.filter((message) => message.id !== savedMessage.id);
        updated.push(savedMessage);
        updated.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
        return { ...current, messages: updated };
      });
      setResponse(''); setChoice(''); setSaved(true);
    }
    catch (cause) { setError(errMsg(cause)); }
  }
  const choices = question.question?.options ?? [];
  return <article className="support-message w-full max-w-3xl rounded-2xl border border-[hsl(var(--support-moss))]/25 bg-card shadow-sm" data-testid={`support-question-${question.id}`}>
    <div className="border-b border-[hsl(var(--support-moss))]/15 bg-[hsl(var(--support-wash))]/55 px-4 py-3 sm:px-5">
      <p className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--support-moss))]"><MessageCircle className="h-4 w-4" /> A question to think through · not graded</p>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm font-semibold leading-relaxed text-foreground">{question.body}</p><p className="mt-2 text-xs text-muted-foreground">{question.senderName} · {stamp(question.createdAt)}</p>
    </div>
    <div className="space-y-3 p-4 sm:p-5">
      {responses.map((item) => <div key={item.id} className="rounded-xl border border-border bg-background p-3"><div className="flex flex-wrap justify-between gap-2 text-xs"><strong className="text-primary">{item.senderName}</strong><time className="text-muted-foreground">{stamp(item.createdAt)}</time></div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{item.body}</p></div>)}
      <form onSubmit={submit} className="space-y-2">
        <label className="block text-xs font-bold text-primary" htmlFor={`reply-${question.id}`}>Your thinking</label>
        {question.question?.type === 'multiple_choice' ? <select id={`reply-${question.id}`} value={choice} onChange={(e) => setChoice(e.target.value)} className={inputClass}><option value="">Choose an option</option>{choices.map((option, i) => <option key={`${i}-${option}`} value={option}>{option}</option>)}</select>
          : <textarea id={`reply-${question.id}`} value={response} onChange={(e) => setResponse(e.target.value)} maxLength={3000} rows={3} className={inputClass} placeholder="Share your response with the group" />}
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[11px] text-muted-foreground">Responses are for learning, not grading.</span><Button type="submit" disabled={answer.isPending || !(question.question?.type === 'multiple_choice' ? choice : response.trim())} className="min-h-11" data-testid={`button-answer-group-question-${question.id}`}>{answer.isPending ? 'Sending…' : 'Share response'}</Button></div>
      </form>
      {saved && <p role="status" className="text-xs font-semibold text-[hsl(var(--support-moss))]">Your response is shared with the group.</p>}{error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  </article>;
}

const NAME_TONES = ['text-[hsl(var(--support-moss))]', 'text-primary', 'text-[hsl(var(--ledger))]'];
function nameTone(id: string) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return NAME_TONES[h % NAME_TONES.length]; }
function clock(iso: string) { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }

function MessageItem({ message, own, firstInRun, groupId, messages, onReply, onJump, onSaveEdit, onDelete, onReact, onPreview, busy }: {
  message: SupportGroupMessage;
  own: boolean;
  /** First message of a run from one sender: shows the name, avatar and bubble tail. */
  firstInRun: boolean;
  groupId: string;
  messages: SupportGroupMessage[];
  onReply: (message: SupportGroupMessage) => void;
  onJump: (messageId: string) => void;
  onSaveEdit: (messageId: string, body: string) => Promise<void>;
  onDelete: (messageId: string) => Promise<void>;
  onReact: (messageId: string, reaction: ChatReactionInputReaction) => void;
  onPreview: (url: string, name: string) => void;
  busy: boolean;
}) {
  const [attachmentError, setAttachmentError] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  useEffect(() => { if (!editing) setDraft(message.body); }, [editing, message.body]);
  if (message.kind === 'question_response') return null;
  const replyPreview = messages.find((item) => item.id === message.replyToMessageId);
  async function saveEdit() {
    if (!draft.trim() || draft.trim() === message.body) { setEditing(false); return; }
    try { await onSaveEdit(message.id, draft.trim()); setEditing(false); } catch { /* Keep the draft open; the chat shows the error. */ }
  }
  if (message.kind === 'question') return <div id={`group-message-${message.id}`} className="support-message group relative mx-auto mt-2 w-full max-w-3xl rounded-2xl">
    <QuestionThread question={message} messages={messages} groupId={groupId} />
    {!message.deletedAt && <ReactionPills messageId={message.id} values={message.reactions} onToggle={(reaction) => onReact(message.id, reaction)} disabled={busy} />}
    {!message.deletedAt && <MessageToolbar floating className="right-3" messageId={message.id} canReply onReply={() => onReply(message)} canEdit={false} canDelete={false} onEdit={() => {}} onDelete={async () => {}} onReact={(reaction) => onReact(message.id, reaction)} busy={busy} />}
  </div>;
  const plainText = !message.deletedAt && !editing && message.kind === 'text' && !!message.body && !message.attachments.length;
  const meta = <span className="flex items-center justify-end gap-1 whitespace-nowrap text-[10px] leading-none text-muted-foreground">
    {message.editedAt && !message.deletedAt && <span>Edited</span>}
    <time className="tabular-nums" dateTime={message.createdAt} title={stamp(message.createdAt)}>{clock(message.createdAt)}</time>
    {own && !message.deletedAt && <span className="inline-flex" title={message.readByCount > 0 ? `Seen by ${message.readByCount}` : 'Sent'} data-testid={`status-group-read-${message.id}`}>
      {message.readByCount > 0 ? <CheckCheck className="h-3.5 w-3.5 text-[hsl(var(--ledger))]" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
      <span className="sr-only">{message.readByCount > 0 ? `Seen by ${message.readByCount}` : 'Sent'}</span>
    </span>}
  </span>;
  const bubbleTone = own ? 'bg-[hsl(var(--support-wash))]' : 'bg-card';
  return <div id={`group-message-${message.id}`} className={`flex w-full items-start gap-2 ${own ? 'justify-end' : 'justify-start'} ${firstInRun ? 'mt-2.5' : ''}`} data-testid={`support-message-row-${message.id}`}>
    {!own && (firstInRun
      ? <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[10px] font-black ${AVATAR_TONES[parseInt(message.senderId.replace(/\D/g, '').slice(-3) || '0', 10) % AVATAR_TONES.length]}`} aria-hidden="true">{initials(message.senderName)}</span>
      : <span className="w-8 shrink-0" aria-hidden="true" />)}
    <article className={`support-message group relative w-fit min-w-[6rem] max-w-[min(36rem,calc(100%-2.5rem))] rounded-xl px-2.5 py-1.5 shadow-[0_1px_1.5px_hsl(232_30%_20%/.13)] ${bubbleTone} ${firstInRun ? (own ? 'rounded-tr-none' : 'rounded-tl-none') : ''}`} data-testid={`support-message-${message.id}`}>
      {firstInRun && <span aria-hidden="true" className={`absolute top-0 h-3 w-2 ${bubbleTone} ${own ? '-right-2 [clip-path:polygon(0_0,100%_0,0_100%)]' : '-left-2 [clip-path:polygon(0_0,100%_0,100%_100%)]'}`} />}
      {own ? <span className="sr-only">You</span> : firstInRun && <p className={`mb-0.5 text-xs font-bold ${nameTone(message.senderId)}`}>{message.senderName}{message.senderRole === 'guide' && <span className="ml-1.5 rounded bg-primary/10 px-1 py-px text-[10px] font-bold text-primary">Guide</span>}</p>}
      {message.replyToMessageId && <button type="button" onClick={() => onJump(message.replyToMessageId!)} className="mb-1 block w-full min-w-0 rounded-lg border-l-4 border-[hsl(var(--support-moss))] bg-foreground/[.05] px-2.5 py-1.5 text-left text-xs hover:bg-foreground/[.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`quote-group-message-${message.id}`}>
        <span className="font-bold text-[hsl(var(--support-moss))]">{replyPreview?.senderName ?? 'Earlier message'}</span>
        <span className="mt-0.5 line-clamp-2 block text-muted-foreground">{replyPreview?.deletedAt ? 'This message was deleted.' : replyPreview?.body || (replyPreview?.attachments.length ? 'Attachment' : 'Message')}</span>
      </button>}
      {message.deletedAt ? <p className="flex items-center gap-1.5 text-sm italic text-muted-foreground" data-testid={`text-group-deleted-${message.id}`}><Ban className="h-3.5 w-3.5" />This message was deleted.</p>
        : editing ? <div className="w-[min(30rem,70vw)] space-y-2 py-1">
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={5000} rows={3} autoFocus aria-label="Edit message" data-testid={`input-edit-group-message-${message.id}`} className="min-h-20 w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" size="sm" onClick={() => { setEditing(false); setDraft(message.body); }} disabled={busy} data-testid={`button-cancel-group-edit-${message.id}`}>Cancel</Button><Button type="button" size="sm" onClick={() => void saveEdit()} disabled={busy || !draft.trim()} data-testid={`button-save-group-edit-${message.id}`}>{busy ? 'Saving…' : 'Save'}</Button></div>
        </div>
        : message.kind === 'meeting' ? <div className="mt-0.5 w-72 max-w-full rounded-xl bg-background/75 p-3">
          <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]"><Video className="h-5 w-5" /></span><div className="min-w-0 flex-1"><p className="font-bold text-primary">Group Meet</p>{message.meetingStartsAt && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />{stamp(message.meetingStartsAt)}</p>}{message.meetingAgenda && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{message.meetingAgenda}</p>}</div></div>
          {message.meetingUrl && <a href={message.meetingUrl} target="_blank" rel="noreferrer" className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[hsl(var(--support-moss))] px-4 text-sm font-bold text-white hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`link-join-group-meet-${message.id}`}>Join Meet <ArrowUpRight className="h-4 w-4" /></a>}
        </div> : null}
      {!message.deletedAt && !editing && message.attachments.length > 0 && <div className="mt-0.5 space-y-1.5">{message.attachments.map((file) => <div key={file.id} className="min-w-0">{file.contentType.startsWith('audio/')
        ? <GroupAudioNote attachment={file} />
        : <GroupAttachment attachment={file} onError={setAttachmentError} onPreview={onPreview} />}</div>)}</div>}
      {!message.deletedAt && !editing && message.kind === 'text' && message.body && <p className={`flow-root whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground ${message.attachments.length ? 'mt-1.5' : ''}`}>
        {message.body}
        {plainText && <span className="relative top-1.5 float-right ml-3">{meta}</span>}
      </p>}
      {attachmentError && <p role="alert" className="mt-1.5 text-xs text-destructive">{attachmentError}</p>}
      {!plainText && <div className="mt-1">{meta}</div>}
      {!message.deletedAt && <ReactionPills messageId={message.id} values={message.reactions} onToggle={(reaction) => onReact(message.id, reaction)} disabled={busy} />}
      {!message.deletedAt && !editing && <MessageToolbar floating className={own ? 'right-2' : 'left-2'} messageId={message.id} canReply onReply={() => onReply(message)} canEdit={own && message.kind === 'text'} canDelete={own && message.kind === 'text'} onEdit={() => { setDraft(message.body); setEditing(true); }} onDelete={() => onDelete(message.id)} onReact={(reaction) => onReact(message.id, reaction)} busy={busy} />}
    </article>
  </div>;
}

function MemberPanel({ group, members, onUpdate }: { group: SupportGroup; members: SupportGroupMember[]; onUpdate: (add: string[], remove: string[]) => Promise<void> }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const review = useGetGuideSupportReview({ courseId: group.courseId }, { query: { enabled: group.canManageMembers, queryKey: getGetGuideSupportReviewQueryKey({ courseId: group.courseId }) } });
  const candidates = review.data?.learners.filter((learner) => !members.some((m) => m.enrollmentId === learner.enrollmentId)) ?? [];
  async function submit(event: React.FormEvent) { event.preventDefault(); setError(''); setSaved(false); try { await onUpdate(selected, removed); setSelected([]); setRemoved([]); setSaved(true); } catch (cause) { setError(errMsg(cause)); } }
  if (!group.canManageMembers) return <div className="rounded-xl border border-border bg-background p-4"><p className="flex items-center gap-2 text-sm font-bold text-primary"><LockKeyhole className="h-4 w-4 text-[hsl(var(--support-moss))]" /> Group membership is private</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Only the creating guide can change the member list.</p></div>;
  return <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-background p-4" data-testid="form-manage-group-members">
    <h3 className="font-bold text-primary">Manage members</h3><p className="text-xs leading-relaxed text-muted-foreground">Only you, as the creating guide, can add or remove learners.</p>
    <div className="space-y-2">{members.map((member) => <label key={member.userId} className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-card px-3 text-sm"><input type="checkbox" checked={removed.includes(member.userId)} onChange={() => setRemoved((prev) => prev.includes(member.userId) ? prev.filter((id) => id !== member.userId) : [...prev, member.userId])} className="h-4 w-4 accent-destructive" /><span className="min-w-0 flex-1 truncate">{member.name}</span><span className="text-xs text-muted-foreground">Remove</span></label>)}</div>
    <div className="block"><p className="mb-1.5 text-xs font-bold">Add learners from this course</p><div className="support-scroll max-h-44 space-y-1 overflow-y-auto">{review.isLoading ? <p className="text-xs text-muted-foreground">Loading learners…</p> : review.isError ? <div className="text-xs text-destructive"><p>Learners could not load.</p><button type="button" onClick={() => void review.refetch()} className="mt-1 min-h-9 rounded-lg px-2 font-bold underline underline-offset-2">Try again</button></div> : candidates.length ? candidates.map((learner) => <label key={learner.enrollmentId} className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-card px-3 text-sm"><input type="checkbox" checked={selected.includes(learner.enrollmentId)} onChange={() => setSelected((prev) => prev.includes(learner.enrollmentId) ? prev.filter((id) => id !== learner.enrollmentId) : prev.length < 20 ? [...prev, learner.enrollmentId] : prev)} className="h-4 w-4 accent-[hsl(var(--support-moss))]" /><span className="min-w-0 flex-1 truncate">{learner.name}</span></label>) : <p className="rounded-lg bg-card p-3 text-xs text-muted-foreground">All assigned learners are already in this group.</p>}</div></div>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}{saved && <p role="status" className="text-xs font-semibold text-[hsl(var(--support-moss))]">Member list updated.</p>}
    <Button type="submit" variant="outline" className="min-h-11 w-full" disabled={selected.length === 0 && removed.length === 0 || review.isLoading} data-testid="button-save-group-members"><Check className="mr-2 h-4 w-4" />Save member changes</Button>
  </form>;
}

const EMOJIS = ['😀', '😂', '😊', '😍', '🤔', '😅', '😮', '😢', '🙏', '👍', '👏', '🙌', '🎉', '🔥', '💯', '❤️', '💡', '✅', '❌', '📌', '📎', '📊', '📚', '✍️'];
const roundIcon = 'grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

function PendingFile({ file, index, onRemove }: { file: File; index: number; onRemove: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return <li className="relative flex min-w-0 max-w-[15rem] items-center gap-2 rounded-xl border border-border bg-background p-1.5 pr-9">
    {url ? <img src={url} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
      : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]"><FileText className="h-5 w-5" /></span>}
    <span className="min-w-0"><span className="block truncate text-xs font-semibold">{file.name}</span><span className="block text-[10px] text-muted-foreground">{formatBytes(file.size)}</span></span>
    <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-destructive" data-testid={`button-remove-group-file-${index}`}><X className="h-3.5 w-3.5" /></button>
  </li>;
}

function GroupComposer({ group, canGuide, afterSend, replyingTo, onClearReply, droppedFiles, onDroppedFilesTaken }: {
  group: SupportGroup;
  canGuide: boolean;
  afterSend: (message: SupportGroupMessage) => void;
  replyingTo: SupportGroupMessage | null;
  onClearReply: () => void;
  /** Files dropped onto the conversation; the composer adds them to the next message. */
  droppedFiles: File[] | null;
  onDroppedFilesTaken: () => void;
}) {
  const send = useSendSupportGroupMessage();
  const upload = useRequestSupportGroupUpload();
  const [mode, setMode] = useState<'text' | 'meeting' | 'question'>('text');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [agenda, setAgenda] = useState('');
  const [questionType, setQuestionType] = useState<'open_response' | 'multiple_choice'>('open_response');
  const [optionsText, setOptionsText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [voiceNote, setVoiceNote] = useState<{ file: File; duration: number } | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingActive = useRef(false);
  const lastTypingSent = useRef(0);
  function setTyping(typing: boolean) {
    if (typing) {
      const now = Date.now();
      if (!typingActive.current || now - lastTypingSent.current > 1200) {
        sendChatTyping({ kind: 'support-group', id: group.id }, true);
        lastTypingSent.current = now;
      }
      typingActive.current = true;
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      typingTimeout.current = setTimeout(() => setTyping(false), 2200);
    } else {
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      typingTimeout.current = null;
      if (typingActive.current) sendChatTyping({ kind: 'support-group', id: group.id }, false);
      typingActive.current = false;
    }
  }
  useEffect(() => () => { if (typingTimeout.current) clearTimeout(typingTimeout.current); }, []);
  // The message box grows with the text, up to about six lines, like a phone messenger.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [body, mode]);
  // Reply focuses the message box.
  useEffect(() => { if (replyingTo) textRef.current?.focus(); }, [replyingTo]);
  function addFiles(list: File[]) {
    if (!list.length) return;
    setError(''); setNotice(''); setMode('text');
    const room = voiceNote ? 4 : 5;
    const merged = [...files];
    for (const file of list) if (!merged.some((f) => f.name === file.name && f.size === file.size)) merged.push(file);
    if (merged.length > room) setError('You can add up to 5 files to one message.');
    setFiles(merged.slice(0, room));
  }
  useEffect(() => {
    if (!droppedFiles) return;
    addFiles(droppedFiles);
    onDroppedFilesTaken();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [droppedFiles]);
  function insertEmoji(emoji: string) {
    const el = textRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + emoji + body.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + emoji.length, start + emoji.length); });
  }
  async function post(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!body.trim() && mode === 'text' && !files.length && !voiceNote) { setError('Write a message, attach a file or record a voice note first.'); return; }
    if (mode === 'meeting') {
      try { const parsed = new URL(url); if (parsed.protocol !== 'https:' || parsed.hostname !== 'meet.google.com' || parsed.port || parsed.username || parsed.password || !/^\/[a-z0-9-]+\/?$/i.test(parsed.pathname)) throw new Error('Use a valid Google Meet link.'); } catch { setError('Use a valid link from meet.google.com.'); return; }
    }
    const options = optionsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (mode === 'question' && questionType === 'multiple_choice' && (options.length < 2 || options.length > 6 || options.some((option) => option.length > 200) || new Set(options.map((s) => s.toLowerCase())).size !== options.length)) { setError('Add 2–6 different options of 200 characters or less, one on each line.'); return; }
    setBusy(true);
    try {
      const uploadTokens: string[] = [];
      const uploadFiles = [...files, ...(voiceNote ? [voiceNote.file] : [])];
      if (uploadFiles.length > 5) throw new Error('You can add up to 5 files to one message.');
      if (mode === 'text') for (const file of uploadFiles) {
        const isAudio = (VOICE_NOTE_TYPES as readonly string[]).includes(file.type);
        if ((!ACCEPTED.includes(file.type) && !isAudio) || !file.size || file.size > (isAudio ? MAX_VOICE_NOTE_BYTES : MAX_FILE_SIZE)) {
          throw new Error(`${file.name} is not supported. Use a voice note under 5 MB or an image or document under 10 MB.`);
        }
        const uploadVariables: RequestSupportGroupUploadMutationVariables = { groupId: group.id, data: { fileName: file.name, contentType: file.type, size: file.size } };
        const signed = await upload.mutateAsync(uploadVariables);
        const result = await fetch(signed.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
        if (!result.ok) throw new Error(`Upload failed for ${file.name}. Try again.`);
        uploadTokens.push(signed.uploadToken);
      }
      const data = mode === 'text' ? { kind: 'text' as const, ...(body.trim() ? { body: body.trim() } : {}), ...(uploadTokens.length ? { uploadTokens } : {}), ...(replyingTo ? { replyToMessageId: replyingTo.id } : {}) }
        : mode === 'meeting' ? { kind: 'meeting' as const, meetingUrl: url.trim(), ...(startsAt ? { meetingStartsAt: new Date(startsAt).toISOString() } : {}), ...(agenda.trim() ? { meetingAgenda: agenda.trim() } : {}) }
          : { kind: 'question' as const, body: body.trim(), question: { type: questionType, ...(questionType === 'multiple_choice' ? { options } : {}) } };
      const sendVariables: SendSupportGroupMessageMutationVariables = { groupId: group.id, data };
      const savedMessage = await send.mutateAsync(sendVariables);
      afterSend(savedMessage);
      setTyping(false); onClearReply();
      setBody(''); setFiles([]); setVoiceNote(null); setUrl(''); setStartsAt(''); setAgenda(''); setOptionsText('');
      if (inputRef.current) inputRef.current.value = '';
      if (imageInputRef.current) imageInputRef.current.value = '';
      // Text messages confirm themselves with a tick on the bubble; guide actions say what happened.
      if (mode !== 'text') { setNotice(mode === 'question' ? 'Question shared. It is for learning, not grading.' : 'Meet details posted to the group.'); setMode('text'); }
      textRef.current?.focus();
    } catch (cause) { setError(errMsg(cause)); }
    finally { setBusy(false); }
  }
  const sending = busy || send.isPending || upload.isPending;
  const sendLabel = sending ? 'Sending…' : mode === 'question' ? 'Share question' : mode === 'meeting' ? 'Post Meet details' : 'Send message';
  const hasContent = mode !== 'text' || !!body.trim() || files.length > 0 || !!voiceNote;
  return <form onSubmit={post} className="space-y-2 border-t border-border bg-card px-2 py-2 sm:px-3" data-testid="form-group-message">
    {replyingTo && <div className="flex items-center gap-3 rounded-xl border-l-4 border-[hsl(var(--support-moss))] bg-[hsl(var(--support-wash))]/55 px-3 py-2" data-testid="banner-reply-to-group-message">
      <div className="min-w-0 flex-1"><p className="text-xs font-bold text-[hsl(var(--support-moss))]">Replying to {replyingTo.senderName}</p><p className="truncate text-xs text-muted-foreground">{replyingTo.deletedAt ? 'This message was deleted.' : replyingTo.body || 'Message'}</p></div>
      <button type="button" onClick={onClearReply} aria-label="Cancel reply" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid="button-cancel-group-reply"><X className="h-4 w-4" /></button>
    </div>}
    {mode !== 'text' && <div className="space-y-3 rounded-2xl border border-[hsl(var(--support-moss))]/20 bg-[hsl(var(--support-wash))]/35 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-primary">{mode === 'meeting' ? <><Video className="h-4 w-4 text-[hsl(var(--support-moss))]" />Share a Google Meet</> : <><MessageCircle className="h-4 w-4 text-[hsl(var(--support-moss))]" />Ask the group a question</>}</p>
        <button type="button" onClick={() => { setMode('text'); setError(''); }} aria-label="Back to message" title="Back to message" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid="button-compose-text"><X className="h-4 w-4" /></button>
      </div>
      {mode === 'meeting' && <div className="grid gap-3 sm:grid-cols-2"><label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-bold">Google Meet link</span><input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} className={inputClass} placeholder="https://meet.google.com/..." data-testid="input-group-meet-url" /></label><label className="block"><span className="mb-1.5 block text-xs font-bold">Date and time</span><input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputClass} data-testid="input-group-meet-date" /></label><label className="block"><span className="mb-1.5 block text-xs font-bold">Agenda</span><input value={agenda} onChange={(e) => setAgenda(e.target.value)} maxLength={1000} className={inputClass} placeholder="What will the group discuss?" data-testid="input-group-meet-agenda" /></label></div>}
      {mode === 'question' && <div className="space-y-3"><label className="block"><span className="mb-1.5 block text-xs font-bold">Question for the group</span><textarea required value={body} onChange={(e) => setBody(e.target.value)} maxLength={1200} rows={3} className={inputClass} placeholder="Invite learners to explain their thinking…" data-testid="input-group-question" /></label><label className="block"><span className="mb-1.5 block text-xs font-bold">Response type</span><select value={questionType} onChange={(e) => setQuestionType(e.target.value as typeof questionType)} className={inputClass} data-testid="select-group-question-type"><option value="open_response">Open response</option><option value="multiple_choice">Choose an option</option></select></label>{questionType === 'multiple_choice' && <label className="block"><span className="mb-1.5 block text-xs font-bold">Options, one per line</span><textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={3} className={inputClass} placeholder={'First option\nSecond option'} data-testid="input-group-question-options" /></label>}<p className="text-xs leading-relaxed text-[hsl(var(--support-moss))]">Responses are shared with group members. This is a formative question, not a grade.</p></div>}
    </div>}
    {mode === 'text' && files.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Files to send" data-testid="list-group-pending-files">{files.map((file, index) => <PendingFile key={`${file.name}-${file.size}`} file={file} index={index} onRemove={() => setFiles((current) => current.filter((_, i) => i !== index))} />)}</ul>}
    {error && <p role="alert" className="px-1 text-xs text-destructive" data-testid="status-group-send-error">{error}</p>}
    {notice && <p role="status" className="px-1 text-xs font-semibold text-[hsl(var(--support-moss))]" data-testid="status-group-send-success">{notice}</p>}
    <input ref={inputRef} type="file" multiple accept={ACCEPTED.join(',')} onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} className="sr-only" tabIndex={-1} aria-hidden="true" id="group-file-input" data-testid="input-group-attachments" />
    <input ref={imageInputRef} type="file" multiple accept={ACCEPTED.filter((type) => type.startsWith('image/')).join(',')} onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="input-group-images" />
    <div className="flex items-end gap-1 sm:gap-1.5">
      {mode === 'text' && !recording && !voiceNote && <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" disabled={sending} aria-label="Attach files" title="Attach files" className={roundIcon} data-testid="button-open-group-attach"><Paperclip className="h-5 w-5" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56 rounded-xl">
            <DropdownMenuItem onSelect={() => imageInputRef.current?.click()} data-testid="button-attach-group-images"><ImageIcon className="h-4 w-4 text-[hsl(var(--support-moss))]" />Photos</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => inputRef.current?.click()} data-testid="button-attach-group-documents"><FileText className="h-4 w-4 text-[hsl(var(--support-moss))]" />Document</DropdownMenuItem>
            {canGuide && <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => { setMode('meeting'); setError(''); }} data-testid="button-compose-meeting"><Video className="h-4 w-4 text-[hsl(var(--support-moss))]" />Google Meet</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { setMode('question'); setError(''); }} data-testid="button-compose-question"><MessageCircle className="h-4 w-4 text-[hsl(var(--support-moss))]" />Ask a question</DropdownMenuItem>
            </>}
            <DropdownMenuSeparator />
            <p className="px-2 py-1.5 text-[11px] text-muted-foreground">Up to 5 files · 10 MB each</p>
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover>
          <PopoverTrigger asChild><button type="button" aria-label="Add an emoji" title="Emoji" className={`${roundIcon} hidden sm:grid`} data-testid="button-open-group-emoji"><Smile className="h-5 w-5" /></button></PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-auto rounded-2xl p-2">
            <div className="grid grid-cols-8 gap-0.5" role="group" aria-label="Choose an emoji">{EMOJIS.map((emoji) => <button key={emoji} type="button" onClick={() => insertEmoji(emoji)} aria-label={`Insert ${emoji}`} className="grid h-9 w-9 place-items-center rounded-lg text-xl transition-transform hover:scale-110 hover:bg-secondary">{emoji}</button>)}</div>
          </PopoverContent>
        </Popover>
        <label className="sr-only" htmlFor="group-message-body">Write a message</label>
        <textarea ref={textRef} id="group-message-body" value={body} rows={1}
          onChange={(e) => { setBody(e.target.value); setTyping(true); }} onBlur={() => setTyping(false)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
          onPaste={(event) => { const pasted = Array.from(event.clipboardData.files); if (pasted.length) { event.preventDefault(); addFiles(pasted); } }}
          maxLength={5000} placeholder="Type a message"
          className="block max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] border border-input bg-background px-4 py-2.5 text-sm leading-6 text-foreground placeholder:text-muted-foreground focus-visible:border-[hsl(var(--support-moss))]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--support-moss))]/15"
          data-testid="input-group-message" />
      </>}
      {mode === 'text' && <VoiceNoteRecorder compact file={voiceNote?.file ?? null} duration={voiceNote?.duration ?? 0} onChange={(file, duration) => setVoiceNote(file ? { file, duration } : null)} onRecordingChange={setRecording} disabled={sending || files.length >= 5} testId="support-group" />}
      {mode !== 'text' && <span className="flex-1" />}
      {!recording && (mode === 'text'
        ? <button type="submit" disabled={sending} title={sendLabel} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-white shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 ${hasContent ? 'bg-[hsl(var(--support-moss))] hover:brightness-95' : 'bg-[hsl(var(--support-moss))]/55'}`} data-testid="button-send-group-message">
          {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5 translate-x-px" aria-hidden />}<span className="sr-only">{sendLabel}</span>
        </button>
        : <Button type="submit" disabled={sending} className="min-h-11 rounded-full bg-[hsl(var(--support-moss))] hover:bg-[hsl(var(--support-moss))]/90" data-testid="button-send-group-message"><Send className="mr-2 h-4 w-4" />{sendLabel}</Button>)}
    </div>
  </form>;
}

function GroupChat({ groupId, infoOpen, enrollments, className = '' }: { groupId: string; infoOpen: boolean; enrollments: Enrollment[]; className?: string }) {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const messageKey = useMemo(() => getListSupportGroupMessagesQueryKey(groupId), [groupId]);
  const groupsKey = useMemo(() => getListSupportGroupsQueryKey(), []);
  const query = useListSupportGroupMessages(groupId, { query: { enabled: !!user && !!groupId, queryKey: messageKey } });
  const manage = useUpdateGuideSupportGroupMembers();
  const editMessage = useEditSupportGroupMessage();
  const deleteMessage = useDeleteSupportGroupMessage();
  const toggleReaction = useToggleSupportGroupMessageReaction();
  const data = query.data;
  const cacheIncomingMessage = useCallback((message: SupportGroupMessage) => {
    if (!user) return;
    let isNew = false;
    qc.setQueryData<SupportGroupMessagesResponse>(messageKey, (current) => {
      if (!current) return current;
      isNew = !current.messages.some((item) => item.id === message.id);
      const messages = current.messages.filter((item) => item.id !== message.id);
      messages.push(message);
      messages.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
      return { ...current, messages };
    });
    const preview = message.deletedAt ? 'Message deleted'
      : message.kind === 'meeting' ? `Google Meet session${message.meetingAgenda ? ` · ${message.meetingAgenda}` : ''}`
        : message.kind === 'question' ? `Learning question · ${message.body.trim().replace(/\s+/g, ' ').slice(0, 130)}`
          : message.kind === 'question_response' ? `Question response · ${message.body.trim().replace(/\s+/g, ' ').slice(0, 130)}`
            : message.body.trim().replace(/\s+/g, ' ').slice(0, 160) || 'Shared an attachment';
    qc.setQueryData<SupportGroup[]>(groupsKey, (current) => current?.map((group) => {
      if (group.id !== groupId) return group;
      const isLatest = !group.lastMessageAt || message.createdAt >= group.lastMessageAt;
      return {
        ...group,
        messageCount: group.messageCount + (isNew ? 1 : 0),
        unreadCount: group.unreadCount + (isNew && message.senderId !== user.id ? 1 : 0),
        ...(isLatest ? { lastMessagePreview: preview, lastMessageAt: message.createdAt } : {}),
      };
    }));
  }, [groupId, groupsKey, messageKey, qc, user]);
  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const seenCount = useRef(0);
  const [showJump, setShowJump] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[] | null>(null);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [replyingTo, setReplyingTo] = useState<SupportGroupMessage | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const [chatActionError, setChatActionError] = useState('');
  const [typingPeers, setTypingPeers] = useState<string[]>([]);
  const typingTimeouts = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview?.url]);

  useEffect(() => {
    if (!groupId || !user) return;
    const room = { kind: 'support-group' as const, id: groupId };
    const unsubscribe = subscribeChatRealtime(user.id, (event) => {
      if (event.type === 'resync' || (event.type === 'connection' && event.reconnected)) {
        void qc.invalidateQueries({ queryKey: messageKey });
        void qc.invalidateQueries({ queryKey: groupsKey });
        return;
      }
      if (event.type === 'support-group.message' && event.groupId === groupId && event.message) {
        const message = event.message as SupportGroupMessage;
        cacheIncomingMessage(message);
        if (message.senderId !== user.id && document.visibilityState === 'visible') {
          markChatRead(room);
          qc.setQueryData<SupportGroup[]>(groupsKey, (current) => current?.map((group) => group.id === groupId ? { ...group, unreadCount: 0 } : group));
        }
        return;
      }
      if (event.type === 'support-group.read' && event.groupId === groupId && typeof event.userId === 'string') {
        const readerId = event.userId;
        qc.setQueryData<SupportGroupMessagesResponse>(messageKey, (current) => current ? ({
          ...current,
          messages: current.messages.map((message) => message.senderId === user.id && readerId !== user.id
            ? { ...message, readByCount: message.readByCount + 1 }
            : message),
        }) : current);
        return;
      }
      if (event.type === 'support-group.typing' && event.groupId === groupId && typeof event.userId === 'string' && typeof event.name === 'string') {
        const typingUserId = event.userId;
        if (typingTimeouts.current.has(typingUserId)) clearTimeout(typingTimeouts.current.get(typingUserId)!);
        if (event.typing) {
          setTypingPeers((current) => current.includes(event.name as string) ? current : [...current, event.name as string]);
          typingTimeouts.current.set(typingUserId, setTimeout(() => {
            setTypingPeers((current) => current.filter((name) => name !== event.name));
            typingTimeouts.current.delete(typingUserId);
          }, 4500));
        } else {
          setTypingPeers((current) => current.filter((name) => name !== event.name));
          typingTimeouts.current.delete(typingUserId);
        }
        return;
      }
      if (event.type === 'support-group.access-revoked' && event.groupId === groupId) {
        setChatActionError('Your access to this support group has changed.');
        setLocation('/support-groups');
      }
    }, room);
    return () => {
      unsubscribe();
      for (const timeout of typingTimeouts.current.values()) clearTimeout(timeout);
      typingTimeouts.current.clear();
    };
  }, [cacheIncomingMessage, groupId, groupsKey, messageKey, qc, setLocation, user]);
  // Scroll the message list itself to the newest message; scrollIntoView would also move the window past the header.
  useEffect(() => { seenCount.current = 0; atBottom.current = true; setUnseen(0); setShowJump(false); }, [groupId]);
  // Like a phone messenger: follow new messages while you are at the bottom, or when you sent them; otherwise
  // count them on the "jump to latest" button instead of pulling you away from what you are reading.
  useEffect(() => {
    const list = listRef.current;
    const messages = data?.messages ?? [];
    if (!list) return;
    const first = seenCount.current === 0;
    const grew = messages.length > seenCount.current;
    seenCount.current = messages.length;
    if (!grew) return;
    if (first || atBottom.current || messages.at(-1)?.senderId === user?.id) {
      list.scrollTo({ top: list.scrollHeight, behavior: first ? 'auto' : 'smooth' });
      setUnseen(0);
    } else setUnseen((count) => count + 1);
  }, [data?.messages, user?.id]);
  function onListScroll() {
    const list = listRef.current;
    if (!list) return;
    atBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    setShowJump(!atBottom.current);
    if (atBottom.current) setUnseen(0);
  }
  function jumpToLatest() { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }); setUnseen(0); }
  function jumpToMessage(messageId: string) {
    const list = listRef.current;
    const target = document.getElementById(`group-message-${messageId}`);
    if (!list || !target) return;
    list.scrollTo({ top: target.offsetTop - list.clientHeight / 3, behavior: 'smooth' });
    target.classList.remove('msg-flash'); void target.offsetWidth; target.classList.add('msg-flash');
  }
  async function saveMessage(messageId: string, body: string) {
    setChatActionError('');
    try { cacheIncomingMessage(await editMessage.mutateAsync({ groupId, messageId, data: { body } })); }
    catch (error) { setChatActionError(errMsg(error)); throw error; }
  }
  async function removeMessage(messageId: string) {
    setChatActionError('');
    try { cacheIncomingMessage(await deleteMessage.mutateAsync({ groupId, messageId })); }
    catch (error) { setChatActionError(errMsg(error)); throw error; }
  }
  async function reactToMessage(messageId: string, reaction: ChatReactionInputReaction) {
    setChatActionError('');
    try {
      const result = await toggleReaction.mutateAsync({ groupId, messageId, data: { reaction } });
      qc.setQueryData<SupportGroupMessagesResponse>(messageKey, (current) => current ? ({
        ...current,
        messages: current.messages.map((message) => message.id === messageId ? { ...message, reactions: result.reactions } : message),
      }) : current);
    }
    catch (error) { setChatActionError(errMsg(error)); }
  }
  async function updateMembers(addEnrollmentIds: string[], removeUserIds: string[]) {
    const variables: UpdateGuideSupportGroupMembersMutationVariables = { groupId, data: { ...(addEnrollmentIds.length ? { addEnrollmentIds } : {}), ...(removeUserIds.length ? { removeUserIds } : {}) } };
    await manage.mutateAsync(variables);
    await qc.invalidateQueries({ queryKey: groupsKey });
  }
  const visibleMessages = (data?.messages ?? []).filter((message) => message.kind !== 'question_response').filter((message) => {
    const term = messageSearch.trim().toLocaleLowerCase();
    if (!term) return true;
    return [message.senderName, message.body, ...message.attachments.map((attachment) => attachment.fileName)]
      .join(' ').toLocaleLowerCase().includes(term);
  });
  const messagesByDay = new Map<string, SupportGroupMessage[]>();
  for (const message of visibleMessages) {
    const date = new Date(message.createdAt);
    const today = new Date(); const yesterday = new Date(Date.now() - 86_400_000);
    const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
    const day = Number.isNaN(date.getTime()) ? 'Earlier' : sameDay(date, today) ? 'Today' : sameDay(date, yesterday) ? 'Yesterday'
      : date.toLocaleDateString('en-IN', { weekday: date.getTime() > Date.now() - 6 * 86_400_000 ? 'long' : undefined, day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
    const items = messagesByDay.get(day) ?? [];
    items.push(message);
    messagesByDay.set(day, items);
  }
  const messageActionsBusy = editMessage.isPending || deleteMessage.isPending || toggleReaction.isPending;
  if (!user) return null;
  const enrollment = data ? enrollments.find((item) => item.course.id === data.group.courseId) : undefined;
  const chatHref = `/support-groups/${encodeURIComponent(groupId)}`;
  const openInfo = () => setLocation(`${chatHref}/info`);
  return <div className={`relative flex min-h-0 min-w-0 flex-col bg-background ${className}`}>
    {query.isLoading ? <div className="flex min-h-[70dvh] flex-1 flex-col lg:min-h-0" aria-label="Loading group conversation" aria-busy="true"><div className="h-16 shrink-0 animate-pulse border-b border-border bg-card" /><div className="chat-wallpaper flex-1" /></div>
      : query.isError || !data ? <div className="p-4"><ErrorPanel title="This group could not be opened" message={errMsg(query.error)} onRetry={() => void query.refetch()} /></div>
        : <>
          {infoOpen && <GroupInfoPanel group={data.group} members={data.members} messages={data.messages} enrollment={enrollment} onClose={() => setLocation(chatHref)}
            manage={data.group.canManageMembers ? <MemberPanel group={data.group} members={data.members} onUpdate={updateMembers} /> : undefined} className="min-h-[70dvh] flex-1 lg:min-h-0" />}
          {/* The chat stays mounted while the info page is open, so a draft or scroll position survives. */}
          <section className={`relative min-h-0 min-w-0 flex-1 flex-col ${infoOpen ? 'hidden' : 'flex'}`} aria-label="Group conversation"
            onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true); } }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setDragging(false); setDroppedFiles(Array.from(event.dataTransfer.files)); }}>
              {dragging && <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-[hsl(var(--support-moss))] bg-[hsl(var(--support-wash))]/90 text-center" aria-hidden="true"><span><Paperclip className="mx-auto h-7 w-7 text-[hsl(var(--support-moss))]" /><span className="mt-2 block font-bold text-primary">Drop files to share them</span><span className="block text-xs text-muted-foreground">Images and documents, up to 5 at a time</span></span></div>}
              <div className="flex min-h-16 shrink-0 items-center gap-1 border-b border-border bg-card px-2 py-1.5 sm:gap-2 sm:px-3">
                <Link href="/support-groups" aria-label="All groups" title="All groups" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden" data-testid="link-back-support-groups"><ArrowLeft className="h-5 w-5" /></Link>
                <h2 className="sr-only">{data.group.name}</h2>
                <button type="button" onClick={openInfo} aria-label={`Open group info for ${data.group.name}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-group-header-info">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-black ${groupTone(data.group.id)}`} aria-hidden>{groupInitials(data.group.name)}</span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2"><span className="truncate font-display font-bold text-primary">{data.group.name}</span><span className="hidden shrink-0 sm:inline-flex"><ThreadStatus group={data.group} /></span></span>
                    {typingPeers.length > 0
                      ? <span className="block truncate text-[11px] font-semibold text-[hsl(var(--support-moss))]">{typingPeers.length === 1 ? `${typingPeers[0]} is typing…` : `${typingPeers.length} people are typing…`}</span>
                      : <span className="block truncate text-[11px] text-muted-foreground">{data.members.length} members · {data.group.guideName} guides this space</span>}
                  </span>
                </button>
                <button type="button" onClick={() => { setMessageSearchOpen((open) => !open); setMessageSearch(''); }} aria-label={messageSearchOpen ? 'Close group message search' : 'Search group messages'} aria-expanded={messageSearchOpen} className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-toggle-group-message-search"><Search className="h-5 w-5" /></button>
                <button type="button" onClick={openInfo} aria-label="Group info and analytics" title="Group info" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-open-group-info"><Info className="h-5 w-5" /></button>
              </div>
              <SharedSpaceNote group={data.group} />
              {messageSearchOpen && <label className="flex min-h-11 items-center gap-2 border-b border-border bg-card px-3 sm:px-4"><Search className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="sr-only">Search messages in this group</span><input autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Search messages, people or files" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" data-testid="input-search-group-messages" />{messageSearch && <button type="button" onClick={() => setMessageSearch('')} aria-label="Clear message search" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary" data-testid="button-clear-group-message-search"><X className="h-4 w-4" /></button>}</label>}
              {chatActionError && <p role="alert" className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-xs font-medium text-destructive" data-testid="status-group-message-action-error">{chatActionError}</p>}
              <div className="relative min-h-0 lg:flex-1">
              <div ref={listRef} onScroll={onListScroll} className="chat-wallpaper support-scroll relative flex h-[52dvh] min-h-72 flex-col gap-1 sm:h-[64dvh] lg:h-full lg:min-h-0 overflow-y-auto px-2.5 pb-3 pt-1 sm:px-5" aria-live="polite">
                {!data.messages.length ? <div className="my-auto rounded-2xl border border-dashed border-border bg-card p-6 text-center"><MessageCircle className="mx-auto h-6 w-6 text-[hsl(var(--support-moss))]" /><p className="mt-3 font-bold text-primary">A quiet start</p><p className="mt-1 text-sm leading-relaxed text-muted-foreground">Share a useful question, resource or next step with the group.</p></div>
                  : !visibleMessages.length ? <div className="m-auto py-10 text-center"><Search className="mx-auto h-6 w-6 text-muted-foreground" /><p className="mt-3 text-sm font-semibold text-primary">No messages found</p><p className="mt-1 text-xs text-muted-foreground">Try another word or file name.</p></div>
                    : Array.from(messagesByDay.entries()).map(([day, dayMessages]) => <div key={day} className="space-y-1">
                      <div className="sticky top-1 z-10 flex justify-center py-1.5"><span className="rounded-lg bg-card/95 px-3 py-1 text-[11px] font-semibold text-muted-foreground shadow-[0_1px_1.5px_hsl(232_30%_20%/.13)]">{day}</span></div>
                      {dayMessages.map((message, index) => {
                        const before = dayMessages[index - 1];
                        const firstInRun = !before || before.senderId !== message.senderId || before.kind === 'question' || message.kind === 'question'
                          || new Date(message.createdAt).getTime() - new Date(before.createdAt).getTime() > 5 * 60_000;
                        return <MessageItem key={message.id} message={message} own={message.senderId === user.id} firstInRun={firstInRun} groupId={groupId} messages={data.messages} onReply={setReplyingTo} onJump={jumpToMessage} onSaveEdit={saveMessage} onDelete={removeMessage} onReact={reactToMessage} onPreview={(url, name) => setPreview({ url, name })} busy={messageActionsBusy} />;
                      })}
                    </div>)}
                {typingPeers.length > 0 && <div className="mt-2 flex w-fit items-center gap-2 rounded-xl rounded-tl-none bg-card px-3 py-2.5 text-xs font-medium text-muted-foreground shadow-[0_1px_1.5px_hsl(232_30%_20%/.13)]" role="status" data-testid="status-group-typing"><span className="flex gap-1"><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[hsl(var(--support-moss))]" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[hsl(var(--support-moss))] [animation-delay:120ms]" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[hsl(var(--support-moss))] [animation-delay:240ms]" /></span>{typingPeers.length === 1 ? `${typingPeers[0]} is typing…` : `${typingPeers.length} people are typing…`}</div>}
                <div ref={endRef} />
              </div>
              {showJump && <button type="button" onClick={jumpToLatest} aria-label={unseen ? `Jump to latest, ${unseen} new` : 'Jump to latest message'} className="absolute bottom-3 right-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-md transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-jump-latest-group-message">
                <ChevronDown className="h-5 w-5" />
                {unseen > 0 && <span className="absolute -top-1.5 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-[hsl(var(--support-moss))] px-1 text-[10px] font-bold text-white">{unseen}</span>}
              </button>}
              </div>
              <GroupComposer group={data.group} canGuide={!!user.isGuide && data.group.canManageMembers} afterSend={cacheIncomingMessage} replyingTo={replyingTo} onClearReply={() => setReplyingTo(null)} droppedFiles={droppedFiles} onDroppedFilesTaken={() => setDroppedFiles(null)} />
          </section>
          {preview && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-primary/85 p-3 backdrop-blur-sm sm:p-8" role="dialog" aria-modal="true" aria-label={`Image preview: ${preview.name}`} onClick={() => setPreview(null)} data-testid="dialog-group-image-preview">
            <div className="relative max-h-full w-full max-w-5xl overflow-hidden rounded-2xl border border-white/20 bg-card shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <div className="flex min-w-0 items-center justify-between gap-3 border-b border-border px-4 py-3"><p className="min-w-0 truncate text-sm font-semibold text-primary">{preview.name}</p><button type="button" onClick={() => setPreview(null)} aria-label="Close image preview" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-primary hover:bg-secondary" data-testid="button-close-group-image-preview"><X className="h-5 w-5" /></button></div>
              <div className="grid max-h-[calc(100dvh-9rem)] place-items-center overflow-auto bg-primary/5 p-2 sm:p-4"><img src={preview.url} alt={preview.name} className="max-h-[calc(100dvh-11rem)] max-w-full rounded-lg object-contain" /></div>
            </div>
          </div>}
        </>}
  </div>;
}

export function SupportGroupsPage() {
  // One screen for every course group, like a desktop messenger: the group list on the left, the open chat beside
  // it, and the group's info and analytics at /support-groups/:id/info. All three addresses render this component,
  // so moving between them keeps the chat's draft and scroll position.
  const [location] = useLocation();
  const parts = location.split('/').filter(Boolean);
  let groupId = '';
  try { groupId = parts[0] === 'support-groups' && parts[1] ? decodeURIComponent(parts[1]) : ''; } catch { groupId = ''; }
  const infoOpen = !!groupId && parts[2] === 'info';
  const { user, isLoading: authLoading } = useAuth();
  const query = useListSupportGroups({ query: { enabled: !!user, queryKey: getListSupportGroupsQueryKey() } });
  // A student's own progress in each group's course; guides have no enrolment here.
  const enrollments = useListEnrollments({ query: { enabled: !!user && !user.isGuide, queryKey: getListEnrollmentsQueryKey() } });
  const groups = query.data ?? [];
  const selected = groups.find((group) => group.id === groupId);
  useTitle(selected ? (infoOpen ? `${selected.name} · Group info` : selected.name) : 'Course groups');
  if (authLoading) return <main className="mx-auto max-w-6xl p-4 sm:p-8"><PageSkeleton /></main>;
  if (!user) return <main className="mx-auto max-w-4xl p-4 sm:p-8"><EmptyPanel title="Sign in to view course groups" icon={<LockKeyhole className="h-6 w-6" />}><p>Groups are private. Sign in with an invited account to see the groups you can access.</p><Button asChild variant="outline" className="mt-4"><Link href="/login">Sign in</Link></Button></EmptyPanel></main>;
  return <main className="pb-24 lg:pb-0 xl:-mx-4 xl:-mt-6">
    <div className="grid min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_hsl(232_55%_28%/.04),0_14px_34px_-26px_hsl(232_55%_28%/.35)] lg:h-[calc(100dvh-6.5rem)] lg:min-h-[34rem] lg:max-h-[60rem] lg:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)]">
      <GroupSidebar groups={groups} isLoading={query.isLoading} isError={query.isError} onRetry={() => void query.refetch()} selectedId={groupId} canCreate={!!user.isGuide} className={groupId ? 'hidden lg:flex' : 'flex'} />
      {groupId ? <GroupChat groupId={groupId} infoOpen={infoOpen} enrollments={enrollments.data ?? []} /> : <NoGroupSelected className="hidden lg:grid" />}
    </div>
  </main>;
}
