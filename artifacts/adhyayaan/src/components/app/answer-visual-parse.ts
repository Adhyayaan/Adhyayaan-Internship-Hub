// Reads the ```visual blocks in AI answers (see answer-visual.tsx). Pure, so the mobile app shares it.
// Keep in step with VISUAL_GUIDE in the API server (lib/answer-visuals.ts).

export type Step = { label: string; detail?: string };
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
