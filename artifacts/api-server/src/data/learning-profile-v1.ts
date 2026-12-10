import type * as Seed from "../content-seed/learning-profile-v1.ts";
import type { Part, ScaleId, InterestType, ReasoningSkill, ResponseScale, Text, Lang } from "../content-seed/learning-profile-v1.ts";
import { contentDoc } from "../lib/content-store.ts";

export type * from "../content-seed/learning-profile-v1.ts";
export const LANGS = ["en", "bn", "hi"] as const satisfies readonly Lang[];

const bank = contentDoc<{
  bankVersion: typeof Seed.bankVersion;
  reviewed: Record<Lang, boolean>;
  scaleLabels: Record<Exclude<ResponseScale, "choice">, Text[]>;
  parts: Part[];
  scaleTitles: Record<ScaleId, Text>;
  interestTitles: Record<InterestType, Text>;
  skillTitles: Record<ReasoningSkill, Text>;
}>("learning-profile", "v1");

export const { bankVersion, reviewed, scaleLabels, parts, scaleTitles, interestTitles, skillTitles } = bank;
export const partsForSitting = (sitting: 1 | 2) => parts.filter((p) => p.sitting === sitting);
export const itemById = new Map(parts.flatMap((p) => p.items.map((item) => [item.id, item] as const)));
export const partOfItem = new Map(parts.flatMap((p) => p.items.map((item) => [item.id, p.id] as const)));
