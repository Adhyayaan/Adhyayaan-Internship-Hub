import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type FormEvent } from 'react';
import { Lightbulb, Loader2, Plus, Sparkles } from 'lucide-react';
import { useCreateLog, type Enrollment } from '@workspace/api-client-react';
import { Coach } from '@/components/app/coach';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { errMsg, useInvalidateAll } from '@/lib/app';
import { localToday } from './journal';


type Field = 'enrollmentId' | 'hours' | 'activity' | 'learning';
export type EntryFormHandle = { focusActivity: () => void };

const field = 'h-11 rounded-[10px] border-[#E2DFD5] bg-white text-[15px] transition-[border-color,box-shadow] duration-150 focus-visible:border-[#20245E]/60 focus-visible:ring-[3px] focus-visible:ring-[#20245E]/12 aria-[invalid=true]:border-destructive/70';
const area = 'min-h-[104px] resize-y rounded-[10px] border-[#E2DFD5] bg-white text-[15px] leading-relaxed transition-[border-color,box-shadow] duration-150 focus-visible:border-[#20245E]/60 focus-visible:ring-[3px] focus-visible:ring-[#20245E]/12 aria-[invalid=true]:border-destructive/70';

/**
 * "Write an entry". Same fields, rules and API call as before; errors are shown beside the
 * field they concern and the draft is never cleared until the server has saved the entry.
 */
export const LogbookEntryForm = forwardRef<EntryFormHandle, { enrollments: Enrollment[]; onCreated: (id: string) => void }>(function LogbookEntryForm({ enrollments, onCreated }, ref) {
  const create = useCreateLog();
  const inval = useInvalidateAll();
  const { toast } = useToast();
  const [f, setF] = useState({ enrollmentId: '', date: localToday(), hours: '2', activity: '', learning: '' });
  const [errs, setErrs] = useState<Partial<Record<Field, string>>>({});
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [coach, setCoach] = useState(false);
  // Covers the request and the list refresh after it, so the button cannot be pressed twice.
  const [busy, setBusy] = useState(false);
  const activityRef = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focusActivity: () => { activityRef.current?.focus(); activityRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }), []);
  useEffect(() => { if (!saved) return; const t = setTimeout(() => setSaved(null), 2400); return () => clearTimeout(t); }, [saved]);

  const set = (k: keyof typeof f, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    if (k in errs) setErrs((p) => ({ ...p, [k]: undefined }));
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (busy || create.isPending) return;
    const h = Number(f.hours);
    const enrollmentId = f.enrollmentId || enrollments[0]?.id || '';
    const next: Partial<Record<Field, string>> = {};
    if (!enrollmentId) next.enrollmentId = 'Choose a pathway.';
    if (!(h >= 0.25 && h <= 12)) next.hours = 'Hours must be between 0.25 and 12 for a day.';
    if (f.activity.trim().length < 5) next.activity = 'Describe the activity in at least 5 characters.';
    if (f.learning.trim().length < 5) next.learning = 'Describe what you learned in at least 5 characters.';
    setErrs(next);
    setErr(null);
    setSaved(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const created = await create.mutateAsync({ data: { enrollmentId, date: f.date, hours: h, activity: f.activity.trim(), learning: f.learning.trim() } });
      await inval();
      setF((p) => ({ ...p, activity: '', learning: '' }));
      setSaved(`${h} hrs logged`);
      onCreated(created.id);
      toast({ title: `${h} hrs logged` });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const eid = f.enrollmentId || enrollments[0].id;
  const pe = enrollments.find((x) => x.id === eid);
  const describedBy = (k: Field) => (errs[k] ? `lj-err-${k}` : undefined);

  return (
    <div className="min-w-0 space-y-4 self-start">
      <form onSubmit={submit} className="rounded-[16px] border border-[#E2DFD5] bg-white p-5 sm:p-6" data-testid="form-log">
        <h2 className="text-[22px] font-bold text-primary">Write an entry</h2>
        <p className="mt-0.5 text-[13px] text-[#777487]">Each entry counts toward the pathway's hours.</p>

        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="logbook-enrollment" className="text-[13.5px] font-semibold text-primary">Learning pathway</Label>
            <Select value={eid} onValueChange={(v) => set('enrollmentId', v)}>
              <SelectTrigger id="logbook-enrollment" title={pe ? `${pe.course.title} · ${pe.hours}h` : undefined} aria-invalid={!!errs.enrollmentId} aria-describedby={describedBy('enrollmentId')}
                className={`${field} min-w-0 text-left [&>span]:truncate`} data-testid="select-enrollment"><SelectValue /></SelectTrigger>
              <SelectContent className="lj-menu max-w-[calc(100vw-2rem)]">{enrollments.map((e) => <SelectItem key={e.id} value={e.id} className="whitespace-normal">{e.course.title} · {e.hours}h</SelectItem>)}</SelectContent>
            </Select>
            <FieldError id="lj-err-enrollmentId" msg={errs.enrollmentId} />
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="date" className="text-[13.5px] font-semibold text-primary">Date</Label>
              <Input id="date" type="date" value={f.date} max={localToday()} onChange={(e) => set('date', e.target.value)} required className={`${field} tabular-nums`} data-testid="input-date" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="hours" className="text-[13.5px] font-semibold text-primary">Hours</Label>
              <Input id="hours" type="number" inputMode="decimal" step="0.25" min="0.25" max="12" value={f.hours} onChange={(e) => set('hours', e.target.value)} required
                aria-invalid={!!errs.hours} aria-describedby={describedBy('hours')} className={`${field} tabular-nums`} data-testid="input-hours" />
            </div>
          </div>
          <FieldError id="lj-err-hours" msg={errs.hours} className="-mt-2" />

          <div className="space-y-1.5">
            <Label htmlFor="act" className="text-[13.5px] font-semibold text-primary">What did you do?</Label>
            <Textarea id="act" ref={activityRef} rows={4} maxLength={2000} value={f.activity} onChange={(e) => set('activity', e.target.value)} placeholder="Describe the practical work you completed..."
              aria-invalid={!!errs.activity} aria-describedby={describedBy('activity')} className={area} data-testid="input-activity" />
            <FieldError id="lj-err-activity" msg={errs.activity} />
          </div>
          <div className="space-y-1.5 rounded-[12px] bg-[#EDF4EF] p-3">
            <Label htmlFor="learn" className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#2C6B5D]"><Lightbulb aria-hidden className="h-4 w-4" />What did you learn?</Label>
            <Textarea id="learn" rows={4} maxLength={3000} value={f.learning} onChange={(e) => set('learning', e.target.value)} placeholder="What did this experience teach you?"
              aria-invalid={!!errs.learning} aria-describedby={describedBy('learning')} className={`${area} border-[#CFE0D6] focus-visible:border-[#34796A]/70 focus-visible:ring-[#34796A]/15`} data-testid="input-learning" />
            <FieldError id="lj-err-learning" msg={errs.learning} />
          </div>

          {err && <p role="alert" className="lj-fade rounded-lg bg-destructive/10 p-2.5 text-sm text-destructive" data-testid="text-log-error">{err}</p>}
          <AddEntryButton pending={busy || create.isPending} saved={!!saved} />
          <p className="sr-only" role="status" aria-live="polite">{saved ? `Entry recorded. ${saved}.` : ''}</p>
        </div>

        <div className="mt-5 border-t border-dashed border-[#E2DFD5] pt-4">
          <button type="button" onClick={() => setCoach((o) => !o)} aria-expanded={coach} data-testid="button-coach-log"
            className={`lj-reflect-btn group inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${coach ? 'border-[#34796A] bg-[#34796A] text-white' : 'border-[#34796A]/35 bg-[#EDF4EF] text-[#2C6B5D] hover:border-[#34796A]/70'}`}>
            <Sparkles aria-hidden className="h-4 w-4 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110" />
            {coach ? 'Hide coach' : 'Reflect on this entry'}
          </button>
        </div>
      </form>

      {coach && (
        <div className="lj-reveal">
          <Coach
            contextKey={`log:${eid}`}
            contextLabel={`Logbook · ${pe?.course.title ?? 'Pathway'}`}
            courseId={pe?.course.id}
            tool="review"
            moves={[
              { id: 'deepen', level: 'Reflect', label: 'Help me reflect deeper', request: 'Based on my current activity and learning notes, ask me 2 or 3 reflective questions that move from what I did to why it worked and what I would change. Do not write the log entry for me.' },
              { id: 'link', level: 'Apply', label: 'Connect to my modules', request: 'Which concepts from this internship does my activity connect to? Name them and ask me to explain one connection in my own words.' },
              { id: 'clarity', level: 'Analyse', label: 'Is my learning note specific?', request: 'Tell me whether my learning note is specific and evidence-based or vague. Point to the vague phrases and ask what evidence I could add. Do not invent activities or hours.' },
            ]}
            getContext={() => [
              `Pathway: ${pe?.course.title ?? 'unknown'} (${pe?.hours ?? '?'}-hour, ${pe?.loggedHours ?? 0} hrs logged so far)`,
              `Draft entry (not yet saved): date ${f.date}, ${f.hours} hours`,
              `Activity: ${f.activity.trim() || '(not written yet)'}`,
              `What I learned: ${f.learning.trim() || '(not written yet)'}`,
            ].join('\n')}
            intro="Reads the draft above as it is right now. It will not save or write entries for you."
            onClose={() => setCoach(false)}
            testId="coach-log"
          />
        </div>
      )}
    </div>
  );
});

function FieldError({ id, msg, className = '' }: { id: string; msg?: string; className?: string }) {
  if (!msg) return null;
  return <p id={id} className={`lj-fade text-[13px] text-destructive ${className}`} data-testid={id}>{msg}</p>;
}

/** Idle → "Saving entry…" while the request is pending → "Entry recorded" only after the server saved it. */
function AddEntryButton({ pending, saved }: { pending: boolean; saved: boolean }) {
  const state = pending ? 'pending' : saved ? 'saved' : 'idle';
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} data-state={state} data-testid="button-add-log"
      className="lj-add group relative inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] text-[15px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-progress">
      {state === 'pending' ? (
        <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Saving entry…</>
      ) : state === 'saved' ? (
        <><svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden><path className="lj-check" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>Entry recorded</>
      ) : (
        <><Plus className="lj-add-icon h-[18px] w-[18px]" aria-hidden />Add entry</>
      )}
    </button>
  );
}
