import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, Copy, Plus, ShieldAlert, UserRoundCheck, X } from 'lucide-react';
import {
  getGetSuperadminAnalyticsQueryKey,
  getListAdminGuidesQueryKey,
  getListCoursesQueryKey,
  getListSuperadminAccountsQueryKey,
  getListSuperadminGuidesQueryKey,
  useCreateSuperadminGuide,
  useListCourses,
} from '@workspace/api-client-react';
import { useAuth, errMsg } from '@/lib/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter the guide’s full name.').max(100, 'Name must be 100 characters or fewer.'),
  email: z.string().trim().email('Enter a valid guide email address.').max(254, 'Email must be 254 characters or fewer.'),
  supportedCourseIds: z.array(z.string()).min(1, 'Choose at least one supported internship.').max(30),
  availableForAssignments: z.boolean(),
});
type Values = z.infer<typeof schema>;

export function GuideProvisioning() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const courses = useListCourses({ query: { enabled: !!user?.isSuperadmin, queryKey: getListCoursesQueryKey() } });
  const createGuide = useCreateSuperadminGuide();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', supportedCourseIds: [], availableForAssignments: true },
  });
  const [error, setError] = useState('');
  const [credential, setCredential] = useState<{ name: string; email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);

  const submit = async (values: Values) => {
    setError('');
    try {
      const result = await createGuide.mutateAsync({ data: {
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        supportedCourseIds: values.supportedCourseIds,
        availableForAssignments: values.availableForAssignments,
      } });
      setCredential({ name: result.guide.name, email: result.guide.email, password: result.temporaryPassword });
      setCopied(false);
      form.reset({ name: '', email: '', supportedCourseIds: [], availableForAssignments: true });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListSuperadminGuidesQueryKey() }),
        qc.invalidateQueries({ queryKey: getListSuperadminAccountsQueryKey() }),
        qc.invalidateQueries({ queryKey: getListAdminGuidesQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetSuperadminAnalyticsQueryKey() }),
      ]);
    } catch (cause) {
      setError(errMsg(cause));
    }
  };

  const copyPassword = async () => {
    if (!credential) return;
    try {
      await navigator.clipboard.writeText(credential.password);
      setCopied(true);
    } catch {
      setCopied(false);
      setError('Copy was not available in this browser. Select the temporary password and copy it manually.');
    }
  };

  const dismiss = () => {
    setCredential(null);
    setCopied(false);
    setError('');
    createGuide.reset();
    setOpen(false);
  };

  return <>
    <section className="ink-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5" aria-labelledby="create-guide-heading" data-testid="panel-create-guide">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><UserRoundCheck className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Guide provisioning</p>
          <h2 id="create-guide-heading" className="mt-1 text-lg font-black text-primary">Create a guide account</h2>
          <p className="mt-1 text-sm text-muted-foreground">Set the guide’s internship coverage and assignment availability.</p>
        </div>
      </div>
      <Button type="button" onClick={() => setOpen(true)} className="min-h-11 shrink-0" data-testid="button-open-create-guide">
        <Plus className="mr-2 h-4 w-4" />Create guide
      </Button>
    </section>

    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-4xl overflow-y-auto p-0 sm:rounded-2xl" data-testid="dialog-create-guide">
        <section className="ink-card overflow-hidden border-0 shadow-none" aria-labelledby="dialog-create-guide-heading">
          <DialogHeader className="border-b border-border bg-secondary/40 p-4 pr-14 sm:p-5 sm:pr-16">
            <p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Guide provisioning</p>
            <DialogTitle id="dialog-create-guide-heading" className="mt-1 text-lg font-black text-primary">Create a guide account</DialogTitle>
            <DialogDescription>Set the guide’s internship coverage and assignment availability.</DialogDescription>
          </DialogHeader>
          {credential ? <div className="space-y-4 p-4 sm:p-5" data-testid="panel-guide-temporary-password">
            <div className="flex items-start gap-3 rounded-xl border border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger-soft))] p-4">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-[hsl(var(--ledger))]" />
              <div className="min-w-0"><p className="font-bold text-primary" data-testid="text-guide-created">Guide account created for {credential.name}</p><p className="mt-1 break-all text-sm text-muted-foreground">{credential.email}</p></div>
            </div>
            <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-primary"><ShieldAlert className="h-4 w-4 text-accent" />Temporary password — show once</p>
              <p className="mt-1 text-sm text-muted-foreground">Share this through a secure channel. The guide must change it at first sign-in. Do not send it in a public or group channel.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <code className="flex min-h-11 min-w-0 flex-1 select-all items-center break-all rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-primary" data-testid="text-temporary-guide-password">{credential.password}</code>
                <Button type="button" variant="outline" onClick={copyPassword} className="min-h-11 shrink-0" data-testid="button-copy-guide-password">{copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{copied ? 'Copied' : 'Copy password'}</Button>
              </div>
            </div>
            {error && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="text-guide-create-error">{error}</p>}
            <Button type="button" variant="outline" onClick={dismiss} className="min-h-11" data-testid="button-dismiss-guide-password"><X className="mr-2 h-4 w-4" />Dismiss and clear password</Button>
          </div> : courses.isLoading ? <div className="space-y-3 p-4 sm:p-5" aria-busy="true" data-testid="status-guide-courses-loading"><SkeletonBlock className="h-10" /><SkeletonBlock className="h-24" /></div>
            : courses.isError ? <div className="p-4 sm:p-5"><ErrorPanel title="Internship choices are unavailable" message={errMsg(courses.error)} onRetry={() => courses.refetch()} /></div>
              : <Form {...form}>
                <form onSubmit={form.handleSubmit(submit)} className="space-y-5 p-4 sm:p-5" noValidate data-testid="form-create-guide">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField control={form.control} name="name" render={({ field }) => <FormItem><FormLabel className="text-sm font-semibold text-primary">Guide name</FormLabel><FormControl><Input {...field} required minLength={2} maxLength={100} autoComplete="name" placeholder="Full name" className="h-11" data-testid="input-create-guide-name" /></FormControl><FormMessage /></FormItem>} />
                    <FormField control={form.control} name="email" render={({ field }) => <FormItem><FormLabel className="text-sm font-semibold text-primary">Guide email address</FormLabel><FormControl><Input {...field} required type="email" maxLength={254} autoComplete="email" placeholder="guide@college.ac.in" className="h-11" data-testid="input-create-guide-email" /></FormControl><FormDescription>This will be the guide’s sign-in email.</FormDescription><FormMessage /></FormItem>} />
                  </div>
                  <FormField control={form.control} name="supportedCourseIds" render={({ field, fieldState }) => <FormItem><fieldset className="space-y-2" aria-invalid={!!fieldState.error}><legend className="text-sm font-bold text-primary">Supported internships <span className="font-normal text-muted-foreground">(choose at least one)</span></legend>
                    {courses.data?.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{courses.data.map((course) => <label key={course.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm transition-colors hover:bg-secondary/50">
                      <FormControl><input type="checkbox" checked={field.value.includes(course.id)} onChange={() => field.onChange(field.value.includes(course.id) ? field.value.filter((id) => id !== course.id) : [...field.value, course.id])} className="h-4 w-4 accent-[hsl(var(--ledger))]" data-testid={`checkbox-create-guide-course-${course.id}`} /></FormControl><span className="min-w-0">{course.title}</span>
                    </label>)}</div> : <p className="text-sm text-muted-foreground">No internship pathways are available yet.</p>}
                  </fieldset><FormDescription>This controls which unassigned enrolments the guide is eligible to support.</FormDescription><FormMessage /></FormItem>} />
                  <FormField control={form.control} name="availableForAssignments" render={({ field }) => <FormItem><div className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-2.5 text-sm" data-testid="label-guide-availability">
                    <FormControl><input id="guide-availability" type="checkbox" checked={field.value} onChange={field.onChange} className="h-4 w-4 accent-[hsl(var(--ledger))]" data-testid="checkbox-guide-availability" /></FormControl>
                    <span><FormLabel htmlFor="guide-availability" className="block cursor-pointer font-bold text-primary">Available for assignments</FormLabel><FormDescription className="text-xs">Eligible for matching enrolments after creation</FormDescription></span>
                  </div><FormMessage /></FormItem>} />
                  {error && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="text-guide-create-error">{error}</p>}
                  <Button type="submit" disabled={createGuide.isPending || !courses.data?.length} className="min-h-11 w-full sm:w-auto" data-testid="button-create-guide">{createGuide.isPending ? 'Creating guide account…' : 'Create guide account'}</Button>
                </form>
              </Form>}
        </section>
      </DialogContent>
    </Dialog>
  </>;
}
