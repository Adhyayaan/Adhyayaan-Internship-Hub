// Paging helpers shared by the paged lists on web and in the app (server pages: page, pageSize, total).

/** How many pages a paged response has (at least 1, so "Page 1 of 1" holds for an empty list). */
export const pageCount = (paged?: { pageSize?: number; total?: number } | null) =>
  paged?.pageSize ? Math.max(1, Math.ceil((paged.total ?? 0) / paged.pageSize)) : 1;

/**
 * The page holding one log entry, in the server's order for paged logs (newest date first, then id descending),
 * or null when it is not in the list.
 */
export function pageHolding(logs: { id: string; date: string }[], id: string, pageSize: number): number | null {
  const ordered = [...logs].sort((a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const index = ordered.findIndex((log) => log.id === id);
  return index < 0 ? null : Math.floor(index / pageSize) + 1;
}
