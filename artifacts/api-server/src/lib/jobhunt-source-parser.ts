import { parseHTML } from "linkedom";

export type SourcePageCandidate = {
  url: string;
  title: string;
  excerpt: string;
  publishedAt: string | null;
  openDate: string | null;
  closeDate: string | null;
  lifecycle: "upcoming" | "open" | "closed" | "exam_announced" | "completed" | "cancelled" | "unknown";
};

export type ParsedSourcePage = {
  sectionUrls: string[];
  notices: SourcePageCandidate[];
};

const sectionLinkPattern = /career|recruit|vacanc|employment|what.?s new|current opening|notification|advertisement|notice board/i;
const noticeLinkPattern = /recruit|vacanc|employment|notification|advertisement|advt|apply|selection|appointment|post|career|job/i;
const irrelevantNoticePattern = /press releases?|press notes?|question papers?|q\.?a\.?b\.?|recruitment representation|recruitment cases? kept on hold|pending litigations?|general queries|legal matters|website maintenance|gazettes?|acts?\s*,?\s*\d{4}|applicants?(?:'|’) lists?|corrigenda?|scrutiny|answer keys?|syllab(?:us|i)|exam(?:ination)? calendar|tenders?|online recruitment application|\bora\b|marksheets?|mark sheets?|cut[- ]off|application forms?|correction of details|document uploading|^apply online$|^apply now\b|^archives?$/i;
const sectionOnlyTitle = /^(?:view all|read more|click here|careers?|recruitments?|recruitment notifications?|recruitment gos?|notifications?|vacancies|jobs?(?:\s*(?:&|and)\s*vacancies)?|notice board|current openings?|advertis?e?ments?|announcements?|news(?:\s*(?:&|and)\s*)?notifications?)$/i;
/** Navigation and archive links: pagination, "View more", month archives such as "May (40)". */
const navigationTitle = /^(?:(?:next|previous|prev|first|last|current)\s+page\b|view\s+(?:more|archive|all)\b|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+\d{4})?\s*\(\d+\)$|\d{4}\s*\(\d+\)$)|[»«›‹]|\b(?:how to apply|click to apply|get a quote|apply rti|rti online|status of posts|marks information)\b/i;
const navigationUrl = /[?&](?:page|month)=/i;
const labeledDate = String.raw`(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})`;
const indiaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isOfficialPortalUrl(raw: string, base?: string): URL | null {
  try {
    const url = new URL(raw, base);
    const host = url.hostname.toLowerCase();
    const officialHost = host.endsWith(".gov.in") || host.endsWith(".nic.in");
    if (
      url.protocol !== "https:"
      || !officialHost
      || url.username
      || url.password
      || (url.port && url.port !== "443")
    ) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function normalizeText(value: string | null | undefined, maxLength = 4_000): string {
  return (value ?? "").replace(/(?:open_in_new|arrow_right_alt)$/i, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function parseDateToken(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const numeric = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    const year = Number(numeric[3]);
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const named = /^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/.exec(trimmed);
  if (named) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const month = months.findIndex((short) => named[2].toLowerCase().startsWith(short)) + 1;
    const day = Number(named[1]);
    if (!month || day < 1 || day > 31) return null;
    return `${named[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

function labeledDateValue(text: string, labels: RegExp): string | null {
  const match = new RegExp(`(?:${labels.source}).{0,50}?${labeledDate}`, "i").exec(text);
  return parseDateToken(match?.[1]);
}

function dateTodayInIndia(now = new Date()): string {
  const parts = Object.fromEntries(indiaDay.formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function extractNoticeDates(text: string, now = new Date()) {
  const openDate = labeledDateValue(text, /(?:application\s+)?(?:opening|start|commencement)\s+date|applications?\s+(?:open(?:s)?|start)\s+on|apply\s+from/);
  const closeDate = labeledDateValue(text, /last\s+date(?:\s+(?:of\s+application|to\s+apply))?|closing\s+date|deadline|apply\s+by|applications?\s+close\s+on/);
  const publishedAt = labeledDateValue(text, /published\s+on|publication\s+date|notice\s+date|dated/);
  const today = dateTodayInIndia(now);
  let lifecycle: SourcePageCandidate["lifecycle"] = "unknown";
  if (closeDate && closeDate < today) lifecycle = "closed";
  else if (openDate && openDate > today) lifecycle = "upcoming";
  else if (closeDate && closeDate >= today) lifecycle = "open";
  return { openDate, closeDate, publishedAt, lifecycle };
}

function lifecycleFor(title: string, openDate: string | null, closeDate: string | null, now = new Date()): SourcePageCandidate["lifecycle"] {
  const context = title.toLowerCase();
  if (/cancel(?:led|lation)?|postpon(?:ed|ement)|withdrawn|abeyance/.test(context)) return "cancelled";
  if (/result\b|final merit|selected candidates?|appointment order|final selection/.test(context)) return "completed";
  if (/admit card|hall ticket|interview|viva|shortlist|document verification|skill test|recruitment test|written test|exam(?:ination)? (?:date|schedule)/.test(context)) return "exam_announced";
  const today = dateTodayInIndia(now);
  if (closeDate && closeDate < today) return "closed";
  if (openDate && openDate > today) return "upcoming";
  if (closeDate && closeDate >= today) return "open";
  return "unknown";
}

function toCandidate(url: URL, title: string, excerpt: string): SourcePageCandidate | null {
  const cleanTitle = normalizeText(title, 200);
  if (
    cleanTitle.length < 8
    || sectionOnlyTitle.test(cleanTitle)
    || navigationTitle.test(cleanTitle)
    || (navigationUrl.test(url.search) && cleanTitle.length < 40)
    || irrelevantNoticePattern.test(cleanTitle)
    || /^(?:download|details?|view(?: details| notice| pdf)?|click here|read more|apply now|apply online|archives?)$/i.test(cleanTitle)
    || !noticeLinkPattern.test(`${cleanTitle} ${url.pathname}`)
  ) return null;
  const details = extractNoticeDates(excerpt);
  return {
    url: url.href,
    title: cleanTitle,
    excerpt: normalizeText(excerpt),
    ...details,
    lifecycle: lifecycleFor(cleanTitle, details.openDate, details.closeDate),
  };
}

export function isSourceNoticeCandidate(title: string, rawUrl: string): boolean {
  const url = isOfficialPortalUrl(rawUrl);
  return Boolean(url && toCandidate(url, title, title));
}

const noticeUrlKeys = [
  "officialNoticeUrl", "noticeUrl", "notificationUrl", "advertisementUrl",
  "documentUrl", "pdfEnglishUrl", "pdfUrl", "fileUrl", "downloadUrl", "href",
];
const noticeTitleKeys = ["displayTitle", "noticeTitle", "advertisementTitle", "heading", "title", "name"];
const noticeArrayKey = /"(?:advertisements?|vacancies|jobnotices|recruitmentnotices|notifications|notices|jobopenings)"\s*:\s*\[/gi;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function balancedJsonValue(text: string, start: number): string | null {
  if (text[start] !== "[" && text[start] !== "{") return null;
  const opening = text[start];
  const closing = opening === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") inString = true;
    else if (char === opening) depth += 1;
    else if (char === closing) {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

function structuredValuesFromFlight(flightText: string): unknown[] {
  const values: unknown[] = [];
  for (const match of flightText.matchAll(noticeArrayKey)) {
    const start = match.index! + match[0].lastIndexOf("[");
    const raw = balancedJsonValue(flightText, start);
    if (!raw) continue;
    try { values.push(JSON.parse(raw)); } catch { /* Other Flight payload formats are ignored. */ }
  }
  return values;
}

function candidateFromStructuredRecord(record: Record<string, unknown>): SourcePageCandidate | null {
  const title = noticeTitleKeys.map((key) => record[key]).find((value): value is string => typeof value === "string" && value.trim().length > 0);
  const rawUrl = noticeUrlKeys.map((key) => record[key]).find((value): value is string => typeof value === "string" && /^https:\/\//i.test(value));
  if (!title || !rawUrl) return null;
  const url = isOfficialPortalUrl(rawUrl);
  if (!url) return null;
  const excerpt = normalizeText(Object.entries(record)
    .filter(([key, value]) => typeof value === "string" && /description|summary|postingdate|published|opening|closing|availableupto|lastdate/i.test(key))
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(" "));
  const candidate = toCandidate(url, title, excerpt);
  if (!candidate) return null;

  const dateFor = (...keys: string[]) => {
    const value = keys.map((key) => record[key]).find((item) => typeof item === "string");
    return parseDateToken(typeof value === "string" ? value : undefined);
  };
  const openDate = dateFor("openDate", "openingDate", "applicationStartDate", "applyFrom") ?? candidate.openDate;
  const closeDate = dateFor("closeDate", "closingDate", "applicationEndDate", "lastDate", "availableUpTo") ?? candidate.closeDate;
  const publishedAt = dateFor("publishedAt", "postingDate", "publishedDate", "noticeDate", "datePosted") ?? candidate.publishedAt;
  const lifecycle = lifecycleFor(title, openDate, closeDate);
  return { ...candidate, publishedAt, openDate, closeDate, lifecycle };
}

function walkStructuredValue(value: unknown, candidates: Map<string, SourcePageCandidate>, depth = 0) {
  if (depth > 12) return;
  if (Array.isArray(value)) {
    for (const item of value) walkStructuredValue(item, candidates, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  const candidate = candidateFromStructuredRecord(value);
  if (candidate) candidates.set(candidate.url, candidate);
  for (const child of Object.values(value)) walkStructuredValue(child, candidates, depth + 1);
}

function parseStructuredData(html: string, document: ReturnType<typeof parseHTML>["document"]): SourcePageCandidate[] {
  const candidates = new Map<string, SourcePageCandidate>();
  for (const script of document.querySelectorAll("script")) {
    const type = script.getAttribute("type")?.toLowerCase() ?? "";
    const id = script.getAttribute("id")?.toLowerCase() ?? "";
    if (type === "application/ld+json" || type === "application/json" || id === "__next_data__") {
      try { walkStructuredValue(JSON.parse(script.textContent ?? ""), candidates); } catch { /* Ignore unrelated inline scripts. */ }
    }
  }

  const flightPattern = /self\.__next_f\.push\(\[1,\s*("(?:\\.|[^"\\])*")\s*\]\)/g;
  for (const match of html.matchAll(flightPattern)) {
    try {
      const flightText = JSON.parse(match[1]!);
      for (const value of structuredValuesFromFlight(flightText)) walkStructuredValue(value, candidates);
    } catch { /* Ignore malformed or unrelated React Flight chunks. */ }
  }
  return [...candidates.values()].slice(0, 100);
}

export function parseHtmlRecruitmentPage(html: string, pageUrl: string): ParsedSourcePage {
  const { document } = parseHTML(html);
  const sections = new Set<string>();
  const notices = new Map<string, SourcePageCandidate>();
  for (const candidate of parseStructuredData(html, document)) notices.set(candidate.url, candidate);

  for (const anchor of document.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href")?.trim();
    if (!href || /^(?:#|javascript:|mailto:|tel:)/i.test(href)) continue;
    const url = isOfficialPortalUrl(href, pageUrl);
    if (!url) continue;

    const title = normalizeText(anchor.textContent, 240) || normalizeText(anchor.getAttribute("title"), 240);
    const container = anchor.closest("tr") ?? anchor.closest("li") ?? anchor.closest("article") ?? anchor.parentElement;
    const excerpt = normalizeText(container?.textContent ?? title);
    const searchable = `${title} ${url.pathname} ${excerpt}`;

    if (
      sectionLinkPattern.test(title)
      && !irrelevantNoticePattern.test(title)
      && url.href !== new URL(pageUrl).href
    ) sections.add(url.href);
    const candidate = toCandidate(url, title, excerpt);
    if (candidate && noticeLinkPattern.test(searchable)) notices.set(url.href, candidate);
  }

  return { sectionUrls: [...sections].slice(0, 5), notices: [...notices.values()].slice(0, 100) };
}

export function parseRecruitmentFeed(xml: string, feedUrl: string): SourcePageCandidate[] {
  const { document } = parseHTML(xml);
  const entries = [...document.querySelectorAll("item, entry")];
  const notices: SourcePageCandidate[] = [];
  for (const entry of entries.slice(0, 100)) {
    const title = normalizeText(entry.querySelector("title")?.textContent, 200);
    const description = normalizeText(
      entry.querySelector("description")?.textContent
      ?? entry.querySelector("summary")?.textContent
      ?? entry.querySelector("content")?.textContent,
    );
    const atomLink = entry.querySelector("link[href]")?.getAttribute("href");
    const rssLink = entry.querySelector("link")?.textContent?.trim();
    const url = isOfficialPortalUrl(atomLink || rssLink || "", feedUrl);
    if (!url) continue;
    const candidate = toCandidate(url, title, description);
    if (candidate) notices.push(candidate);
  }
  return notices;
}

/** Readable text of an HTML page, and the PDFs it links to (most notice-like first). */
export function pageTextAndPdfs(html: string, pageUrl: string) {
  const { document } = parseHTML(html);
  const links: Array<{ url: string; score: number }> = [];
  const pages: string[] = [];
  for (const anchor of document.querySelectorAll("a[href]")) {
    const url = isOfficialPortalUrl(anchor.getAttribute("href") ?? "", pageUrl);
    if (!url) continue;
    const anchorText = (anchor.textContent ?? "").replace(/\s+/g, " ").trim();
    // A sub-page that holds the notice itself, e.g. "Notification" or "View advertisement".
    if (!/\.pdf(?:$|[?#])/i.test(url.pathname + url.search)) {
      if (/^(?:view |detailed |download |read )?(?:the )?(?:notification|advertisement|advt\.?|notice)(?: pdf| details)?$/i.test(anchorText)
        && url.href !== pageUrl && !pages.includes(url.href)) pages.push(url.href);
      continue;
    }
    const label = `${anchor.textContent ?? ""} ${url.pathname}`;
    const score = (/advert|advt|notification|notice|detail|recruit|vacanc|post/i.test(label) ? 2 : 0) + (/english|eng\b/i.test(label) ? 1 : 0)
      - (/hindi|corrigend|result|syllab|answer/i.test(label) ? 2 : 0)
      // Site-wide documents linked from every page.
      - (/\brti\b|citizen|charter|privacy|disclaimer|handbook|policy|annual.report|\bact\b|manual|guideline|calendar|tender/i.test(label) ? 5 : 0);
    if (!links.some((link) => link.url === url.href)) links.push({ url: url.href, score });
  }
  // Viewer pages embed the notice itself (UPPSC's Open_PDF.aspx, for example).
  for (const frame of document.querySelectorAll("iframe[src], embed[src], object[data]")) {
    const raw = frame.getAttribute("src") ?? frame.getAttribute("data") ?? "";
    // PDF.js viewers name the real document in ?file=.
    const viewerFile = /[?&]file=([^&#]+)/.exec(raw)?.[1];
    const url = isOfficialPortalUrl(viewerFile ? decodeURIComponent(viewerFile) : raw, pageUrl);
    if (url && !links.some((link) => link.url === url.href)) links.push({ url: url.href, score: 4 });
  }
  for (const node of document.querySelectorAll("script, style, noscript, svg, nav, header, footer, form, iframe")) node.remove();
  for (const node of document.querySelectorAll("br, p, div, li, tr, h1, h2, h3, h4, h5, h6, table, section, article")) node.after(document.createTextNode("\n"));
  for (const cell of document.querySelectorAll("td, th")) cell.after(document.createTextNode(" | "));
  const text = (document.body?.textContent ?? "").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  // With a full page, follow only PDFs that look like the notice; a thin page may just wrap its PDF.
  const minimumScore = text.length < 1_500 ? -1 : 1;
  return {
    text,
    pdfs: links.filter((link) => link.score >= minimumScore).sort((a, b) => b.score - a.score).map((link) => link.url),
    /** Sub-pages named like the notice, to look in when the page has no document of its own. */
    pages: pages.slice(0, 2),
  };
}
