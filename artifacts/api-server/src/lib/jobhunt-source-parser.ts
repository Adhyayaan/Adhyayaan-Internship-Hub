import { parseHTML } from "linkedom";

export type SourcePageCandidate = {
  url: string;
  title: string;
  excerpt: string;
  publishedAt: string | null;
  openDate: string | null;
  closeDate: string | null;
  lifecycle: "upcoming" | "open" | "closed" | "unknown";
};

export type ParsedSourcePage = {
  sectionUrls: string[];
  notices: SourcePageCandidate[];
};

const sectionLinkPattern = /career|recruit|vacanc|employment|what.?s new|current opening|notification|advertisement|notice board/i;
const noticeLinkPattern = /recruit|vacanc|employment|notification|advertisement|advt|apply|selection|appointment|post|career|job/i;
const irrelevantNoticePattern = /question papers?|recruitment representation|applicants?(?:'|’) lists?|corrigenda?|scrutiny|interview schedules?|admit cards?|answer keys?|syllab(?:us|i)|exam(?:ination)? calendar|tenders?/i;
const sectionOnlyTitle = /^(?:view all|read more|click here|careers?|recruitment|recruitment notifications?|notifications?|vacancies|notice board|current openings?|advertisements?)$/i;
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
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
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

function toCandidate(url: URL, title: string, excerpt: string): SourcePageCandidate | null {
  const cleanTitle = normalizeText(title, 200);
  if (
    cleanTitle.length < 8
    || sectionOnlyTitle.test(cleanTitle)
    || irrelevantNoticePattern.test(cleanTitle)
    || !noticeLinkPattern.test(`${cleanTitle} ${url.pathname}`)
  ) return null;
  const details = extractNoticeDates(excerpt);
  return {
    url: url.href,
    title: cleanTitle,
    excerpt: normalizeText(excerpt),
    ...details,
  };
}

export function parseHtmlRecruitmentPage(html: string, pageUrl: string): ParsedSourcePage {
  const { document } = parseHTML(html);
  const sections = new Set<string>();
  const notices = new Map<string, SourcePageCandidate>();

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
      && !sectionOnlyTitle.test(title)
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

