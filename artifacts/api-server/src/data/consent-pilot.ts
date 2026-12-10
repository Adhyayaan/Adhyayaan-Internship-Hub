import type { PilotVideo } from "@workspace/api-zod";
import type { consentPilotScript as Script } from "../content-seed/consent-pilot.ts";
import { contentDoc } from "../lib/content-store.ts";

export const consentPilot = contentDoc<PilotVideo>("consent-pilot", "en");
export const consentPilotScript = contentDoc<typeof Script>("consent-pilot", "script");
