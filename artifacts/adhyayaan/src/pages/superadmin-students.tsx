import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, GraduationCap, Search, ShieldCheck, Users } from 'lucide-react';
import { useListSuperadminEnrollments, type SuperadminStudentCourse } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { fmtDate } from '@/components/assessment/parts';

function modulePercent(course: SuperadminStudentCourse) {
  return course.totalModules ? Math.round((course.completedModules / course.totalModules) * 100) : 0;
}

function hoursPercent(course: SuperadminStudentCourse) {
  return course.hours ? Math.min(100, Math.round((course.loggedHours / course.hours) * 100)) : 0;
}

export default function SuperadminStudentsPage() {
  useTitle('Student enrolments');
  const { user, isLoading: sessionLoading } = useAuth();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const updateSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setSearch(value.trim().slice(0, 120));
      setPage(1);
    }, 300);
  };
  const params = { search: search || undefined, page };
  const query = useListSuperadminEnrollments(params, {
    query: { enabled: !!user?.isSuperadmin, placeholderData: (previous) => previous },
  });
  if (sessionLoading) return <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8" aria-busy="true">{[0, 1, 2, 3].map((n) => <SkeletonBlock key={n} className="h-36" />)}</div>;
  if (!user?.isSuperadmin) return <EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>This student directory is limited to platform Superadmins.</p></EmptyPanel>;

  const data = query.data;
  const pages = data ? Math.max(1, Math.ceil(data.matchCount / Math.max(1, data.pageSize))) : 1;
  return <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
    <header className="rise flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-accent"><span className="h-px w-6 bg-accent" />Learner oversight</p>
        <h1 className="font-display mt-2 text-3xl font-black leading-tight text-primary sm:text-4xl">Student enrolments</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">See each learner’s courses, assigned guides and progress. Open the learner record for detailed activity and saved reports.</p>
      </div>
      <div className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-primary">
        <Users className="h-4 w-4 text-[hsl(var(--ledger))]" />
        {data ? `${data.matchCount} ${data.matchCount === 1 ? 'student' : 'students'}` : 'Student records'}
      </div>
    </header>

    <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" aria-label="Search enrolled students">
      <label className="relative block w-full sm:max-w-md">
        <span className="sr-only">Search students, courses or guides</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={draft} onChange={(event) => updateSearch(event.target.value)} maxLength={120} placeholder="Search learner, course or guide" className="h-11 pl-9" data-testid="input-superadmin-student-search" />
      </label>
      <p className="text-xs text-muted-foreground">Each card groups all course enrolments for one student.</p>
    </section>

    {query.isLoading ? <div className="space-y-4" aria-label="Loading student enrolments" aria-busy="true">{[0, 1, 2].map((n) => <SkeletonBlock key={n} className="h-52" />)}</div>
      : query.isError || !data ? <ErrorPanel title="Student enrolments are unavailable" message={errMsg(query.error)} onRetry={() => query.refetch()} />
        : data.students.length === 0 ? <EmptyPanel title={search ? 'No enrolled students match' : 'No enrolments yet'} icon={<GraduationCap className="h-6 w-6" />}><p>Try another learner, course or guide name. Students appear here after they enrol.</p></EmptyPanel>
          : <>
            <div className={`space-y-4 transition-opacity ${query.isFetching ? 'opacity-60' : ''}`} aria-live="polite">
              {data.students.map((student) => <article key={student.studentId} className="ink-card overflow-hidden" data-testid={`card-superadmin-student-${student.studentId}`}>
                <header className="flex flex-col gap-4 border-b border-border bg-secondary/30 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-sm font-black text-primary-foreground" aria-hidden>{student.studentName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span>
                    <div className="min-w-0">
                      <h2 className="break-words font-display text-lg font-bold text-primary">{student.studentName}</h2>
                      <p className="break-all text-sm text-muted-foreground">{student.studentEmail}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{student.college || 'College not added'}{student.discipline ? ` · ${student.discipline}` : ''}</p>
                    </div>
                  </div>
                  <Button asChild variant="outline" className="min-h-11 w-full shrink-0 sm:w-auto" data-testid={`link-superadmin-student-detail-${student.studentId}`}>
                    <Link href={`/admin/learners/${student.studentId}`}>View progress &amp; reports<ArrowRight className="ml-2 h-4 w-4" /></Link>
                  </Button>
                </header>

                <div className="divide-y divide-border">
                  {student.enrollments.map((course) => {
                    const modules = modulePercent(course);
                    const hours = hoursPercent(course);
                    const status = course.status.replace(/_/g, ' ');
                    return <section key={course.enrollmentId} className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(250px,.9fr)]" data-testid={`row-superadmin-enrollment-${course.enrollmentId}`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words font-bold text-primary">{course.courseTitle}</h3>
                            <p className="mt-1 text-xs text-muted-foreground">{course.hours}-hour pathway · enrolled {fmtDate(course.createdAt)}</p>
                          </div>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${course.status === 'completed' ? 'ledger-chip' : 'bg-secondary text-primary'}`}>{status}</span>
                        </div>
                        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
                          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Assigned guide</span>
                          <span className={course.guideName ? 'font-semibold text-primary' : 'font-semibold text-accent'}>{course.guideName ?? 'Awaiting assignment'}</span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <ProgressLine label="Modules completed" value={`${course.completedModules} / ${course.totalModules}`} percent={modules} />
                        <ProgressLine label="Practical hours" value={`${course.loggedHours.toFixed(1)} / ${course.hours} h`} percent={hours} />
                        <Button asChild variant="ghost" size="sm" className="min-h-10 px-2 text-primary">
                          <Link href={`/superadmin/courses/${course.courseId}`}><BookOpen className="mr-2 h-4 w-4 text-accent" />Open this course book<ArrowRight className="ml-2 h-4 w-4" /></Link>
                        </Button>
                      </div>
                    </section>;
                  })}
                </div>
              </article>)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-sm text-muted-foreground" data-testid="text-superadmin-student-page">Page {data.page} of {pages}</span>
              <div className="flex gap-2">
                <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} data-testid="button-superadmin-students-prev"><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
                <Button variant="outline" className="min-h-11" disabled={page >= pages} onClick={() => setPage((value) => value + 1)} data-testid="button-superadmin-students-next">Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
              </div>
            </div>
          </>}
  </div>;
}

function ProgressLine({ label, value, percent }: { label: string; value: string; percent: number }) {
  return <div>
    <div className="flex items-center justify-between gap-3 text-xs"><span className="text-muted-foreground">{label}</span><span className="shrink-0 font-semibold text-primary">{value} · {percent}%</span></div>
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${label}: ${value}, ${percent}%`}>
      <div className="h-full origin-left rounded-full bg-[hsl(var(--ledger))] transition-transform duration-500" style={{ transform: `scaleX(${percent / 100})` }} />
    </div>
  </div>;
}
