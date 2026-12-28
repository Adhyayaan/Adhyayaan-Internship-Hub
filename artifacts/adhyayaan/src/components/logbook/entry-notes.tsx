import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageSquareText, Send, Trash2 } from 'lucide-react';
import {
  getGetGuideDashboardQueryKey, getListGuideLogbookQueryKey, useCreateGuideLogNote, useDeleteGuideLogNote, type WorkLogNote,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/app';
import { initials, LOG_NOTE_MAX, noteCharsLeft, noteTime } from '@/lib/logbook-notes';

function NoteItem({ note, action }: { note: WorkLogNote; action?: ReactNode }) {
  return <li className="flex min-w-0 gap-2.5" data-testid={`log-note-${note.id}`}>
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground" aria-hidden>{initials(note.authorName)}</span>
    <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm border border-primary/10 bg-white px-3 py-2">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="text-[13px] font-bold text-primary">{note.authorName}</span>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <time dateTime={new Date(note.createdAt).toISOString()}>{noteTime(note.createdAt)}</time>{action}
        </span>
      </p>
      <p className="mt-0.5 whitespace-pre-line break-words text-[14px] leading-relaxed text-foreground">{note.body}</p>
    </div>
  </li>;
}

/** The student's view: notes their guide left on one entry, and a way to reply in the guide chat. */
export function EntryNotes({ notes, enrollmentId }: { notes: WorkLogNote[]; enrollmentId: string }) {
  if (!notes.length) return null;
  return <section className="mt-3 rounded-[10px] bg-[#EEF0F8] p-3" aria-label="Notes from your guide" data-testid="section-entry-notes">
    <p className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#3C4280]">
      <MessageSquareText aria-hidden className="h-3.5 w-3.5" />{notes.length === 1 ? 'Note from your guide' : `${notes.length} notes from your guide`}
    </p>
    <ol className="space-y-2">{notes.map((note) => <NoteItem key={note.id} note={note} />)}</ol>
    <Link href={`/mentorship/${enrollmentId}`} className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-[13px] font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-reply-guide">
      Reply to your guide
    </Link>
  </section>;
}

/** The guide's view of one entry's notes: read them, delete their own, and add a new one. */
export function GuideNoteThread({ logId, learnerName, notes, currentUserId }: { logId: string; learnerName: string; notes: WorkLogNote[]; currentUserId?: string }) {
  const client = useQueryClient();
  const { toast } = useToast();
  const create = useCreateGuideLogNote();
  const remove = useDeleteGuideLogNote();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const fieldId = useId();
  const left = noteCharsLeft(draft);
  const firstName = learnerName.split(' ')[0] || learnerName;
  const refresh = () => Promise.all([getGetGuideDashboardQueryKey()[0], getListGuideLogbookQueryKey()[0]]
    .map((key) => client.invalidateQueries({ queryKey: [key] })));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) { setError('Write a note first.'); return; }
    if (left < 0) { setError(`Notes can be at most ${LOG_NOTE_MAX} characters.`); return; }
    setError('');
    try {
      await create.mutateAsync({ id: logId, data: { body: draft } });
      setDraft('');
      await refresh();
      toast({ title: `Note sent to ${firstName}`, description: 'They will get a notification.' });
    } catch (e) { setError(errMsg(e)); }
  };
  const drop = async (noteId: string) => {
    try { await remove.mutateAsync({ id: logId, noteId }); setConfirming(null); await refresh(); toast({ title: 'Note deleted' }); }
    catch (e) { toast({ title: 'Could not delete the note', description: errMsg(e), variant: 'destructive' }); }
  };

  return <section className="min-w-0 rounded-xl border border-border bg-card p-3 sm:col-span-2" aria-label={`Notes for ${learnerName}`} data-testid={`section-guide-notes-${logId}`}>
    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Notes to {firstName}</p>
    {notes.length > 0 && <ol className="mt-2 space-y-2">{notes.map((note) => {
      const mine = !!currentUserId && note.authorId === currentUserId;
      return <NoteItem key={note.id} note={note} action={mine ? confirming === note.id
        ? <span className="ml-1 inline-flex items-center gap-1">
          <button type="button" onClick={() => void drop(note.id)} disabled={remove.isPending} className="rounded px-1.5 py-0.5 font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`button-confirm-delete-note-${note.id}`}>{remove.isPending ? 'Deleting…' : 'Delete'}</button>
          <button type="button" onClick={() => setConfirming(null)} className="rounded px-1.5 py-0.5 font-semibold hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Keep</button>
        </span>
        : <button type="button" onClick={() => setConfirming(note.id)} aria-label="Delete this note" className="ml-0.5 grid h-7 w-7 place-items-center rounded-md hover:bg-secondary hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`button-delete-note-${note.id}`}><Trash2 className="h-3.5 w-3.5" aria-hidden /></button>
        : undefined} />;
    })}</ol>}
    <form onSubmit={submit} className="mt-2.5" noValidate>
      <label htmlFor={fieldId} className="sr-only">Write a note to {learnerName}</label>
      <textarea id={fieldId} value={draft} onChange={(e) => { setDraft(e.target.value); if (error) setError(''); }} rows={2} maxLength={LOG_NOTE_MAX + 200}
        placeholder={notes.length ? 'Add another note…' : `Leave ${firstName} a short note on this entry…`}
        aria-invalid={!!error} aria-describedby={`${fieldId}-help`}
        className="block min-h-[4.5rem] w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid={`input-guide-note-${logId}`} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p id={`${fieldId}-help`} className={`text-xs ${error ? 'font-semibold text-destructive' : left < 0 ? 'font-semibold text-destructive' : 'text-muted-foreground'}`} role={error ? 'alert' : undefined} aria-live="polite">
          {error || (left < 0 ? `${-left} characters over the limit` : `${firstName} gets a notification · ${left} characters left`)}
        </p>
        <Button type="submit" size="sm" className="min-h-10 gap-1.5" disabled={create.isPending || !draft.trim()} data-testid={`button-send-guide-note-${logId}`}>
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}{create.isPending ? 'Sending…' : 'Send note'}
        </Button>
      </div>
    </form>
  </section>;
}
