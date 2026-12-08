import { LayoutGrid } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { themeFor } from './disciplines';

/** Search toolbar controls shared by Explore and the superadmin Course library. */

export function FilterSelect({ value, onChange, options, label, testId, prefix }: { value: string; onChange: (v: string) => void; options: readonly { k: string; l: string }[]; label: string; testId: string; prefix?: string }) {
  const active = value !== options[0].k;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} data-testid={testId}
        className={`h-11 w-auto min-w-[8.5rem] gap-2 rounded-[10px] text-sm ${active && !prefix ? 'border-primary bg-primary/[.06] font-semibold text-primary' : 'bg-white'}`}>
        {prefix && <span className="text-muted-foreground">{prefix}</span>}<SelectValue />
      </SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.k} value={o.k}>{o.l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** Discipline chips: wrap on desktop, scroll horizontally on small screens (with an edge fade). Selection is shown by colour and a check-like weight change, plus aria-pressed. */
export function DisciplineNav({ cats, total, value, onChange }: { cats: [string, number][]; total: number; value: string; onChange: (c: string) => void }) {
  const items: { k: string; label: string; count: number; Icon: typeof LayoutGrid }[] = [
    { k: 'All', label: 'All', count: total, Icon: LayoutGrid },
    ...cats.map(([c, n]) => ({ k: c, label: c, count: n, Icon: themeFor(c).NavIcon })),
  ];
  return (
    <nav aria-label="Disciplines" className="relative -mx-4 md:mx-0">
      <ul className="mm-chips flex gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap md:overflow-visible md:px-0 md:pb-0" data-testid="nav-disciplines">
        {items.map(({ k, label, count, Icon }) => {
          const on = value === k;
          return (
            <li key={k} className="shrink-0">
              <button type="button" onClick={() => onChange(k)} aria-pressed={on} data-testid={`button-cat-${k}`}
                className={`mm-press inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${on ? 'border-[#20245E] bg-[#20245E] font-semibold text-white' : 'border-border bg-white text-foreground hover:border-primary/35 hover:bg-secondary/60'}`}>
                <Icon aria-hidden className={`h-3.5 w-3.5 ${on ? 'text-white' : 'text-muted-foreground'}`} strokeWidth={1.9} />
                {label}
                <span className={`tabular-nums text-[11px] ${on ? 'text-white/70' : 'text-muted-foreground'}`}>{count}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent md:hidden" />
    </nav>
  );
}
