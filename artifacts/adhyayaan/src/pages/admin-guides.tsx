import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertCircle, Check, ChevronDown, ClipboardCheck, Pencil, Search, UserPlus, Users } from 'lucide-react';
import {
  getListAdminGuidesQueryKey,
  getListCoursesQueryKey,
  useAssignAdminGuide,
  useListAdminGuides,
  useListCourses,
  useProvisionAdminGuide,
  useUpdateAdminGuide,
  type AdminGuide,
  type AdminUnassignedEnrollment,
  type Course,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { errMsg } from '@/lib/app';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { CourseChips, CoursePicker } from '@/components/app/course-picker';
import { Avatar } from '@/components/guide/insights';
import { FilterChips, num, plural } from '@/components/superadmin/parts';

type Notice = { tone: 'success' | 'error'; text: string } | null;
const guideFormSchema = z.object({
  email: z.string().trim().email('Enter a valid account email.').max(254, 'Email must be 254 characters or fewer.'),
  courseIds: z.array(z.string()).min(1, 'Choose at least one course.').max(30),
  available: z.boolean(),
});
type GuideFormValues = z.infer<typeof guideFormSchema>;
type Availability = 'all' | 'available' | 'paused';

const QUEUE_PREVIEW = 6;
const GUIDE_PREVIEW = 10;

function InlineNotice({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const isError = notice.tone === 'error';
  return <p role={isError ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${isError ? 'bg-destructive/10 text-destructive' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`}><span className="mt-0.5">{isError ? <AlertCircle className="h-4 w-4" /> : <Check className="h-4 w-4" />}</span>{notice.text}</p>;
}

function groupByLearner(enrollments: AdminUnassignedEnrollment[]) {
  const groups = new Map<string, { learnerId: string; learnerName: string; learnerEmail: string; enrollments: AdminUnassignedEnrollment[] }>();
  for (const enrollment of enrollments) {
    const group = groups.get(enrollment.learnerId) ?? { learnerId: enrollment.learnerId, learnerName: enrollment.learnerName, learnerEmail: enrollment.learnerEmail, enrollments: [] };
    group.enrollments.push(enrollment);
    groups.set(enrollment.learnerId, group);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, enrollments: [...group.enrollments].sort((a, b) => a.courseTitle.localeCompare(b.courseTitle)) }))
    .sort((a, b) => a.learnerName.localeCompare(b.learnerName));
}

function SearchBox({ value, onChange, placeholder, testid }: { value: string; onChange: (value: string) => void; placeholder: string; testid: string }) {
  return (
    <label className="relative block w-full sm:max-w-xs">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} maxLength={120} placeholder={placeholder} className="h-10 rounded-full bg-card pl-9" data-testid={testid} />
    </label>
  );
}

function ShowMore({ shown, total, open, onToggle, noun, testid }: { shown: number; total: number; open: boolean; onToggle: () => void; noun: string; testid: string }) {
  if (total <= shown && !open) return null;
  return <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-center gap-1.5 border-t border-border px-4 py-3 text-sm font-semibold text-primary hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" data-testid={testid}>
    {open ? `Show fewer ${noun}` : `Show all ${total} ${noun}`}<ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
  </button>;
}

/** Edits one guide's coverage and availability in a dialog, so the list stays compact however many courses exist. */
function EditGuideDialog({ guide, courses, saving, onClose, onSave }: { guide: AdminGuide | null; courses: Course[]; saving: boolean; onClose: () => void; onSave: (guide: AdminGuide, courseIds: string[], available: boolean) => void }) {
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const [available, setAvailable] = useState(true);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (guide && openedFor !== guide.id) { setOpenedFor(guide.id); setCourseIds(guide.supportedCourseIds); setAvailable(guide.availableForAssignments); }
  const dirty = !!guide && (available !== guide.availableForAssignments || courseIds.length !== guide.supportedCourseIds.length || courseIds.some((id) => !guide.supportedCourseIds.includes(id)));
  return (
    <Dialog open={!!guide} onOpenChange={(open) => { if (!open) { onClose(); setOpenedFor(null); } }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto gap-0 p-0 sm:rounded-2xl sm:p-0" data-testid="dialog-edit-guide">
        {guide && <>
          <DialogHeader className="border-b border-border bg-secondary/40 p-4 pr-14 text-left sm:p-5 sm:pr-16">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-accent">Guide coverage</p>
            <DialogTitle className="mt-1 text-lg font-black text-primary">{guide.name}</DialogTitle>
            <DialogDescription>{guide.email} · {plural(guide.activeLearners, 'active learner')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 p-4 sm:p-5">
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3 py-2 text-sm">
              <span><span className="block font-semibold text-primary">Available for assignments</span><span className="text-xs text-muted-foreground">Eligible to be matched with new enrolments</span></span>
              <Switch checked={available} onCheckedChange={setAvailable} aria-label={`Set assignment availability for ${guide.name}`} data-testid={`switch-guide-${guide.id}-availability`} />
            </label>
            <div>
              <p className="mb-2 text-sm font-semibold text-primary">Supported courses</p>
              <CoursePicker courses={courses} value={courseIds} onChange={setCourseIds} testid={`checkbox-guide-${guide.id}-course`} label={`Set coverage for ${guide.name}:`} invalid={courseIds.length === 0} />
              {courseIds.length === 0 && <p className="mt-1.5 text-xs font-medium text-destructive" role="alert">Choose at least one course.</p>}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => { onClose(); setOpenedFor(null); }}>Cancel</Button>
              <Button type="button" className="min-h-11" disabled={!dirty || courseIds.length === 0 || saving} onClick={() => onSave(guide, courseIds, available)} data-testid={`button-save-guide-${guide.id}`}>{saving ? 'Saving…' : 'Save changes'}</Button>
            </div>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

export function AdminGuidesPanel() {
  const queryClient = useQueryClient();
  const guidesQuery = useListAdminGuides({ query: { queryKey: getListAdminGuidesQueryKey() } });
  const coursesQuery = useListCourses({ query: { queryKey: getListCoursesQueryKey() } });
  const provision = useProvisionAdminGuide();
  const update = useUpdateAdminGuide();
  const assign = useAssignAdminGuide();
  const guideForm = useForm<GuideFormValues>({ resolver: zodResolver(guideFormSchema), defaultValues: { email: '', courseIds: [], available: true } });
  const [notice, setNotice] = useState<Notice>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<AdminGuide | null>(null);
  const [savingGuideId, setSavingGuideId] = useState<string | null>(null);
  const [assigningEnrollmentId, setAssigningEnrollmentId] = useState<string | null>(null);
  const [queueQuery, setQueueQuery] = useState('');
  const [queueCourse, setQueueCourse] = useState('all');
  const [queueAll, setQueueAll] = useState(false);
  const [guideQuery, setGuideQuery] = useState('');
  const [availability, setAvailability] = useState<Availability>('all');
  const [guidesAll, setGuidesAll] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: getListAdminGuidesQueryKey() });
  const submitGuide = async (values: GuideFormValues) => {
    setNotice(null);
    try {
      await provision.mutateAsync({ data: { email: values.email.trim().toLowerCase(), supportedCourseIds: values.courseIds, availableForAssignments: values.available } });
      await invalidate();
      guideForm.reset({ email: '', courseIds: [], available: true });
      setAddOpen(false);
      setNotice({ tone: 'success', text: 'Guide access has been set up for this account.' });
    } catch (error) {
      guideForm.setError('email', { message: errMsg(error) });
    }
  };
  const saveGuide = async (guide: AdminGuide, courseIds: string[], available: boolean) => {
    setNotice(null);
    setSavingGuideId(guide.id);
    try {
      await update.mutateAsync({ id: guide.id, data: { supportedCourseIds: courseIds, availableForAssignments: available } });
      await invalidate();
      setEditing(null);
      setNotice({ tone: 'success', text: `${guide.name}’s coverage and availability were updated.` });
    } catch (error) {
      setNotice({ tone: 'error', text: errMsg(error) });
    } finally {
      setSavingGuideId(null);
    }
  };
  const assignGuide = async (enrollmentId: string) => {
    setNotice(null);
    setAssigningEnrollmentId(enrollmentId);
    try {
      await assign.mutateAsync({ id: enrollmentId });
      await invalidate();
      setNotice({ tone: 'success', text: 'A guide was assigned to the enrolment.' });
    } catch (error) {
      setNotice({ tone: 'error', text: errMsg(error) });
    } finally {
      setAssigningEnrollmentId(null);
    }
  };

  const pool = guidesQuery.data;
  const courses = coursesQuery.data ?? [];
  const courseTitle = useMemo(() => new Map(courses.map((c) => [c.id, c.title])), [courses]);
  const queue = pool?.unassignedEnrollments ?? [];
  const queueCourses = useMemo(() => [...new Map(queue.map((e) => [e.courseId, e.courseTitle])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [queue]);
  const qTerm = queueQuery.trim().toLowerCase();
  const queueGroups = groupByLearner(queue.filter((e) => (queueCourse === 'all' || e.courseId === queueCourse)
    && (!qTerm || e.learnerName.toLowerCase().includes(qTerm) || e.learnerEmail.toLowerCase().includes(qTerm) || e.courseTitle.toLowerCase().includes(qTerm))));
  const gTerm = guideQuery.trim().toLowerCase();
  const guides = (pool?.guides ?? []).filter((g) => (availability === 'all' || (availability === 'available') === g.availableForAssignments)
    && (!gTerm || g.name.toLowerCase().includes(gTerm) || g.email.toLowerCase().includes(gTerm) || g.supportedCourseIds.some((id) => (courseTitle.get(id) ?? '').toLowerCase().includes(gTerm))));
  const availableCount = pool?.guides.filter((g) => g.availableForAssignments).length ?? 0;

  return <section id="guide-pool" className="space-y-6 scroll-mt-20" aria-labelledby="admin-guides-heading">
    <h2 id="admin-guides-heading" className="sr-only">Guide pool</h2>
    <InlineNotice notice={notice} />

    {/* Queue first: it is the work that needs doing. */}
    <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="unassigned-heading">
      <header className="flex flex-col gap-3 border-b border-border p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg ${queue.length ? 'bg-accent text-accent-foreground' : 'bg-secondary text-primary'}`}><ClipboardCheck className="h-4 w-4" /></span>
          <div><h3 id="unassigned-heading" className="font-display text-lg font-bold text-primary">Awaiting a guide</h3>
            <p className="text-xs text-muted-foreground">{pool ? `${pool.unassignedTotal > queue.length ? `Oldest ${queue.length} of ${pool.unassignedTotal} enrolments` : plural(queue.length, 'enrolment')} from ${plural(groupByLearner(queue).length, 'student')} · only available guides covering the course can be assigned` : 'Loading…'}</p></div>
        </div>
        {queue.length > 0 && <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchBox value={queueQuery} onChange={setQueueQuery} placeholder="Search student or course" testid="input-queue-search" />
          {queueCourses.length > 1 && <select value={queueCourse} onChange={(e) => setQueueCourse(e.target.value)} aria-label="Filter by course" className="h-10 max-w-full rounded-full border border-input bg-card px-3 text-sm font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-56" data-testid="select-queue-course">
            <option value="all">All courses</option>{queueCourses.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>}
        </div>}
      </header>
      {guidesQuery.isLoading ? <div className="p-4"><SkeletonBlock className="h-28" /></div>
        : guidesQuery.isError || !pool ? <div className="p-4"><ErrorPanel title="We could not load the guide pool" message={errMsg(guidesQuery.error)} onRetry={() => guidesQuery.refetch()} /></div>
          : queue.length === 0 ? <div className="flex items-center gap-3 p-5 text-sm text-muted-foreground"><Check className="h-5 w-5 text-[hsl(var(--ledger))]" />Every enrolment has a guide. New ones that need a guide will appear here.</div>
            : queueGroups.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No waiting enrolment matches this search.</p>
              : <>
                <ul className="divide-y divide-border">{(queueAll ? queueGroups : queueGroups.slice(0, QUEUE_PREVIEW)).map((group) => (
                  <li key={group.learnerId} className="grid gap-3 p-4 sm:px-5 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]" data-testid={`card-unassigned-learner-${group.learnerId}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={group.learnerName} />
                      <div className="min-w-0"><p className="truncate font-bold text-primary">{group.learnerName}</p><p className="truncate text-xs text-muted-foreground">{group.learnerEmail}</p></div>
                    </div>
                    <ul className="grid gap-2">{group.enrollments.map((enrollment) => {
                      const eligible = pool.guides.filter((g) => g.availableForAssignments && g.supportedCourseIds.includes(enrollment.courseId));
                      return <li key={enrollment.id} className="flex flex-col gap-2 rounded-xl bg-secondary/40 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between" data-testid={`card-unassigned-enrollment-${enrollment.id}`}>
                        <div className="min-w-0">
                          <p className="font-semibold text-primary">{enrollment.courseTitle}</p>
                          <p className="text-xs text-muted-foreground">{enrollment.hours}-hour pathway · {eligible.length
                            ? <>{plural(eligible.length, 'eligible guide')}: {eligible.slice(0, 2).map((g) => g.name).join(', ')}{eligible.length > 2 ? ` +${eligible.length - 2}` : ''}</>
                            : <span className="font-semibold text-accent">no available guide covers this course</span>}</p>
                        </div>
                        {eligible.length > 0 && <Button size="sm" disabled={!!assigningEnrollmentId} onClick={() => assignGuide(enrollment.id)} className="min-h-10 shrink-0" data-testid={`button-assign-${enrollment.id}`}>{assigningEnrollmentId === enrollment.id ? 'Assigning…' : 'Assign a guide'}</Button>}
                      </li>;
                    })}</ul>
                  </li>
                ))}</ul>
                <ShowMore shown={QUEUE_PREVIEW} total={queueGroups.length} open={queueAll} onToggle={() => setQueueAll((v) => !v)} noun="students" testid="button-queue-toggle" />
              </>}
    </section>

    <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="guide-list-heading">
      <header className="space-y-3 border-b border-border p-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary"><Users className="h-4 w-4" /></span>
            <div><h3 id="guide-list-heading" className="font-display text-lg font-bold text-primary">Guides and coverage</h3>
              <p className="text-xs text-muted-foreground">{pool ? `${plural(pool.guides.length, 'guide')} · ${num(availableCount)} available` : 'Loading…'}</p></div>
          </div>
          <Button onClick={() => setAddOpen(true)} className="min-h-10" data-testid="button-open-add-guide"><UserPlus className="mr-2 h-4 w-4" />Add guide</Button>
        </div>
        {pool && pool.guides.length > 0 && <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <SearchBox value={guideQuery} onChange={setGuideQuery} placeholder="Search guide or course" testid="input-guide-search" />
          <FilterChips<Availability> label="Availability" value={availability} onChange={setAvailability} options={[
            { value: 'all', label: 'All', count: pool.guides.length },
            { value: 'available', label: 'Available', count: availableCount },
            { value: 'paused', label: 'Not accepting', count: pool.guides.length - availableCount },
          ]} />
        </div>}
      </header>
      {guidesQuery.isLoading ? <div className="space-y-2 p-4" aria-busy="true">{[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-16" />)}</div>
        : !pool ? null
          : pool.guides.length === 0 ? <div className="p-4"><EmptyPanel title="No guides set up yet" icon={<Users className="h-6 w-6" />}><p>Use Add guide to give an existing account guide access.</p></EmptyPanel></div>
            : guides.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No guide matches this search or filter.</p>
              : <>
                <ul className="divide-y divide-border">{(guidesAll ? guides : guides.slice(0, GUIDE_PREVIEW)).map((guide) => (
                  <li key={guide.id} className="grid gap-3 p-4 sm:px-5 lg:grid-cols-[minmax(0,1.1fr)_7.5rem_minmax(0,1.6fr)_auto] lg:items-center lg:gap-4" data-testid={`card-admin-guide-${guide.id}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={guide.name} />
                      <div className="min-w-0"><p className="truncate font-bold text-primary">{guide.name}</p><p className="truncate text-xs text-muted-foreground">{guide.email} · {plural(guide.activeLearners, 'learner')}</p></div>
                    </div>
                    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${guide.availableForAssignments ? 'ledger-chip' : 'bg-secondary text-muted-foreground'}`}><span className={`h-1.5 w-1.5 rounded-full ${guide.availableForAssignments ? 'bg-[hsl(var(--ledger))]' : 'bg-muted-foreground'}`} aria-hidden />{guide.availableForAssignments ? 'Available' : 'Not accepting'}</span>
                    <CourseChips max={2} items={guide.supportedCourseIds.map((id) => ({ id, title: courseTitle.get(id) ?? id }))} testid={`list-admin-guide-courses-${guide.id}`} />
                    <Button variant="outline" size="sm" className="min-h-10 w-fit bg-card" onClick={() => setEditing(guide)} data-testid={`button-edit-guide-${guide.id}`}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
                  </li>
                ))}</ul>
                <ShowMore shown={GUIDE_PREVIEW} total={guides.length} open={guidesAll} onToggle={() => setGuidesAll((v) => !v)} noun="guides" testid="button-guides-toggle" />
              </>}
    </section>

    <EditGuideDialog guide={editing} courses={courses} saving={!!savingGuideId} onClose={() => setEditing(null)} onSave={saveGuide} />

    <Dialog open={addOpen} onOpenChange={setAddOpen}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto gap-0 p-0 sm:rounded-2xl sm:p-0" data-testid="dialog-add-guide">
        <DialogHeader className="border-b border-border bg-secondary/40 p-4 pr-14 text-left sm:p-5 sm:pr-16">
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-accent">Guide pool</p>
          <DialogTitle className="mt-1 text-lg font-black text-primary">Add an existing account as a guide</DialogTitle>
          <DialogDescription>Use the account’s email. Only guide access is added; no other role changes.</DialogDescription>
        </DialogHeader>
        {coursesQuery.isLoading ? <div className="space-y-3 p-5" aria-busy="true">{[0, 1].map((i) => <SkeletonBlock key={i} className="h-10" />)}</div>
          : coursesQuery.isError ? <div className="p-4"><ErrorPanel title="Course choices are unavailable" message={errMsg(coursesQuery.error)} onRetry={() => coursesQuery.refetch()} /></div>
            : <Form {...guideForm}>
              <form onSubmit={guideForm.handleSubmit(submitGuide)} className="space-y-4 p-4 sm:p-5" noValidate>
                <FormField control={guideForm.control} name="email" render={({ field }) => <FormItem className="space-y-1.5">
                  <FormLabel className="text-sm font-semibold">Account email</FormLabel>
                  <FormControl><Input {...field} type="email" autoComplete="email" maxLength={254} placeholder="name@college.edu" className="h-11" data-testid="input-guide-email" /></FormControl>
                  <FormDescription>This must match an existing account.</FormDescription>
                  <FormMessage />
                </FormItem>} />
                <FormField control={guideForm.control} name="courseIds" render={({ field, fieldState }) => <FormItem className="space-y-1.5">
                  <p className="text-sm font-semibold">Course coverage</p>
                  <CoursePicker courses={courses} value={field.value} onChange={field.onChange} testid="checkbox-new-guide-course" label="Cover" invalid={!!fieldState.error} />
                  {fieldState.error && <p className="text-[0.8rem] font-medium text-destructive" role="alert">{fieldState.error.message}</p>}
                </FormItem>} />
                <FormField control={guideForm.control} name="available" render={({ field }) => <FormItem className="flex min-h-11 items-center justify-between gap-3 space-y-0 rounded-xl border border-border bg-background/60 px-3 py-2 text-sm">
                  <span><FormLabel className="block font-semibold">Available for assignments</FormLabel><FormDescription className="text-xs">Eligible for matching enrolments</FormDescription></span>
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Available for assignments" data-testid="switch-new-guide-availability" /></FormControl>
                </FormItem>} />
                <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => setAddOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={provision.isPending || courses.length === 0} className="min-h-11" data-testid="button-add-guide">{provision.isPending ? 'Setting up guide…' : 'Add guide'}</Button>
                </div>
              </form>
            </Form>}
      </DialogContent>
    </Dialog>
  </section>;
}
