import { and, eq, inArray } from "drizzle-orm";
import { communicationLearnerDirectory as directory, db } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import { rpc } from "../rpc/client";

export type Person = { id: string; name: string; role: string };

const identity = () => rpc("communication", "identity", identityV1.IdentityService);

/**
 * Names and roles to show, from Communication's learner directory; anyone not in it yet (an account made
 * moments ago, or while Kafka is down) is asked of Identity. Erased accounts are left out.
 */
export async function peopleByIds(ids: string[]): Promise<Map<string, Person>> {
  const wanted = [...new Set(ids.filter(Boolean))];
  const found = new Map<string, Person>();
  if (!wanted.length) return found;
  const rows = await db.select({ id: directory.id, name: directory.name, role: directory.role, erased: directory.erased })
    .from(directory).where(inArray(directory.id, wanted));
  const known = new Set(rows.map((row) => row.id));
  for (const row of rows) if (!row.erased) found.set(row.id, { id: row.id, name: row.name, role: row.role });
  const missing = wanted.filter((id) => !known.has(id));
  if (missing.length) {
    const { learners } = await identity().batchGetLearners({ learnerIds: missing });
    for (const person of learners) found.set(person.id, { id: person.id, name: person.name, role: person.role });
  }
  return found;
}

/**
 * The conversation's members whose keys and devices count: the student while a student, the guide while a
 * guide. Roles are asked of Identity now: a guide who stopped being one drops out of the thread at once.
 */
export async function activeParticipants(room: { userId: string; guideId: string | null }): Promise<string[]> {
  const { learners } = await identity().batchGetLearners({ learnerIds: [room.userId, ...(room.guideId ? [room.guideId] : [])] });
  return learners.filter((person) => (person.id === room.userId && person.role === "student")
    || (person.id === room.guideId && person.role === "guide")).map((person) => person.id);
}

/** A learner in Communication's directory, still present (not erased). */
export const presentInDirectory = (id: string) => and(eq(directory.id, id), eq(directory.erased, false));
