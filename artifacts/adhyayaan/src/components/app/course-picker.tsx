import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';

type PickerCourse = { id: string; title: string; category?: string };

/**
 * Multi-select for internship courses that stays usable with a long catalogue:
 * a search box, courses grouped by category in a scrolling list, and the chosen
 * courses repeated as removable chips above it.
 */
export function CoursePicker({ courses, value, onChange, testid, label, invalid = false, describedBy }: {
  courses: PickerCourse[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** Each checkbox gets data-testid `${testid}-${course.id}`. */
  testid: string;
  /** Accessible name prefix, for example "Cover" gives "Cover Community Survey". */
  label: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const shown = term ? courses.filter((c) => c.title.toLowerCase().includes(term) || (c.category ?? '').toLowerCase().includes(term)) : courses;
    const map = new Map<string, PickerCourse[]>();
    for (const course of shown) {
      const key = course.category || 'Courses';
      map.set(key, [...(map.get(key) ?? []), course]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [courses, query]);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const searchable = courses.length > 8;

  return (
    <div className={`overflow-hidden rounded-xl border bg-background/60 ${invalid ? 'border-destructive/60' : 'border-border'}`} aria-describedby={describedBy}>
      <div className="space-y-2 border-b border-border p-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
          <span className="font-semibold text-primary" aria-live="polite">{value.length ? `${value.length} selected` : 'None selected'}</span>
          {value.length > 0 && <button type="button" onClick={() => onChange([])} className="rounded-full px-2 py-1 font-semibold text-muted-foreground hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`${testid}-clear`}>Clear</button>}
        </div>
        {value.length > 0 && <ul className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto" aria-label="Selected courses">
          {value.map((id) => <li key={id}><button type="button" onClick={() => toggle(id)} className="inline-flex max-w-[16rem] items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Remove ${byId.get(id)?.title ?? id}`}>
            <span className="truncate">{byId.get(id)?.title ?? id}</span><X className="h-3 w-3 shrink-0" />
          </button></li>)}
        </ul>}
        {searchable && <label className="relative block">
          <span className="sr-only">Search courses</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${courses.length} courses`} className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`${testid}-search`} />
        </label>}
      </div>
      <div className="max-h-64 overflow-y-auto p-1.5 [scrollbar-width:thin]">
        {groups.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No course matches “{query}”.</p>
          : groups.map(([category, list]) => <fieldset key={category} className="mb-1 last:mb-0">
            {groups.length > 1 && <legend className="sticky top-0 z-[1] w-full bg-background/95 px-2 py-1 text-[10px] font-bold uppercase tracking-[.14em] text-muted-foreground backdrop-blur">{category}</legend>}
            {list.map((course) => <label key={course.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-secondary/60">
              <Checkbox checked={value.includes(course.id)} onCheckedChange={() => toggle(course.id)} aria-label={`${label} ${course.title}`} data-testid={`${testid}-${course.id}`} />
              <span className="min-w-0">{course.title}</span>
            </label>)}
          </fieldset>)}
      </div>
    </div>
  );
}

/** Up to `max` course chips with a toggle for the rest. */
export function CourseChips({ items, max = 3, testid }: { items: { id: string; title: string; badge?: number; outside?: boolean }[]; max?: number; testid?: string }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return <span className="text-xs text-muted-foreground">No courses</span>;
  const shown = open ? items : items.slice(0, max);
  return (
    <ul className="flex flex-wrap gap-1.5" data-testid={testid}>
      {shown.map((c) => <li key={c.id} className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-primary ${c.outside ? 'border border-dashed border-[hsl(var(--turmeric))]' : 'border border-border bg-background/60'}`} title={c.outside ? `${c.title} (assigned outside current coverage)` : c.title}>
        <span className="truncate">{c.title}</span>
        {c.outside && <span className="shrink-0 text-[10px] text-muted-foreground">outside</span>}
        {!!c.badge && <span className="shrink-0 rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{c.badge}</span>}
      </li>)}
      {items.length > max && <li><button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={open}>
        {open ? 'Show less' : `+${items.length - max} more`}
      </button></li>}
    </ul>
  );
}
