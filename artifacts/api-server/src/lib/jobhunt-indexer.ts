import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, lt, lte, or } from "drizzle-orm";
import {
  db,
  jobhuntNoticeReadings,
  jobhuntNotices,
  jobhuntPosts,
  jobhuntSources,
  type JobhuntSource,
} from "@workspace/db";
import { jobhuntSourceSeeds } from "../content-seed/jobhunt-source-seeds";
import {
  isOfficialPortalUrl,
  isSourceNoticeCandidate,
  parseHtmlRecruitmentPage,
  parseRecruitmentFeed,
  type SourcePageCandidate,
} from "./jobhunt-source-parser";
import { logger } from "./logger";
import { JOBHUNT_CATALOGUE } from "./jobhunt-data";
import { invalidateCache } from "./query-cache";

const bodyLimit = 2_000_000;
const sourceLockMs = 5 * 60_000;
const redirectLimit = 4;
const indexerUserAgent = "AdhyayaanJobHuntIndexer/1.0";
const robotsCache = new Map<string, { text: string; expiresAt: number }>();

type FetchedPage = { response: Response; text: string; bytes: Buffer; url: URL };

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function responseBytesLimited(response: Response, limit = bodyLimit): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error(`The official document is larger than the ${Math.round(limit / 1_000_000)} MB limit.`);
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return Buffer.from(merged.buffer, merged.byteOffset, merged.byteLength);
}

async function fetchOfficialPage(rawUrl: string, limit = bodyLimit): Promise<FetchedPage> {
  let target = isOfficialPortalUrl(rawUrl);
  if (!target) throw new Error("Only HTTPS .gov.in and .nic.in sources can be indexed.");

  for (let redirectCount = 0; redirectCount <= redirectLimit; redirectCount += 1) {
    const response = await fetch(target.href, {
      headers: {
        "User-Agent": indexerUserAgent,
        Accept: "text/html,application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.5",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(18_000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error(`Official portal redirected without a destination (${response.status}).`);
      const redirected = isOfficialPortalUrl(location, target.href);
      if (!redirected) throw new Error("The official portal redirected outside the .gov.in/.nic.in allowlist.");
      target = redirected;
      continue;
    }

    const bytes = await responseBytesLimited(response, limit);
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    return { response, text, bytes, url: target };
  }
  throw new Error("The official portal exceeded the redirect limit.");
}

function robotsAllows(robotsText: string, path: string): boolean {
  const lines = robotsText.split(/\r?\n/).map((line) => line.split("#", 1)[0]?.trim() ?? "");
  const rules: Array<{ allow: boolean; path: string }> = [];
  let matchingGroup = false;
  let sawUserAgent = false;

  for (const line of lines) {
    if (!line) continue;
    const [rawKey, ...rawValue] = line.split(":");
    const key = rawKey?.trim().toLowerCase();
    const value = rawValue.join(":").trim();
    if (key === "user-agent") {
      if (sawUserAgent && matchingGroup && rules.length) break;
      matchingGroup = value === "*";
      sawUserAgent = true;
      continue;
    }
    if (key === "allow" || key === "disallow") {
      if (matchingGroup && value) rules.push({ allow: key === "allow", path: value });
    } else if (key) {
      sawUserAgent = false;
      matchingGroup = false;
    }
  }

  const matchingRules = rules.filter((rule) => path.startsWith(rule.path)).sort((a, b) => b.path.length - a.path.length);
  return matchingRules.length === 0 || matchingRules[0]!.allow;
}

async function robotsTextFor(sourceUrl: URL): Promise<string> {
  const cacheKey = sourceUrl.origin;
  const cached = robotsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.text;

  const response = await fetchOfficialPage(new URL("/robots.txt", sourceUrl.origin).href);
  if (response.response.status === 404) {
    robotsCache.set(cacheKey, { text: "", expiresAt: Date.now() + 6 * 60 * 60_000 });
    return "";
  }
  if (!response.response.ok) {
    throw new Error(`Could not read the portal's robots.txt (HTTP ${response.response.status}).`);
  }
  robotsCache.set(cacheKey, { text: response.text, expiresAt: Date.now() + 6 * 60 * 60_000 });
  return response.text;
}

/** Fetches an official .gov.in/.nic.in page or document, honouring robots.txt and the redirect allowlist. */
export async function fetchPageRespectingRobots(rawUrl: string, limit = bodyLimit): Promise<FetchedPage> {
  const url = isOfficialPortalUrl(rawUrl);
  if (!url) throw new Error("Only HTTPS .gov.in and .nic.in pages can be indexed.");
  const robots = await robotsTextFor(url);
  if (!robotsAllows(robots, `${url.pathname}${url.search}`)) {
    throw new Error("The portal's robots.txt disallows indexing this page.");
  }
  return fetchOfficialPage(url.href, limit);
}

function candidateKey(candidate: SourcePageCandidate): string {
  const url = new URL(candidate.url);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

async function crawlSource(source: JobhuntSource): Promise<{ candidates: SourcePageCandidate[]; httpStatus: number }> {
  const start = isOfficialPortalUrl(source.sourceUrl);
  if (!start) throw new Error("The stored source URL is not an approved HTTPS government portal.");
  const firstPage = await fetchPageRespectingRobots(start.href);
  if (!firstPage.response.ok) {
    throw Object.assign(new Error(`Official portal returned HTTP ${firstPage.response.status}.`), { httpStatus: firstPage.response.status });
  }
  const contentType = firstPage.response.headers.get("content-type")?.toLowerCase() ?? "";
  const isFeed = source.sourceType === "rss" || source.sourceType === "atom";
  if (isFeed ? !/(?:xml|rss|atom)/.test(contentType) : !/(?:html|xhtml|xml)/.test(contentType)) {
    throw new Error(`The portal returned an unsupported content type: ${contentType || "unknown"}.`);
  }

  let candidates: SourcePageCandidate[] = [];
  if (source.sourceType === "rss" || source.sourceType === "atom") {
    candidates = parseRecruitmentFeed(firstPage.text, firstPage.url.href);
  } else {
    const parsed = parseHtmlRecruitmentPage(firstPage.text, firstPage.url.href);
    candidates.push(...parsed.notices);
    for (const sectionUrl of parsed.sectionUrls.slice(0, 4)) {
      await wait(350);
      try {
        const sectionPage = await fetchPageRespectingRobots(sectionUrl);
        if (!sectionPage.response.ok) continue;
        candidates.push(...parseHtmlRecruitmentPage(sectionPage.text, sectionPage.url.href).notices);
      } catch (error) {
        logger.warn({ sourceId: source.id, error: error instanceof Error ? error.message : String(error) }, "JobHunt source section could not be indexed");
      }
    }
  }

  const unique = new Map<string, SourcePageCandidate>();
  for (const candidate of candidates) {
    unique.set(candidateKey(candidate), candidate);
  }
  return { candidates: [...unique.values()].slice(0, 100), httpStatus: firstPage.response.status };
}

function fingerprint(sourceId: string, url: string): string {
  return createHash("sha256").update(`${sourceId}\n${candidateKey({ url, title: "", excerpt: "", publishedAt: null, openDate: null, closeDate: null, lifecycle: "unknown" })}`).digest("hex");
}

async function saveSourceCandidates(source: JobhuntSource, candidates: SourcePageCandidate[]) {
  const now = new Date();
  let indexedCount = 0;
  await db.transaction(async (tx) => {
    // Load what already exists for every candidate up front (at most 100), instead of a few queries per candidate.
    // Candidates are unique by canonical URL, so rows written in the loop never match a later candidate.
    const keyed = candidates.map((candidate) => {
      const canonicalUrl = candidateKey(candidate);
      return { candidate, canonicalUrl, sourceFingerprint: fingerprint(source.id, canonicalUrl) };
    });
    const existingRows = keyed.length ? await tx.select().from(jobhuntNotices)
      .where(and(eq(jobhuntNotices.sourceId, source.id), inArray(jobhuntNotices.sourceFingerprint, keyed.map((k) => k.sourceFingerprint)))) : [];
    const existingByFingerprint = new Map(existingRows.map((row) => [row.sourceFingerprint, row]));
    const existingIds = existingRows.map((row) => row.id);
    const [readings, posts] = existingIds.length ? await Promise.all([
      tx.select({ noticeId: jobhuntNoticeReadings.noticeId, state: jobhuntNoticeReadings.state }).from(jobhuntNoticeReadings)
        .where(inArray(jobhuntNoticeReadings.noticeId, existingIds)),
      tx.select({ id: jobhuntPosts.id, noticeId: jobhuntPosts.noticeId }).from(jobhuntPosts)
        .where(inArray(jobhuntPosts.noticeId, existingIds)),
    ]) : [[], []];
    const readingByNotice = new Map(readings.map((row) => [row.noticeId, row]));
    const postByNotice = new Map<string, { id: string }>();
    for (const post of posts) if (!postByNotice.has(post.noticeId)) postByNotice.set(post.noticeId, post);
    const newUrls = keyed.filter((k) => !existingByFingerprint.has(k.sourceFingerprint)).map((k) => k.canonicalUrl);
    const manualUrls = new Set(newUrls.length ? (await tx.select({ url: jobhuntNotices.officialNoticeUrl }).from(jobhuntNotices)
      .where(inArray(jobhuntNotices.officialNoticeUrl, newUrls))).map((row) => row.url) : []);

    for (const { candidate, canonicalUrl, sourceFingerprint } of keyed) {
      const existing = existingByFingerprint.get(sourceFingerprint);

      if (existing) {
        // A notice a superadmin has reviewed, or one the AI reader has filled in, holds better
        // details than this link: only record that the portal still lists it.
        const reading = readingByNotice.get(existing.id);
        if (existing.verificationState !== "indexed" || reading?.state === "read") {
          await tx.update(jobhuntNotices).set({ lastSeenAt: now }).where(eq(jobhuntNotices.id, existing.id));
          indexedCount += 1;
          continue;
        }
        const openDate = candidate.openDate ?? existing.openDate;
        const closeDate = candidate.closeDate ?? existing.closeDate;
        await tx.update(jobhuntNotices).set({
          title: candidate.title,
          authority: source.authority,
          governmentLevel: source.governmentLevel,
          state: source.state,
          officialNoticeUrl: canonicalUrl,
          publishedAt: candidate.publishedAt ?? existing.publishedAt,
          openDate,
          closeDate,
          lifecycle: candidate.lifecycle !== "unknown" ? candidate.lifecycle : existing.lifecycle === "archived" ? "unknown" : existing.lifecycle,
          lastSeenAt: now,
          updatedAt: now,
        }).where(eq(jobhuntNotices.id, existing.id));
        const post = postByNotice.get(existing.id);
        if (post) {
          await tx.update(jobhuntPosts).set({
            title: candidate.title,
            locations: source.state ? [source.state] : [],
            description: candidate.excerpt,
            updatedAt: now,
          }).where(eq(jobhuntPosts.id, post.id));
        }
        indexedCount += 1;
        continue;
      }

      if (manualUrls.has(canonicalUrl)) continue;

      const noticeId = randomUUID();
      await tx.insert(jobhuntNotices).values({
        id: noticeId,
        sourceId: source.id,
        sourceFingerprint,
        lastSeenAt: now,
        officialNumber: null,
        title: candidate.title,
        authority: source.authority,
        department: null,
        governmentLevel: source.governmentLevel,
        state: source.state,
        sector: "Government recruitment",
        publishedAt: candidate.publishedAt,
        openDate: candidate.openDate,
        closeDate: candidate.closeDate,
        applicationFee: null,
        officialNoticeUrl: canonicalUrl,
        applicationUrl: null,
        lifecycle: candidate.lifecycle,
        verificationState: "indexed",
        verificationNote: "Automatically indexed from an official portal. Confirm every requirement and date on the source before applying.",
        lastVerifiedAt: null,
      });
      await tx.insert(jobhuntPosts).values({
        id: randomUUID(),
        noticeId,
        examId: null,
        title: candidate.title,
        postCode: null,
        vacancies: null,
        employmentType: "Not stated",
        payRange: null,
        locations: source.state ? [source.state] : [],
        categories: [],
        requiredQualificationLevels: [],
        requiredSubjects: [],
        qualificationSummary: "",
        minimumPercentage: null,
        allowsPursuing: false,
        minimumAge: null,
        maximumAge: null,
        ageCutoffDate: null,
        selectionStages: [],
        description: candidate.excerpt,
      });
      indexedCount += 1;
    }
    const existingIndexed = await tx.select({
      id: jobhuntNotices.id,
      title: jobhuntNotices.title,
      officialNoticeUrl: jobhuntNotices.officialNoticeUrl,
    }).from(jobhuntNotices).where(and(
      eq(jobhuntNotices.sourceId, source.id),
      eq(jobhuntNotices.verificationState, "indexed"),
    ));
    const irrelevantIds = existingIndexed
      .filter((record) => !isSourceNoticeCandidate(record.title, record.officialNoticeUrl))
      .map((record) => record.id);
    if (irrelevantIds.length) {
      await tx.update(jobhuntNotices).set({ lifecycle: "archived", updatedAt: now })
        .where(inArray(jobhuntNotices.id, irrelevantIds));
    }
    const staleBefore = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
    await tx.update(jobhuntNotices).set({ lifecycle: "archived", updatedAt: now })
      .where(and(
        eq(jobhuntNotices.sourceId, source.id),
        eq(jobhuntNotices.verificationState, "indexed"),
        lt(jobhuntNotices.lastSeenAt, staleBefore),
      ));
  });
  return indexedCount;
}

async function setSourceResult(
  sourceId: string,
  result: { httpStatus?: number; indexedCount: number; error?: string },
) {
  const now = new Date();
  const [source] = await db.select({ pollIntervalMinutes: jobhuntSources.pollIntervalMinutes })
    .from(jobhuntSources).where(eq(jobhuntSources.id, sourceId)).limit(1);
  const interval = Math.min(1440, Math.max(60, source?.pollIntervalMinutes ?? 360));
  await db.update(jobhuntSources).set({
    lockedUntil: null,
    lastFetchedAt: now,
    lastSuccessAt: result.error ? undefined : now,
    lastHttpStatus: result.httpStatus ?? null,
    lastIndexedCount: result.indexedCount,
    lastError: result.error?.slice(0, 500) ?? null,
    nextFetchAt: new Date(now.getTime() + interval * 60_000),
    updatedAt: now,
  }).where(eq(jobhuntSources.id, sourceId));
}

async function archiveIrrelevantIndexedNotices() {
  const records = await db.select({
    id: jobhuntNotices.id,
    title: jobhuntNotices.title,
    officialNoticeUrl: jobhuntNotices.officialNoticeUrl,
  }).from(jobhuntNotices).where(eq(jobhuntNotices.verificationState, "indexed"));
  const irrelevantIds = records
    .filter((record) => !isSourceNoticeCandidate(record.title, record.officialNoticeUrl))
    .map((record) => record.id);
  if (irrelevantIds.length) {
    await db.update(jobhuntNotices).set({ lifecycle: "archived", updatedAt: new Date() })
      .where(inArray(jobhuntNotices.id, irrelevantIds));
    await invalidateCache(JOBHUNT_CATALOGUE);
    logger.info({ archivedCount: irrelevantIds.length }, "Archived irrelevant JobHunt source records");
  }
}

async function refreshClaimedSource(source: JobhuntSource) {
  try {
    const result = await crawlSource(source);
    const indexedCount = await saveSourceCandidates(source, result.candidates).finally(() => invalidateCache(JOBHUNT_CATALOGUE));
    await setSourceResult(source.id, { httpStatus: result.httpStatus, indexedCount });
    logger.info({ sourceId: source.id, indexedCount }, "JobHunt official source indexed");
    return { sourceId: source.id, indexedCount, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Source indexing failed.";
    const httpStatus = typeof error === "object" && error !== null && "httpStatus" in error
      ? Number(error.httpStatus)
      : undefined;
    await setSourceResult(source.id, { httpStatus, indexedCount: 0, error: message });
    logger.warn({ sourceId: source.id, error: message }, "JobHunt official source indexing failed");
    return { sourceId: source.id, indexedCount: 0, error: message };
  }
}

async function claimSource(sourceId: string, dueOnly: boolean): Promise<JobhuntSource | null> {
  const now = new Date();
  const conditions = [
    eq(jobhuntSources.id, sourceId),
    eq(jobhuntSources.enabled, true),
    or(isNull(jobhuntSources.lockedUntil), lte(jobhuntSources.lockedUntil, now))!,
  ];
  if (dueOnly) conditions.push(lte(jobhuntSources.nextFetchAt, now));
  const [claimed] = await db.update(jobhuntSources).set({
    lockedUntil: new Date(now.getTime() + sourceLockMs),
    lastAttemptAt: now,
  }).where(and(...conditions)).returning();
  return claimed ?? null;
}

export async function initializeJobhuntSources() {
  const seeds = jobhuntSourceSeeds.map((source, index) => ({
    ...source,
    nextFetchAt: new Date(Date.now() + index * 1_000),
  }));
  await db.insert(jobhuntSources).values(seeds).onConflictDoNothing();
  await archiveIrrelevantIndexedNotices();
  logger.info({ sourceCount: seeds.length }, "JobHunt official source registry is ready");
}

export async function refreshJobhuntSource(sourceId: string) {
  const source = await claimSource(sourceId, false);
  if (!source) return { sourceId, indexedCount: 0, error: "This source is disabled or is already being checked." };
  return refreshClaimedSource(source);
}

export async function runDueJobhuntSources() {
  const now = new Date();
  const due = await db.select({ id: jobhuntSources.id }).from(jobhuntSources)
    .where(and(
      eq(jobhuntSources.enabled, true),
      lte(jobhuntSources.nextFetchAt, now),
      or(isNull(jobhuntSources.lockedUntil), lte(jobhuntSources.lockedUntil, now))!,
    ))
    .orderBy(asc(jobhuntSources.nextFetchAt))
    .limit(40);

  const results: Awaited<ReturnType<typeof refreshClaimedSource>>[] = [];
  for (let index = 0; index < due.length; index += 4) {
    const batch = due.slice(index, index + 4);
    const batchResults = await Promise.all(batch.map(async ({ id }) => {
      const source = await claimSource(id, true);
      return source ? refreshClaimedSource(source) : null;
    }));
    results.push(...batchResults.filter((result): result is Awaited<ReturnType<typeof refreshClaimedSource>> => result !== null));
  }
  return results;
}

export function startJobhuntIndexer() {
  let active = false;
  const tick = async () => {
    if (active) return;
    active = true;
    try {
      await runDueJobhuntSources();
    } catch (error) {
      logger.error({ error: error instanceof Error ? error.message : String(error) }, "JobHunt indexer cycle failed");
    } finally {
      active = false;
    }
  };

  const startup = setTimeout(() => void tick(), 15_000);
  const interval = setInterval(() => void tick(), 15 * 60_000);
  return () => {
    clearTimeout(startup);
    clearInterval(interval);
  };
}
