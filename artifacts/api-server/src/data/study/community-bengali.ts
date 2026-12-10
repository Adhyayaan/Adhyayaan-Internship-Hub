import type * as Seed from "../../content-seed/study/community-bengali.ts";
import { contentDoc } from "../../lib/content-store.ts";

export type { LocalisedChapter } from "../../content-seed/study/community-bengali.ts";
export const communityBengali = contentDoc<typeof Seed.communityBengali>("study", "community-bn");
export const bengaliConsentPilot = contentDoc<typeof Seed.bengaliConsentPilot>("consent-pilot", "bn");
export const bengaliConsentPilotCaptions = contentDoc<{ vtt: string }>("consent-pilot", "bn-captions").vtt;
