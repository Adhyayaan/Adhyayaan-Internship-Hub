import { contentDocuments, db } from "@workspace/db";
import { setContentSnapshot } from "./content-store";

export async function loadContentFromDatabase() {
  const rows = await db.select({
    kind: contentDocuments.kind, key: contentDocuments.key, position: contentDocuments.position, body: contentDocuments.body,
  }).from(contentDocuments);
  setContentSnapshot(rows);
  return rows.length;
}
