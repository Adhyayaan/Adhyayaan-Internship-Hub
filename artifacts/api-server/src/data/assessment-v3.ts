import type { assessmentV3 as Seed } from "../content-seed/assessment-v3.ts";
import { contentDoc } from "../lib/content-store.ts";

export const assessmentV3 = contentDoc<typeof Seed>("assessment", "v3");
