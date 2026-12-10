/**
 * Seed copy of the platform content. The server never reads these files: it reads the
 * content_documents table. `pnpm --filter @workspace/scripts run content:seed` copies these
 * documents into an empty database; tests load them into the in-memory store directly.
 */
import { readFileSync } from "node:fs";
import { assessmentV1 } from "./assessment-v1.ts";
import { assessmentV2 } from "./assessment-v2.ts";
import { assessmentV3 } from "./assessment-v3.ts";
import { consentPilot, consentPilotScript } from "./consent-pilot.ts";
import { scaleText, interestText, reasoningText, adaptText, fitOptions } from "./learning-profile-text.ts";
import { bankVersion, reviewed, scaleLabels, parts, scaleTitles, interestTitles, skillTitles } from "./learning-profile-v1.ts";
import { communityChapters } from "./study/index.ts";
import { communityBengali, bengaliConsentPilot, bengaliConsentPilotCaptions } from "./study/community-bengali.ts";

export type SeedDocument = { kind: string; key: string; position: number; body: unknown };

type SeedCourse = { id: string; modules: { content: string }[] } & Record<string, unknown>;

function catalogue(): SeedCourse[] {
  const raw = JSON.parse(readFileSync(new URL("./courses.json", import.meta.url), "utf8")) as SeedCourse[];
  // Course 01's module summaries come from its authored chapters.
  return raw.map((course) => course.id !== "01" ? course : {
    ...course,
    modules: course.modules.map((module, index) => {
      const chapter = communityChapters[index];
      if (!chapter) throw new Error("Missing authored chapter for the Community Survey course.");
      return { ...module, content: `${chapter.sections[0]!.body}\n\nThe study book contains the full chapter, practical activity, instructional diagram, animated Adhya-voiced video lesson and adaptive teaching exercise. This is an authored teaching draft awaiting academic review; supervised work and evaluation remain separate.` };
    }),
  });
}

export function seedDocuments(): SeedDocument[] {
  const doc = (kind: string, key: string, body: unknown, position = 0): SeedDocument =>
    ({ kind, key, position, body: JSON.parse(JSON.stringify(body)) });
  return [
    ...catalogue().map((course, index) => doc("course", course.id, course, index)),
    doc("assessment", "v1", assessmentV1),
    doc("assessment", "v2", assessmentV2),
    doc("assessment", "v3", assessmentV3),
    doc("learning-profile", "v1", { bankVersion, reviewed, scaleLabels, parts, scaleTitles, interestTitles, skillTitles }),
    doc("learning-profile", "text", { scaleText, interestText, reasoningText, adaptText, fitOptions }),
    doc("study", "community-en", communityChapters),
    doc("study", "community-bn", communityBengali),
    doc("consent-pilot", "en", consentPilot),
    doc("consent-pilot", "bn", bengaliConsentPilot),
    doc("consent-pilot", "bn-captions", { vtt: bengaliConsentPilotCaptions }),
    doc("consent-pilot", "script", consentPilotScript),
  ];
}
