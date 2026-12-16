import { useEffect, useId, useState } from 'react';
import { BookOpen, Check, Loader2, PenLine, Search, X } from 'lucide-react';
import { useSearchSuperadminReelLinkTargets, type ReelLinkTarget } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { ReelLinkChoice } from '@/lib/reel-learning';

/**
 * "Link to course content": choose a study book lesson or a course's practice set for the reel's next-step pill, and its label.
 * Search runs on the server; results show the course (and module) so lessons with the same name can be told apart.
 */
export function ReelLinkPicker({ value, onChange, ctaLabel, onCtaLabelChange }: {
  value: ReelLinkChoice; onChange: (value: ReelLinkChoice) => void; ctaLabel: string; onCtaLabelChange: (value: string) => void;
}) {
  const id = useId();
  const [type, setType] = useState<'lesson' | 'practice'>(value?.type ?? 'lesson');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(q.trim()), 250); return () => window.clearTimeout(timer); }, [q]);
  const params = { type, ...(debounced ? { q: debounced } : {}) };
  const search = useSearchSuperadminReelLinkTargets(params, { query: { enabled: !value, staleTime: 60_000 } });
  const choose = (target: ReelLinkTarget) => onChange({ type: target.type, courseId: target.courseId, lessonId: target.lessonId, title: target.title });

  return (
    <fieldset className="grid gap-2 rounded-lg border p-3" data-testid="reel-link-picker">
      <legend className="px-1 text-sm font-medium">Link to course content <span className="font-normal text-muted-foreground">(optional)</span></legend>
      <p className="text-xs text-muted-foreground">Students see a button on the reel that opens this lesson or practice set.</p>
      {value ? (
        <div className="flex items-center gap-2 rounded-md bg-secondary px-3 py-2 text-sm">
          {value.type === 'lesson' ? <BookOpen className="h-4 w-4 flex-none text-primary" aria-hidden="true" /> : <PenLine className="h-4 w-4 flex-none text-primary" aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate" data-testid="text-reel-link-chosen"><span className="sr-only">{value.type === 'lesson' ? 'Lesson: ' : 'Practice: '}</span>{value.title}</span>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 min-w-11 flex-none" onClick={() => onChange(null)} aria-label="Remove the link" data-testid="button-reel-link-remove"><X className="h-4 w-4" /></Button>
        </div>
      ) : (
        <>
          <ToggleGroup type="single" value={type} onValueChange={(v) => { if (v) setType(v as 'lesson' | 'practice'); }} className="justify-start" aria-label="Link type">
            <ToggleGroupItem value="lesson" className="min-h-11 gap-1.5" data-testid="toggle-reel-link-lesson"><BookOpen className="h-4 w-4" aria-hidden="true" />Lesson</ToggleGroupItem>
            <ToggleGroupItem value="practice" className="min-h-11 gap-1.5" data-testid="toggle-reel-link-practice"><PenLine className="h-4 w-4" aria-hidden="true" />Practice set</ToggleGroupItem>
          </ToggleGroup>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id={`${id}-q`} value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} className="pl-9" placeholder={type === 'lesson' ? 'Search lessons' : 'Search courses'} aria-label={type === 'lesson' ? 'Search lessons' : 'Search courses'} data-testid="input-reel-link-search" />
          </div>
          <div className="max-h-48 overflow-y-auto rounded-md border" aria-live="polite">
            {search.isLoading ? <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Searching…</p>
              : search.isError ? <p className="p-3 text-sm text-destructive">Search failed. Try again.</p>
              : !search.data?.targets.length ? <p className="p-3 text-sm text-muted-foreground">{type === 'lesson' ? 'No lessons from published study books match.' : 'No courses match.'}</p>
              : (
                <ul>
                  {search.data.targets.map((target) => (
                    <li key={`${target.courseId}:${target.lessonId ?? ''}`}>
                      <button type="button" className="flex min-h-11 w-full flex-col items-start px-3 py-2 text-left hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none" onClick={() => choose(target)} data-testid="button-reel-link-target">
                        <span className="text-sm font-medium">{target.title}</span>
                        <span className="text-xs text-muted-foreground">{target.context}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-cta`}>Button label</Label>
        <Input id={`${id}-cta`} value={ctaLabel} onChange={(e) => onCtaLabelChange(e.target.value)} maxLength={40} disabled={!value}
          placeholder={value?.type === 'practice' ? 'Practise this' : 'Read the lesson'} data-testid="input-reel-cta-label" />
        {value && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Check className="h-3 w-3" aria-hidden="true" />Leave empty to use “{value.type === 'practice' ? 'Practise this' : 'Read the lesson'}”.</p>}
      </div>
    </fieldset>
  );
}
