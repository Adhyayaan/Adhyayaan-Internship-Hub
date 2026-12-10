import type * as Seed from "../content-seed/learning-profile-text.ts";
import { contentDoc } from "../lib/content-store.ts";

export type { Band, AdaptKey } from "../content-seed/learning-profile-text.ts";

const text = contentDoc<{
  scaleText: typeof Seed.scaleText;
  interestText: typeof Seed.interestText;
  reasoningText: typeof Seed.reasoningText;
  adaptText: typeof Seed.adaptText;
  fitOptions: typeof Seed.fitOptions;
}>("learning-profile", "text");

export const { scaleText, interestText, reasoningText, adaptText, fitOptions } = text;
