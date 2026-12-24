import type { EventHandler } from "./kafka/consumer";
import { learningLearnerDirectory } from "@workspace/db";
import { directoryHandler, type DirectoryTables } from "./directory-consumers";
import { releaseGuide } from "./guide-pool";

export const TABLES = { learners: learningLearnerDirectory } satisfies DirectoryTables;
const apply = directoryHandler(TABLES);

/**
 * Consumer group "learning-directory": copies learner.changed into Learning's learner directory and,
 * when someone is no longer a guide, releases them from the assignment pool (guide-pool.ts).
 */
export const handleLearningDirectory: EventHandler = async (event, tx) => {
  await apply(event, tx);
  const role = (event.payload as { details?: { role?: string } }).details?.role;
  const erased = (event.payload as { erased?: boolean }).erased;
  if (event.learnerId && (erased || (role && role !== "guide"))) await releaseGuide(tx, event.learnerId, event.eventId);
};
