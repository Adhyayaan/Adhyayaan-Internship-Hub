import test from "node:test";
import assert from "node:assert/strict";
import { pageCount, pageHolding } from "./paging.ts";

test("page count is at least one and rounds up", () => {
  assert.equal(pageCount(undefined), 1);
  assert.equal(pageCount({ pageSize: 20, total: 0 }), 1);
  assert.equal(pageCount({ pageSize: 20, total: 20 }), 1);
  assert.equal(pageCount({ pageSize: 20, total: 21 }), 2);
});

test("an entry's page follows the server order: newest date, then id descending", () => {
  const logs = Array.from({ length: 45 }, (_, i) => ({ id: `id-${String(i).padStart(2, "0")}`, date: `2026-12-${String(1 + (i % 9)).padStart(2, "0")}` }));
  const ordered = [...logs].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  assert.equal(pageHolding(logs, ordered[0].id, 20), 1);
  assert.equal(pageHolding(logs, ordered[19].id, 20), 1);
  assert.equal(pageHolding(logs, ordered[20].id, 20), 2);
  assert.equal(pageHolding(logs, ordered[44].id, 20), 3);
  assert.equal(pageHolding(logs, "missing", 20), null);
});
