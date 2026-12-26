import { useState, type FormEvent } from 'react';
import { Upload } from 'lucide-react';
import { useCreateSuperadminReel, type CreateReelInput } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { errMsg } from '@/lib/app';
import { REEL_LANGUAGES } from '@/lib/reels';
import { apiAsset } from '@/lib/reels-asset';
import { linkInput, type ReelLinkChoice } from '@/lib/reel-learning';
import { ReelLinkPicker } from './reel-link-picker';

const MAX_BYTES = 60 * 1024 * 1024;
const empty = { title: '', caption: '', transcript: '', hashtags: '', language: '' as CreateReelInput['language'] | '', category: 'educational' as CreateReelInput['category'] };

export function UploadReelDialog({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState<ReelLinkChoice>(null);
  const [ctaLabel, setCtaLabel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const create = useCreateSuperadminReel();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!file) { setError('Choose an MP4 video.'); return; }
    if (file.type !== 'video/mp4') { setError('The video must be an MP4 file.'); return; }
    if (file.size > MAX_BYTES) { setError('The video is larger than 60 MB.'); return; }
    const language = form.language;
    if (!language) { setError('Choose the language the reel is spoken in.'); return; }
    setBusy(true);
    try {
      const reel = await create.mutateAsync({ data: { ...form, language, hashtags: form.hashtags.split(/[\s,]+/).filter(Boolean), link: linkInput(link), ctaLabel: link && ctaLabel.trim() ? ctaLabel.trim() : null } });
      const sent = await fetch(apiAsset(`/api/superadmin/reels/${reel.id}/video`), { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: file, credentials: 'same-origin' });
      if (!sent.ok) {
        const body = await sent.json().catch(() => null) as { error?: string } | null;
        setError(`${body?.error ?? 'The video could not be uploaded.'} The reel was saved without a video: delete it from the list and try again.`);
        onDone();
        return;
      }
      onDone();
      setForm(empty);
      setFile(null);
      setLink(null);
      setCtaLabel('');
      setOpen(false);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const field = (key: 'title' | 'caption' | 'hashtags') => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { setOpen(o); setError(''); } }}>
      <DialogTrigger asChild>
        <Button data-testid="button-upload-reel"><Upload className="mr-2 h-4 w-4" /> Upload reel</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload a reel</DialogTitle>
          <DialogDescription>An MP4 up to 60 MB and 90 seconds. A phone-shaped (9:16) video looks best.</DialogDescription>
        </DialogHeader>
        <form id="reel-upload" onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5"><Label htmlFor="reel-file">Video</Label><Input id="reel-file" type="file" accept="video/mp4" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required /></div>
          <div className="grid gap-1.5"><Label htmlFor="reel-title">Title</Label><Input id="reel-title" maxLength={80} required {...field('title')} /></div>
          <div className="grid gap-1.5"><Label htmlFor="reel-caption">Caption</Label><Input id="reel-caption" maxLength={300} {...field('caption')} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="reel-language">Language <span className="text-destructive" aria-hidden="true">*</span></Label>
              <Select value={form.language} onValueChange={(v) => setForm({ ...form, language: v as CreateReelInput['language'] })} required>
                <SelectTrigger id="reel-language" aria-required="true" data-testid="select-reel-language"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>{REEL_LANGUAGES.filter((l) => l.code !== 'all').map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="reel-category">Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v as CreateReelInput['category'] })}>
                <SelectTrigger id="reel-category"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="educational">Educational</SelectItem><SelectItem value="motivational">Motivational</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="reel-tags">Hashtags</Label><Input id="reel-tags" placeholder="#fieldwork #ethics" {...field('hashtags')} /></div>
          <ReelLinkPicker value={link} onChange={setLink} ctaLabel={ctaLabel} onCtaLabelChange={setCtaLabel} />
          <div className="grid gap-1.5"><Label htmlFor="reel-transcript">Transcript</Label><Textarea id="reel-transcript" rows={5} maxLength={4000} required value={form.transcript} onChange={(e) => setForm({ ...form, transcript: e.target.value })} /></div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </form>
        <DialogFooter>
          <Button type="submit" form="reel-upload" disabled={busy} data-testid="button-upload-reel-submit">{busy ? 'Uploading…' : 'Upload'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
