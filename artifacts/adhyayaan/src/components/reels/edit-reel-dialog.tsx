import { useState, type FormEvent } from 'react';
import { Pencil } from 'lucide-react';
import { useUpdateSuperadminReel, type Reel, type UpdateReelInputLanguage } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/app';
import { REEL_LANGUAGES } from '@/lib/reels';
import { linkInput, type ReelLinkChoice } from '@/lib/reel-learning';
import { ReelLinkPicker } from './reel-link-picker';

const DEFAULT_LABELS = ['Read the lesson', 'Practise this'];

/** Change a reel's language and its next-step link. The video, title and transcript stay as uploaded. */
export function EditReelDialog({ reel, onDone }: { reel: Reel; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState(reel.language);
  const [link, setLink] = useState<ReelLinkChoice>(null);
  const [ctaLabel, setCtaLabel] = useState('');
  const [error, setError] = useState('');
  const update = useUpdateSuperadminReel();

  const start = (next: boolean) => {
    if (update.isPending) return;
    setOpen(next);
    setError('');
    if (!next) return;
    const current = reel.linkedResource;
    setLanguage(reel.language);
    setLink(current ? { type: current.type, courseId: current.courseId, lessonId: current.type === 'lesson' ? current.id : null, title: current.title } : null);
    setCtaLabel(current && !DEFAULT_LABELS.includes(current.ctaLabel) ? current.ctaLabel : '');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await update.mutateAsync({ id: reel.id, data: { language: language as UpdateReelInputLanguage, link: linkInput(link), ctaLabel: link && ctaLabel.trim() ? ctaLabel.trim() : null } });
      onDone();
      setOpen(false);
      toast({ title: 'Reel updated', description: link ? `Students now see a button to “${link.title}”.` : undefined });
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={start}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="min-h-11 flex-none" aria-label={`Edit ${reel.title}`} data-testid={`button-edit-reel-${reel.id}`}>
          <Pencil className="h-4 w-4" aria-hidden="true" /><span className="ml-1.5 hidden sm:inline">Edit</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit “{reel.title}”</DialogTitle>
          <DialogDescription>Change the language or the lesson and practice the reel leads to.</DialogDescription>
        </DialogHeader>
        <form id={`reel-edit-${reel.id}`} onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor={`reel-edit-language-${reel.id}`}>Language <span className="text-destructive" aria-hidden="true">*</span></Label>
            <Select value={language} onValueChange={setLanguage} required>
              <SelectTrigger id={`reel-edit-language-${reel.id}`} aria-required="true"><SelectValue /></SelectTrigger>
              <SelectContent>{REEL_LANGUAGES.filter((l) => l.code !== 'all').map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <ReelLinkPicker value={link} onChange={setLink} ctaLabel={ctaLabel} onCtaLabelChange={setCtaLabel} />
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </form>
        <DialogFooter>
          <Button type="submit" form={`reel-edit-${reel.id}`} disabled={update.isPending} data-testid="button-edit-reel-save">{update.isPending ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
