import type { assessmentV2 as Seed, Item, Slot } from "../content-seed/assessment-v2.ts";
import { contentDoc } from "../lib/content-store.ts";

export type { Item, Slot };
export const assessmentV2 = contentDoc<typeof Seed>("assessment", "v2");

export function selectItem(slot: Slot, previous: Item | undefined, choice: number | undefined): Item {
  if (!("length" in slot)) return slot;
  if (!previous || choice === undefined) throw new Error("Adaptive follow-up has no previous answer.");
  if (previous.id.startsWith("sj")) return slot[choice % 2];
  const high = previous.correct !== undefined ? choice === previous.correct : choice >= 3;
  return slot[high ? 1 : 0];
}
