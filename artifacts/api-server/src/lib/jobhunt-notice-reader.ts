import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { PDFParse } from "pdf-parse";
import type { ChatCompletionContentPart } from "openai/resources/chat/completions";
import { db, jobhuntNoticeReadings, jobhuntNotices, jobhuntPosts } from "@workspace/db";
import { ai, AI_MODEL, textAiConfigured } from "./openrouter";
import { categoriesForLevels } from "./jobhunt-categories";
import { fetchPageRespectingRobots } from "./jobhunt-indexer";
import { checkExtraction, EXTRACTION_SCHEMA, INSTRUCTIONS, lifecycleFromDates, type Extraction } from "./jobhunt-notice-facts";
import { pageTextAndPdfs } from "./jobhunt-source-parser";
import { logger } from "./logger";
import { JOBHUNT_CATALOGUE } from "./jobhunt-data";
import { invalidateCache } from "./query-cache";

/**
 * The AI notice reader. The indexer only sees a link's title on a portal; this opens the
 * notice itself (an HTML page and/or its PDF), asks the model for the details a learner
 * needs (dates, posts, vacancies, qualifications, age limits, fee), checks them, and
 * writes them onto the auto-indexed notice and its posts. Quotes that back each value are
 * kept in jobhunt_notice_readings for the superadmin's review.
 *
 * Settings (environment):
 *   JOBHUNT_READER_ENABLED   "false" turns the background reader off (manual reads still work)
 *   JOBHUNT_READER_MODEL     model for OpenRouter and OpenAI fallbacks, default OPENROUTER_TEXT_MODEL
 *   JOBHUNT_READER_BATCH     notices per run, default 6; a run starts every 3 minutes
 */
export const READER_MODEL = process.env.JOBHUNT_READER_MODEL || AI_MODEL;
const BATCH = Math.max(1, Math.min(30, Number(process.env.JOBHUNT_READER_BATCH) || 6));
export const readerConfigured = textAiConfigured;
export const backgroundReaderEnabled = () => readerConfigured() && process.env.JOBHUNT_READER_ENABLED !== "false";

const MAX_DOCUMENT_BYTES = 15_000_000;
const MAX_FILE_FOR_MODEL = 9_000_000;
const MAX_TEXT = 60_000;
const MIN_USEFUL_TEXT = 600;
const MAX_ATTEMPTS = 3;
const CLAIM_MS = 20 * 60_000;
/** Stages worth reading: a notice a learner might still apply to. */
const READABLE_LIFECYCLES = ["unknown", "open", "upcoming"] as const;

export class ReaderError extends Error {
  /** retry: worth trying again later (network, server error); otherwise the notice is skipped. */
  constructor(message: string, readonly retry: boolean) { super(message); }
}

const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

// ---------- Getting the document ----------

export type NoticeDocument = { url: string; hash: string; text: string; scannedPdf: { url: string; bytes: Buffer } | null };

async function pdfText(bytes: Buffer): Promise<string> {
  const parser = new PDFParse({ data: bytes, isEvalSupported: false, useSystemFonts: false });
  try {
    const result = await parser.getText({ first: 30 });
    return result.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  } finally {
    await parser.destroy();
  }
}

const isPdf = (contentType: string, bytes: Buffer) => /pdf/i.test(contentType) || bytes.subarray(0, 5).toString("latin1") === "%PDF-";

async function fetchDocument(url: string) {
  let page;
  try {
    page = await fetchPageRespectingRobots(url, MAX_DOCUMENT_BYTES);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Policy refusals (robots.txt, host allowlist, size) will not change on retry.
    throw new ReaderError(message, !/robots|allowlist|Only HTTPS|larger than/i.test(message));
  }
  const status = page.response.status;
  if (!page.response.ok) throw new ReaderError(`The official site returned HTTP ${status}.`, status >= 500 || status === 429 || status === 408);
  return { url: page.url.href, bytes: page.bytes, text: page.text, contentType: page.response.headers.get("content-type") ?? "" };
}

const homePath = /^\/(?:(?:default|index|home)(?:\.aspx|\.php|\.html?|\.jsp)?)?\/?$/i;

export async function loadNoticeDocument(noticeUrl: string): Promise<NoticeDocument> {
  const first = await fetchDocument(noticeUrl);
  // Some portals send links that need a browser session back to the home page; that page is not the notice.
  if (homePath.test(new URL(first.url).pathname) && !homePath.test(new URL(noticeUrl).pathname)) {
    throw new ReaderError("The notice link leads to the portal's home page, so the notice could not be opened.", false);
  }
  if (isPdf(first.contentType, first.bytes)) {
    const text = await pdfText(first.bytes).catch(() => "");
    const hash = createHash("sha256").update(first.bytes).digest("hex");
    if (text.length >= MIN_USEFUL_TEXT) return { url: first.url, hash, text: text.slice(0, MAX_TEXT), scannedPdf: null };
    if (first.bytes.length > MAX_FILE_FOR_MODEL) throw new ReaderError("The notice is a scanned PDF too large to read.", false);
    return { url: first.url, hash, text, scannedPdf: { url: first.url, bytes: first.bytes } };
  }
  if (!/html|xml|text\/plain/i.test(first.contentType)) throw new ReaderError(`The notice is not a page or PDF (${first.contentType || "unknown type"}).`, false);

  const page = pageTextAndPdfs(first.text, first.url);
  const intro = `Notice page (${first.url}):\n${page.text.slice(0, 12_000)}`;
  // The notice page often only links to the advertisement PDF, which holds the details.
  const fromPdf = async (pdfUrl: string): Promise<NoticeDocument | null> => {
    try {
      const pdf = await fetchDocument(pdfUrl);
      if (!isPdf(pdf.contentType, pdf.bytes)) return null;
      const text = await pdfText(pdf.bytes).catch(() => "");
      const hash = createHash("sha256").update(pdf.bytes).digest("hex");
      const combined = `${intro}\n\nLinked notice PDF (${pdf.url}):\n${text}`.slice(0, MAX_TEXT);
      if (text.length >= MIN_USEFUL_TEXT) return { url: pdf.url, hash, text: combined, scannedPdf: null };
      if (pdf.bytes.length <= MAX_FILE_FOR_MODEL) return { url: pdf.url, hash, text: combined, scannedPdf: { url: pdf.url, bytes: pdf.bytes } };
    } catch (error) {
      logger.debug({ pdfUrl, error: error instanceof Error ? error.message : String(error) }, "JobHunt reader could not open a linked PDF");
    }
    return null;
  };
  for (const pdfUrl of page.pdfs.slice(0, 2)) {
    const found = await fromPdf(pdfUrl);
    if (found) return found;
  }
  // One level deeper: a "Notification" sub-page that is, or embeds, the document.
  for (const subUrl of page.pages) {
    const viaPdf = await fromPdf(subUrl);
    if (viaPdf) return viaPdf;
    try {
      const sub = await fetchDocument(subUrl);
      if (!/html/i.test(sub.contentType)) continue;
      for (const pdfUrl of pageTextAndPdfs(sub.text, sub.url).pdfs.slice(0, 1)) {
        const found = await fromPdf(pdfUrl);
        if (found) return found;
      }
    } catch { /* fall back to the page text below */ }
  }
  if (page.text.length < 200) throw new ReaderError("The notice page has almost no readable text.", false);
  return { url: first.url, hash: createHash("sha256").update(page.text).digest("hex"), text: page.text.slice(0, MAX_TEXT), scannedPdf: null };
}

// ---------- Asking the model ----------

export async function extractNotice(document: NoticeDocument, context: {
  title: string; authority: string; state: string | null; governmentLevel: string; listingUrl: string;
}, signal?: AbortSignal) {
  const intro = `Today is ${todayInIndia()}.
Listed on the portal of: ${context.authority} (${context.governmentLevel}${context.state ? `, ${context.state}` : ""})
Link title on the portal: ${context.title}
Notice address: ${context.listingUrl}
${document.scannedPdf ? "The notice is a scanned PDF, attached as a file. Read it from the pages." : "Document text follows."}`;
  const content: ChatCompletionContentPart[] = [{ type: "text", text: `${intro}\n\n${document.text}`.trim() }];
  if (document.scannedPdf) {
    content.push({ type: "file", file: { filename: "notice.pdf", file_data: `data:application/pdf;base64,${document.scannedPdf.bytes.toString("base64")}` } });
  }
  let completion;
  try {
    completion = await ai.chat.completions.create({
      model: READER_MODEL,
      max_completion_tokens: 12_000,
      response_format: { type: "json_schema", json_schema: { name: "notice_facts", strict: true, schema: EXTRACTION_SCHEMA as unknown as Record<string, unknown> } },
      messages: [{ role: "system", content: INSTRUCTIONS }, { role: "user", content }],
    }, { signal, timeout: 120_000, usage: { area: "jobhunt-notices", userId: null } });
  } catch (error) {
    throw new ReaderError(`The AI service could not read the notice: ${error instanceof Error ? error.message : String(error)}`.slice(0, 400), true);
  }
  const text = completion.choices[0]?.message?.content ?? "";
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new ReaderError("The AI reply was not valid JSON.", true); }
  logger.info({ model: completion.model, usage: completion.usage, scanned: !!document.scannedPdf }, "JobHunt notice read");
  return checkExtraction(raw);
}

// ---------- Writing the result ----------

async function applyExtraction(noticeId: string, facts: Extraction) {
  await db.transaction(async (tx) => {
    const [notice] = await tx.select().from(jobhuntNotices).where(eq(jobhuntNotices.id, noticeId)).for("update").limit(1);
    // Only auto-indexed and draft (pending) notices are filled in; reviewed ones belong to the superadmin.
    if (!notice || (notice.verificationState !== "indexed" && notice.verificationState !== "pending")) return;
    const now = new Date();
    const keep = <T>(value: T | null, current: T | null) => value ?? current;
    const lifecycle = facts.kind === "recruitment"
      ? lifecycleFromDates(facts.openDate ?? notice.openDate, facts.closeDate ?? notice.closeDate, todayInIndia())
      : facts.kind === "result" ? "completed" : facts.kind === "exam_update" ? "exam_announced"
      // Hide a non-vacancy only when the reader is sure; an unclear page keeps its current stage.
      : facts.confidence === "low" ? notice.lifecycle : "archived";

    let officialNumber = notice.officialNumber;
    if (facts.officialNumber && facts.officialNumber !== notice.officialNumber) {
      const [taken] = await tx.select({ id: jobhuntNotices.id }).from(jobhuntNotices)
        .where(and(eq(jobhuntNotices.authority, notice.authority), eq(jobhuntNotices.officialNumber, facts.officialNumber), ne(jobhuntNotices.id, noticeId))).limit(1);
      if (!taken) officialNumber = facts.officialNumber;
    }
    await tx.update(jobhuntNotices).set({
      title: facts.title || notice.title,
      officialNumber,
      department: keep(facts.department, notice.department),
      sector: facts.kind === "recruitment" ? facts.sector : notice.sector,
      publishedAt: keep(facts.publishedAt, notice.publishedAt),
      openDate: keep(facts.openDate, notice.openDate),
      closeDate: keep(facts.closeDate, notice.closeDate),
      applicationFee: keep(facts.applicationFee, notice.applicationFee),
      applicationUrl: keep(facts.applicationUrl, notice.applicationUrl),
      lifecycle: notice.verificationState === "pending" && lifecycle === "archived" ? notice.lifecycle : lifecycle,
      verificationNote: notice.verificationState === "indexed"
        ? "Details read from the official notice by AI. Confirm every date and requirement on the notice before applying."
        : notice.verificationNote,
      updatedAt: now,
    }).where(eq(jobhuntNotices.id, noticeId));

    if (!facts.posts.length) return;
    // Update posts in place (saved jobs and trackers point at post ids), add any extra ones.
    const existing = await tx.select({ id: jobhuntPosts.id }).from(jobhuntPosts)
      .where(eq(jobhuntPosts.noticeId, noticeId)).orderBy(asc(jobhuntPosts.createdAt), asc(jobhuntPosts.id));
    for (const [index, post] of facts.posts.entries()) {
      const values = {
        title: post.title,
        postCode: post.postCode,
        vacancies: post.vacancies,
        employmentType: post.employmentType,
        payRange: post.payRange,
        locations: post.locations.length ? post.locations : notice.state ? [notice.state] : [],
        categories: categoriesForLevels(post.requiredQualificationLevels),
        requiredQualificationLevels: post.requiredQualificationLevels,
        requiredSubjects: post.requiredSubjects,
        qualificationSummary: post.qualificationSummary,
        minimumPercentage: post.minimumPercentage,
        allowsPursuing: post.allowsPursuing,
        minimumAge: post.minimumAge,
        maximumAge: post.maximumAge,
        ageCutoffDate: post.ageCutoffDate,
        selectionStages: post.selectionStages,
        description: post.description,
        eligibilityRules: post.rules,
        updatedAt: now,
      };
      const current = existing[index];
      if (current) await tx.update(jobhuntPosts).set(values).where(eq(jobhuntPosts.id, current.id));
      else await tx.insert(jobhuntPosts).values({ id: randomUUID(), noticeId, examId: null, ...values, createdAt: new Date(now.getTime() + index) });
    }
  });
}

// ---------- Scheduling ----------

/** Takes the notice for this run so two runs (or two servers) never read it at once. */
async function claim(noticeId: string, force: boolean) {
  const now = new Date();
  const [row] = await db.insert(jobhuntNoticeReadings).values({
    noticeId, state: "pending", attempts: 1, nextAttemptAt: new Date(now.getTime() + CLAIM_MS),
  }).onConflictDoUpdate({
    target: jobhuntNoticeReadings.noticeId,
    set: { attempts: force ? 1 : sql`${jobhuntNoticeReadings.attempts} + 1`, nextAttemptAt: new Date(now.getTime() + CLAIM_MS), updatedAt: now },
    setWhere: force ? undefined : and(eq(jobhuntNoticeReadings.state, "pending"), lte(jobhuntNoticeReadings.nextAttemptAt, now)),
  }).returning();
  return row ?? null;
}

export type ReadResult = { noticeId: string; state: "read" | "failed" | "skipped" | "pending" | "busy"; error: string | null };

/** Reads one notice now. `force` re-reads even when the document has not changed. */
export async function readNotice(noticeId: string, { force = false } = {}): Promise<ReadResult> {
  const claimed = await claim(noticeId, force);
  if (!claimed) return { noticeId, state: "busy", error: "This notice is already being read." };
  // The notice, its posts and its reading state may all change below.
  return readClaimed(noticeId, claimed).finally(() => invalidateCache(JOBHUNT_CATALOGUE));
}

async function readClaimed(noticeId: string, claimed: NonNullable<Awaited<ReturnType<typeof claim>>>): Promise<ReadResult> {
  const [notice] = await db.select().from(jobhuntNotices).where(eq(jobhuntNotices.id, noticeId)).limit(1);
  if (!notice) return { noticeId, state: "skipped", error: "Notice not found." };
  const finish = (values: Partial<typeof jobhuntNoticeReadings.$inferInsert>) =>
    db.update(jobhuntNoticeReadings).set({ ...values, updatedAt: new Date() }).where(eq(jobhuntNoticeReadings.noticeId, noticeId));
  try {
    const document = await loadNoticeDocument(notice.officialNoticeUrl);
    const facts = await extractNotice(document, {
      title: notice.title, authority: notice.authority, state: notice.state, governmentLevel: notice.governmentLevel, listingUrl: notice.officialNoticeUrl,
    });
    await applyExtraction(noticeId, facts);
    await finish({
      state: "read", documentUrl: document.url, documentHash: document.hash, model: READER_MODEL, kind: facts.kind,
      confidence: facts.confidence, evidence: facts.evidence, note: facts.note, error: null, readAt: new Date(), nextAttemptAt: new Date(),
    });
    return { noticeId, state: "read", error: null };
  } catch (error) {
    const reader = error instanceof ReaderError ? error : new ReaderError(error instanceof Error ? error.message : String(error), true);
    const giveUp = !reader.retry || claimed.attempts >= MAX_ATTEMPTS;
    const state = !reader.retry ? "skipped" : giveUp ? "failed" : "pending";
    await finish({ state, error: reader.message.slice(0, 500), nextAttemptAt: new Date(Date.now() + claimed.attempts * 2 * 60 * 60_000) });
    logger.warn({ noticeId, state, error: reader.message }, "JobHunt notice could not be read");
    return { noticeId, state, error: reader.message };
  }
}

/** Notices waiting for a first read or a retry, newest first. */
async function dueNotices(limit: number) {
  const now = new Date();
  return db.select({ id: jobhuntNotices.id }).from(jobhuntNotices)
    .leftJoin(jobhuntNoticeReadings, eq(jobhuntNoticeReadings.noticeId, jobhuntNotices.id))
    .where(and(
      eq(jobhuntNotices.verificationState, "indexed"),
      inArray(jobhuntNotices.lifecycle, [...READABLE_LIFECYCLES]),
      or(isNull(jobhuntNoticeReadings.noticeId), and(eq(jobhuntNoticeReadings.state, "pending"), lte(jobhuntNoticeReadings.nextAttemptAt, now))),
    ))
    .orderBy(sql`${jobhuntNotices.lastSeenAt} desc nulls last`, desc(jobhuntNotices.createdAt))
    .limit(limit);
}

export async function runDueReadings(limit = BATCH) {
  const due = await dueNotices(limit);
  const results: ReadResult[] = [];
  for (let index = 0; index < due.length; index += 2) {
    results.push(...await Promise.all(due.slice(index, index + 2).map(({ id }) => readNotice(id))));
  }
  return results;
}

export function startNoticeReader() {
  if (!backgroundReaderEnabled()) {
    logger.info("JobHunt notice reader is off (no configured text AI provider or JOBHUNT_READER_ENABLED=false)");
    return () => {};
  }
  let active = false;
  const tick = async () => {
    if (active) return;
    active = true;
    try {
      const results = await runDueReadings();
      if (results.length) logger.info({ read: results.filter((r) => r.state === "read").length, total: results.length }, "JobHunt reader run finished");
    } catch (error) {
      logger.error({ error: error instanceof Error ? error.message : String(error) }, "JobHunt reader run failed");
    } finally {
      active = false;
    }
  };
  const startup = setTimeout(() => void tick(), 60_000);
  const interval = setInterval(() => void tick(), 3 * 60_000);
  return () => { clearTimeout(startup); clearInterval(interval); };
}

/** How far the reader has got with auto-indexed notices a learner could still act on. */
export async function readerProgress() {
  const rows = await db.select({ state: jobhuntNoticeReadings.state, n: count() }).from(jobhuntNotices)
    .leftJoin(jobhuntNoticeReadings, eq(jobhuntNoticeReadings.noticeId, jobhuntNotices.id))
    .where(eq(jobhuntNotices.verificationState, "indexed"))
    .groupBy(jobhuntNoticeReadings.state);
  const [unread] = await db.select({ n: count() }).from(jobhuntNotices)
    .leftJoin(jobhuntNoticeReadings, eq(jobhuntNoticeReadings.noticeId, jobhuntNotices.id))
    .where(and(eq(jobhuntNotices.verificationState, "indexed"), inArray(jobhuntNotices.lifecycle, [...READABLE_LIFECYCLES]), isNull(jobhuntNoticeReadings.noticeId)));
  const by = (state: string) => rows.find((row) => row.state === state)?.n ?? 0;
  return { enabled: backgroundReaderEnabled(), read: by("read"), waiting: (unread?.n ?? 0) + by("pending"), failed: by("failed"), skipped: by("skipped") };
}
