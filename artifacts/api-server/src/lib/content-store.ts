/**
 * In-memory copy of the content_documents table. The server fills it from the database before it
 * loads any route (see index.ts), so modules may read content at import time. Tests fill it from
 * the seed documents instead. Edits in the database take effect when the server restarts.
 */
export type ContentRow = { kind: string; key: string; position: number; body: unknown };

let snapshot: Map<string, ContentRow[]> | null = null;

export function setContentSnapshot(rows: readonly ContentRow[]) {
  const next = new Map<string, ContentRow[]>();
  for (const row of rows) next.set(row.kind, [...(next.get(row.kind) ?? []), row]);
  for (const list of next.values()) list.sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
  snapshot = next;
}

function rowsOf(kind: string): ContentRow[] {
  if (!snapshot) throw new Error("Content is not loaded yet. Load it from the database before importing routes.");
  return snapshot.get(kind) ?? [];
}

/** Every document of a kind, in position order. */
export function contentDocs<T>(kind: string): T[] {
  const rows = rowsOf(kind);
  if (!rows.length) throw new Error(`No "${kind}" content in the database. Run: pnpm --filter @workspace/scripts run content:seed`);
  return rows.map((row) => row.body as T);
}

/** One document. Throws if it is missing, so a half-seeded database fails at startup, not mid-request. */
export function contentDoc<T>(kind: string, key: string): T {
  const row = rowsOf(kind).find((candidate) => candidate.key === key);
  if (!row) throw new Error(`Missing "${kind}/${key}" content in the database. Run: pnpm --filter @workspace/scripts run content:seed`);
  return row.body as T;
}
