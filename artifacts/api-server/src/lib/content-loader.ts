import { coursesV1 } from "@workspace/contracts";
import { setContentSnapshot, type ContentRow } from "./content-store";
import { logger } from "./logger";
import { rpc } from "./rpc/client";
import { primarySigner } from "./runtime";

let loaded = false;
/** Whether this process holds the catalogue yet (part of readiness). */
export const contentLoaded = () => loaded;

/** Fetches the catalogue from Courses (the only reader of content_documents) into this process. */
export async function refreshContent(): Promise<number> {
  const { documents } = await rpc(primarySigner(), "courses", coursesV1.CatalogueService).getSnapshot({});
  const rows: ContentRow[] = documents.map((doc) => ({ kind: doc.kind, key: doc.key, position: doc.position, body: JSON.parse(doc.bodyJson) }));
  setContentSnapshot(rows);
  loaded = true;
  return rows.length;
}

/**
 * Fills the content store at start, retrying until Courses answers. Until then the process is
 * live but not ready, so the gateway and systemd keep traffic away from it.
 */
export async function loadContent({ retryMs = 2_000 }: { retryMs?: number } = {}): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await refreshContent();
    } catch (error) {
      if (attempt === 1 || attempt % 15 === 0) logger.warn({ err: error instanceof Error ? error.message : String(error), attempt }, "Waiting for Courses to send the catalogue");
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
}
