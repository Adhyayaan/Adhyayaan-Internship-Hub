import type { ChapterSource } from "../../content-seed/study/types.ts";
import { contentDoc } from "../../lib/content-store.ts";

export const communityChapters = contentDoc<ChapterSource[]>("study", "community-en");
