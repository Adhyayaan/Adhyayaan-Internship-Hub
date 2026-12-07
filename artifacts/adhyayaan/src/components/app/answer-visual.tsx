import { useState } from 'react';
import { ArrowDown, ArrowRight, Loader2, RotateCcw } from 'lucide-react';

/*
 * Small diagrams inside AI answers. The model writes a fenced block:
 *
 *   ```visual
 *   {"type":"flow","title":"…","steps":[{"label":"…","detail":"…"}]}
 *   ```
 *
 * and the app draws it in Adhyayaan's own style. Types: flow, cycle, compare,
 * tree, bars. Anything malformed is left out; the answer text still explains it.
 * Keep in step with VISUAL_GUIDE in the API server (lib/answer-visuals.ts).
 */

type Step = { label: string; detail?: string };
export type Visual =
  | { type: 'flow' | 'cycle'; title: string; steps: Step[] }
  | { type: 'compare'; title: string; columns: { title: string; points: string[] }[] }
  | { type: 'tree'; title: string; root: string; branches: { label: string; items?: string[] }[] }
  | { type: 'bars'; title: string; unit?: string; note?: string; items: { label: string; value: number }[] };

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const arr = (v: unknown, min: number, max: number) => (Array.isArray(v) && v.length >= min ? v.slice(0, max) : null);

/** Reads and checks a visual block. Returns null when it cannot be drawn. */
export function parseVisual(source: string): Visual | null {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(source) as Record<string, unknown>; } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const title = str(raw.title, 90) ?? '';
  switch (raw.type) {
    case 'flow': case 'cycle': {
      const steps = arr(raw.steps, 2, 7)?.map((s) => {
        const o = (typeof s === 'string' ? { label: s } : s) as Record<string, unknown>;
        const label = str(o?.label, 60);
        return label ? { label, detail: str(o.detail, 160) ?? undefined } : null;
      });
      return steps && steps.every(Boolean) ? { type: raw.type, title, steps: steps as Step[] } : null;
    }
    case 'compare': {
      const columns = arr(raw.columns, 2, 3)?.map((c) => {
        const o = c as Record<string, unknown>;
        const t = str(o?.title, 50);
        const points = arr(o?.points, 1, 6)?.map((p) => str(p, 140)).filter((p): p is string => !!p);
        return t && points?.length ? { title: t, points } : null;
      });
      return columns && columns.every(Boolean) ? { type: 'compare', title, columns: columns as { title: string; points: string[] }[] } : null;
    }
    case 'tree': {
      const root = str(raw.root, 60);
      const branches = arr(raw.branches, 2, 6)?.map((b) => {
        const o = (typeof b === 'string' ? { label: b } : b) as Record<string, unknown>;
        const label = str(o?.label, 50);
        const items = arr(o?.items, 0, 5)?.map((p) => str(p, 90)).filter((p): p is string => !!p);
        return label ? { label, items: items?.length ? items : undefined } : null;
      });
      return root && branches && branches.every(Boolean) ? { type: 'tree', title, root, branches: branches as { label: string; items?: string[] }[] } : null;
    }
    case 'bars': {
      const items = arr(raw.items, 2, 10)?.map((i) => {
        const o = i as Record<string, unknown>;
        const label = str(o?.label, 50);
        const value = typeof o?.value === 'number' && Number.isFinite(o.value) && o.value >= 0 ? o.value : null;
        return label && value !== null ? { label, value } : null;
      });
      return items && items.every(Boolean) ? { type: 'bars', title, unit: str(raw.unit, 12) ?? undefined, note: str(raw.note, 160) ?? undefined, items: items as { label: string; value: number }[] } : null;
    }
    default: return null;
  }
}

export function AnswerVisual({ source, pending = false }: { source: string; pending?: boolean }) {
  if (pending) {
    return (
      <div className="my-3 flex items-center gap-2 rounded-2xl border border-dashed bg-card/60 px-4 py-3 text-sm text-muted-foreground" data-testid="visual-pending">
        <Loader2 className="h-4 w-4 animate-spin" />Drawing a diagram…
      </div>
    );
  }
  const v = parseVisual(source);
  if (!v) return null;
  return (
    <figure className="not-prose my-3 min-w-0 rounded-2xl border bg-card p-3.5 sm:p-4" data-testid={`visual-${v.type}`}>
      {v.title && <figcaption className="mb-3 text-sm font-semibold text-primary">{v.title}</figcaption>}
      {body(v)}
    </figure>
  );
}

function body(v: Visual) {
  switch (v.type) {
    case 'flow': case 'cycle': return <Flow steps={v.steps} cycle={v.type === 'cycle'} />;
    case 'compare': return <Compare columns={v.columns} />;
    case 'tree': return <Tree root={v.root} branches={v.branches} />;
    case 'bars': return <Bars items={v.items} unit={v.unit} note={v.note} title={v.title} />;
  }
}

function Num({ n }: { n: number }) {
  return <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">{n}</span>;
}

function Flow({ steps, cycle }: { steps: Step[]; cycle: boolean }) {
  const row = steps.length <= 4; // short processes read left to right on wider screens
  return (
    <div>
      <ol className={`flex flex-col gap-1.5 ${row ? 'md:flex-row md:items-stretch' : ''}`}>
        {steps.map((s, i) => (
          <li key={i} className={`flex min-w-0 flex-col gap-1.5 ${row ? 'md:flex-1 md:flex-row md:items-center' : ''}`}>
            <div className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl border border-primary/15 bg-secondary/50 p-2.5">
              <Num n={i + 1} />
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug text-foreground">{s.label}</p>
                {s.detail && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{s.detail}</p>}
              </div>
            </div>
            {i < steps.length - 1 && (
              <span className={`flex justify-center text-accent ${row ? 'md:px-0.5' : ''}`} aria-hidden>
                <ArrowDown className={`h-4 w-4 ${row ? 'md:hidden' : ''}`} />
                {row && <ArrowRight className="hidden h-4 w-4 md:block" />}
              </span>
            )}
          </li>
        ))}
      </ol>
      {cycle && (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <RotateCcw className="h-3.5 w-3.5 text-accent" aria-hidden />Then back to step 1: the cycle repeats.
        </p>
      )}
    </div>
  );
}

const COLUMN_TONE = ['border-t-primary', 'border-t-[hsl(var(--ledger))]', 'border-t-[hsl(var(--turmeric))]'];

function Compare({ columns }: { columns: { title: string; points: string[] }[] }) {
  return (
    <div className={`grid gap-2.5 ${columns.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      {columns.map((c, i) => (
        <section key={i} className={`min-w-0 rounded-xl border border-t-4 bg-secondary/30 p-3 ${COLUMN_TONE[i]}`}>
          <h4 className="mb-1.5 text-sm font-semibold text-foreground">{c.title}</h4>
          <ul className="space-y-1">
            {c.points.map((p, j) => <li key={j} className="flex gap-2 text-xs leading-snug text-muted-foreground"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden />{p}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Tree({ root, branches }: { root: string; branches: { label: string; items?: string[] }[] }) {
  return (
    <div className="flex flex-col items-center">
      <p className="max-w-full rounded-full bg-primary px-4 py-1.5 text-center text-sm font-semibold text-primary-foreground">{root}</p>
      <span className="h-3 w-px bg-primary/30" aria-hidden />
      <ul className="grid w-full gap-2 border-t border-primary/30 pt-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={`Parts of ${root}`}>
        {branches.map((b, i) => (
          <li key={i} className="min-w-0 rounded-xl border border-primary/15 bg-secondary/50 p-2.5">
            <p className="text-sm font-semibold leading-snug text-foreground">{b.label}</p>
            {b.items && <ul className="mt-1 space-y-0.5">{b.items.map((it, j) => <li key={j} className="text-xs leading-snug text-muted-foreground">{it}</li>)}</ul>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { maximumFractionDigits: 2 }));

function Bars({ items, unit, note, title }: { items: { label: string; value: number }[]; unit?: string; note?: string; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...items.map((i) => i.value)) || 1;
  const value = (n: number) => `${fmt(n)}${unit ? (unit === '%' ? '%' : ` ${unit}`) : ''}`;
  return (
    <div>
      <ul className="@container space-y-2 @sm:space-y-1.5" aria-hidden>
        {items.map((it, i) => (
          <li key={i} className="grid items-center gap-1 @sm:grid-cols-[minmax(5rem,32%)_1fr] @sm:gap-2.5" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} title={`${it.label}: ${value(it.value)}`}>
            <span className="truncate text-xs text-foreground @sm:text-right">{it.label}</span>
            <span className="flex min-w-0 items-center gap-2">
              {/* Width is a share of the room left after the value label, so bars never squeeze unequally. */}
              <span className={`h-4 shrink-0 rounded-r-[4px] bg-primary transition-opacity ${hover !== null && hover !== i ? 'opacity-40' : ''}`}
                style={{ width: `max(3px, calc((100% - 7.5rem) * ${(it.value / max).toFixed(4)}))` }} />
              <span className="shrink-0 font-mono text-xs tabular-nums text-foreground">{value(it.value)}</span>
            </span>
          </li>
        ))}
      </ul>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Item</th><th>Value{unit ? ` (${unit})` : ''}</th></tr></thead>
        <tbody>{items.map((it, i) => <tr key={i}><td>{it.label}</td><td>{fmt(it.value)}</td></tr>)}</tbody>
      </table>
      {note && <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{note}</p>}
    </div>
  );
}
