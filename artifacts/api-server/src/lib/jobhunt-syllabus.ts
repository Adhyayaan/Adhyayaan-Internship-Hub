import type { ChatCompletionContentPart } from "openai/resources/chat/completions";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { db, jobhuntNoticeSyllabi, jobhuntNotices, jobhuntPosts, type JobhuntNoticeSyllabus } from "@workspace/db";
import { ai } from "./openrouter";
import { loadNoticeDocument, READER_MODEL, readerConfigured, type NoticeDocument } from "./jobhunt-notice-reader";
import { checkSyllabus, SYLLABUS_INSTRUCTIONS, SYLLABUS_SCHEMA } from "./jobhunt-syllabus-rules";
import { logger } from "./logger";

/**
 * Prepares the syllabus of a notice a student has saved. It reads the official notice with the same
 * document loader as the notice reader and asks the model for the syllabus it prints, or, when it prints
 * none, for a study outline that the app labels as AI-prepared. One row per notice is shared by every
 * student who saves it.
 */

const MAX_ATTEMPTS = 3;
const CLAIM_MS = 10 * 60_000;
const RETRY_AFTER_MS = 15 * 60_000;
const MAX_RUNNING = 2;

export const syllabusAvailable = () => readerConfigured();

type NoticeContext = {
  title: string; authority: string; department: string | null; state: string | null; governmentLevel: string; officialNoticeUrl: string;
  posts: Array<{ title: string; qualificationSummary: string; selectionStages: string[] }>;
};

async function askForSyllabus(context: NoticeContext, document: NoticeDocument | null) {
  const posts = context.posts.slice(0, 12).map((post) =>
    `- ${post.title}${post.qualificationSummary ? ` (qualification: ${post.qualificationSummary})` : ""}${post.selectionStages.length ? ` · stages: ${post.selectionStages.join(" → ")}` : ""}`).join("\n");
  const intro = `Notice: ${context.title}
Authority: ${context.authority}${context.department ? `, ${context.department}` : ""} (${context.governmentLevel}${context.state ? `, ${context.state}` : ""})
Official notice: ${context.officialNoticeUrl}
Posts:
${posts || "- Not listed"}
${document ? (document.scannedPdf ? "The notice is a scanned PDF, attached as a file." : "Notice text follows.") : "The notice document could not be opened. Prepare a study outline from the details above."}`;
  const content: ChatCompletionContentPart[] = [{ type: "text", text: `${intro}\n\n${document?.text ?? ""}`.trim() }];
  if (document?.scannedPdf) {
    content.push({ type: "file", file: { filename: "notice.pdf", file_data: `data:application/pdf;base64,${document.scannedPdf.bytes.toString("base64")}` } });
  }
  const completion = await ai.chat.completions.create({
    model: READER_MODEL,
    max_completion_tokens: 8_000,
    temperature: 0,
    response_format: { type: "json_schema", json_schema: { name: "notice_syllabus", strict: true, schema: SYLLABUS_SCHEMA as unknown as Record<string, unknown> } },
    messages: [{ role: "system", content: SYLLABUS_INSTRUCTIONS }, { role: "user", content }],
  }, { timeout: 120_000, usage: { area: "jobhunt-syllabus", userId: null } });
  logger.info({ model: completion.model, usage: completion.usage, document: !!document }, "JobHunt syllabus prepared");
  return checkSyllabus(JSON.parse(completion.choices[0]?.message?.content ?? ""));
}

/** Takes the notice for this process, unless another one holds it or it is ready. */
async function claim(noticeId: string): Promise<JobhuntNoticeSyllabus | null> {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + CLAIM_MS);
  await db.insert(jobhuntNoticeSyllabi).values({ noticeId }).onConflictDoNothing();
  const [claimed] = await db.update(jobhuntNoticeSyllabi)
    .set({ state: "pending", lockedUntil, updatedAt: now })
    .where(and(
      eq(jobhuntNoticeSyllabi.noticeId, noticeId),
      inArray(jobhuntNoticeSyllabi.state, ["pending", "failed"]),
      lt(jobhuntNoticeSyllabi.attempts, MAX_ATTEMPTS),
      or(isNull(jobhuntNoticeSyllabi.lockedUntil), lt(jobhuntNoticeSyllabi.lockedUntil, now)),
    )).returning();
  return claimed ?? null;
}

export async function prepareNoticeSyllabus(noticeId: string): Promise<void> {
  const claimed = await claim(noticeId);
  if (!claimed) return;
  try {
    const [notice] = await db.select().from(jobhuntNotices).where(eq(jobhuntNotices.id, noticeId)).limit(1);
    if (!notice) throw new Error("The notice no longer exists.");
    const posts = await db.select({
      title: jobhuntPosts.title, qualificationSummary: jobhuntPosts.qualificationSummary, selectionStages: jobhuntPosts.selectionStages,
    }).from(jobhuntPosts).where(eq(jobhuntPosts.noticeId, noticeId));
    // Without the document the model can still prepare an outline from the notice's details.
    const document = await loadNoticeDocument(notice.officialNoticeUrl).catch((error: unknown) => {
      logger.info({ noticeId, error: error instanceof Error ? error.message : String(error) }, "Syllabus: notice document unavailable");
      return null;
    });
    const syllabus = await askForSyllabus({ ...notice, posts }, document);
    await db.update(jobhuntNoticeSyllabi).set({
      ...syllabus, state: "ready", documentUrl: document?.url ?? null, model: READER_MODEL, error: null,
      attempts: claimed.attempts + 1, lockedUntil: null, preparedAt: new Date(), updatedAt: new Date(),
    }).where(eq(jobhuntNoticeSyllabi.noticeId, noticeId));
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 400);
    logger.warn({ noticeId, error: message }, "JobHunt syllabus could not be prepared");
    await db.update(jobhuntNoticeSyllabi).set({
      state: "failed", error: message, attempts: claimed.attempts + 1,
      // Wait before another attempt, so a failing notice is not retried on every page load.
      lockedUntil: new Date(Date.now() + RETRY_AFTER_MS), updatedAt: new Date(),
    }).where(eq(jobhuntNoticeSyllabi.noticeId, noticeId));
  }
}

const queue: string[] = [];
const queued = new Set<string>();
let running = 0;

function drain() {
  while (running < MAX_RUNNING && queue.length) {
    const noticeId = queue.shift()!;
    running += 1;
    void prepareNoticeSyllabus(noticeId)
      .catch((error: unknown) => logger.error({ err: error, noticeId }, "JobHunt syllabus preparation crashed"))
      .finally(() => { running -= 1; queued.delete(noticeId); drain(); });
  }
}

/** Queues the notices whose syllabus is missing, or failed and may be tried again. Returns at once. */
export function requestSyllabi(noticeIds: string[], existing: Map<string, JobhuntNoticeSyllabus>) {
  if (!syllabusAvailable()) return;
  const now = Date.now();
  for (const noticeId of new Set(noticeIds)) {
    const row = existing.get(noticeId);
    const due = !row || (row.state !== "ready" && row.attempts < MAX_ATTEMPTS && (!row.lockedUntil || row.lockedUntil.getTime() < now));
    if (!due || queued.has(noticeId)) continue;
    queued.add(noticeId);
    queue.push(noticeId);
  }
  drain();
}

export async function syllabiFor(noticeIds: string[]) {
  if (!noticeIds.length) return new Map<string, JobhuntNoticeSyllabus>();
  const rows = await db.select().from(jobhuntNoticeSyllabi).where(inArray(jobhuntNoticeSyllabi.noticeId, noticeIds));
  return new Map(rows.map((row) => [row.noticeId, row]));
}

/** What a student sees for one notice: the syllabus, or why it is not there yet. */
export function syllabusView(row: JobhuntNoticeSyllabus | undefined) {
  const status = row?.state === "ready" ? "ready"
    : !syllabusAvailable() ? "unavailable"
    : row && row.state === "failed" && row.attempts >= MAX_ATTEMPTS ? "failed"
    : "preparing";
  return {
    status,
    source: row?.state === "ready" ? row.source : null,
    examName: row?.examName ?? null,
    sections: row?.state === "ready" ? row.sections : [],
    stages: row?.state === "ready" ? row.stages : [],
    evidence: row?.state === "ready" ? row.evidence : [],
    note: row?.state === "ready" ? row.note : "",
    documentUrl: row?.documentUrl ?? null,
    preparedAt: row?.preparedAt?.toISOString() ?? null,
  } as const;
}
