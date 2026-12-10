import type { assessmentV1 as Seed } from "../content-seed/assessment-v1.ts";
import { contentDoc } from "../lib/content-store.ts";

export const assessmentV1 = contentDoc<typeof Seed>("assessment", "v1");
