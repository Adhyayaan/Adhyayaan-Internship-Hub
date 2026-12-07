import test from "node:test";
import assert from "node:assert/strict";
import {
  extractNoticeDates,
  isOfficialPortalUrl,
  parseHtmlRecruitmentPage,
  parseRecruitmentFeed,
} from "./jobhunt-source-parser.ts";

test("accepts HTTPS Indian government portal URLs and rejects other hosts", () => {
  assert.equal(isOfficialPortalUrl("https://ssc.gov.in/notices")?.hostname, "ssc.gov.in");
  assert.equal(isOfficialPortalUrl("https://recruitment.example.com/"), null);
  assert.equal(isOfficialPortalUrl("http://ssc.gov.in/"), null);
  assert.equal(isOfficialPortalUrl("https://ssc.gov.in.evil.example/"), null);
});

test("extracts official recruitment links and labeled application dates", () => {
  const html = `
    <html><body>
      <a href="/candidate-corner/advertisement">Recruitment Notifications</a>
      <table><tr>
        <td>Advertisement No. 07/2026</td>
        <td><a href="/files/recruitment-assistant-2026.pdf">Recruitment for Assistant Engineer posts</a></td>
        <td>Application opens on 01/04/2026. Last date to apply: 05/05/2026.</td>
      </tr></table>
    </body></html>`;
  const parsed = parseHtmlRecruitmentPage(html, "https://ssc.gov.in/");
  assert.equal(parsed.sectionUrls[0], "https://ssc.gov.in/candidate-corner/advertisement");
  assert.equal(parsed.notices.length, 1);
  assert.equal(parsed.notices[0]?.title, "Recruitment for Assistant Engineer posts");
  assert.equal(parsed.notices[0]?.openDate, "2026-04-01");
  assert.equal(parsed.notices[0]?.closeDate, "2026-05-05");
});

test("does not index exam resources and generic portal menus as vacancies", () => {
  const html = `<html><body>
    <a href="/advertisements">Advertisements</a>
    <a href="/recruitment/notices">News &amp; Notifications</a>
    <a href="/recruitment/applicants">Applicants' List</a>
    <a href="/recruitment/question-paper">Recruitment Representation on Question Papers</a>
    <a href="/recruitment/advertisement-04-2026">Advertisement 04/2026: Recruitment of field assistants</a>
  </body></html>`;
  const parsed = parseHtmlRecruitmentPage(html, "https://upsc.gov.in/");
  assert.equal(parsed.sectionUrls[0], "https://upsc.gov.in/advertisements");
  assert.equal(parsed.notices.length, 1);
  assert.match(parsed.notices[0]?.title ?? "", /field assistants/i);
});

test("labels recruitment milestones and excludes unrelated press or resource links", () => {
  const html = `<html><body>
    <a href="/recruitment/assistant-engineer">Recruitment of Assistant Engineer posts</a>
    <a href="/recruitment/interview-assistant-engineer">Interview notification for Assistant Engineer recruitment</a>
    <a href="/recruitment/result-assistant-engineer">Final result for Assistant Engineer recruitment</a>
    <a href="/recruitment/cancelled-assistant-engineer">Cancellation of Assistant Engineer recruitment</a>
    <a href="/recruitment/press-release">Press release regarding Assistant Engineer recruitment</a>
    <a href="/recruitment/question-paper">Question paper for Assistant Engineer recruitment</a>
  </body></html>`;
  const parsed = parseHtmlRecruitmentPage(html, "https://psc.gov.in/");
  assert.deepEqual(parsed.notices.map(({ lifecycle }) => lifecycle), ["unknown", "exam_announced", "completed", "cancelled"]);
});

test("extracts official notices from server-rendered Next.js records", () => {
  const payload = JSON.stringify(
    '2:[["$","$L29",null,{"advertisements":[{"id":28283,"title":"Advertisement No.","displayTitle":"Advertisement No. - 14 - 2026","pdfEnglishUrl":"https://www.upsc.gov.in/uploads/2026/11/AdvtNo-14-2026-Engl.pdf","postingDate":"27/11/2026","availableUpTo":"$undefined"}]}]]',
  );
  const html = `<html><body>
    <a href="https://upsconline.nic.in/">Apply Now</a>
    <a href="/archived-advertisements/">Archives</a>
    <script>self.__next_f.push([1,${payload}])</script>
  </body></html>`;
  const parsed = parseHtmlRecruitmentPage(html, "https://www.upsc.gov.in/advertisements/");
  assert.equal(parsed.notices.length, 1);
  assert.equal(parsed.notices[0]?.title, "Advertisement No. - 14 - 2026");
  assert.equal(parsed.notices[0]?.publishedAt, "2026-11-27");
  assert.equal(parsed.notices[0]?.url, "https://www.upsc.gov.in/uploads/2026/11/AdvtNo-14-2026-Engl.pdf");
});

test("maps notice windows to upcoming, open, closed, or unknown", () => {
  assert.equal(extractNoticeDates("Application opening date: 15/06/2026. Last date: 30/06/2026.", new Date("2026-06-01T00:00:00Z")).lifecycle, "upcoming");
  assert.equal(extractNoticeDates("Opening date: 01/06/2026. Last date to apply: 30/06/2026.", new Date("2026-06-10T00:00:00Z")).lifecycle, "open");
  assert.equal(extractNoticeDates("Last date to apply: 30/05/2026.", new Date("2026-06-10T00:00:00Z")).lifecycle, "closed");
  assert.equal(extractNoticeDates("Recruitment notice released.", new Date("2026-06-10T00:00:00Z")).lifecycle, "unknown");
});

test("reads Atom feeds only when item links stay on official government hosts", () => {
  const feed = `<?xml version="1.0"?><feed><entry>
    <title>Recruitment notification for clerks</title>
    <link rel="alternate" href="https://psc.gov.in/recruitment/clerks"/>
    <summary>Last date to apply: 20/08/2026</summary>
  </entry><entry>
    <title>Recruitment on an external site</title>
    <link href="https://example.com/job"/>
  </entry></feed>`;
  const notices = parseRecruitmentFeed(feed, "https://psc.gov.in/feed.xml");
  assert.equal(notices.length, 1);
  assert.equal(notices[0]?.url, "https://psc.gov.in/recruitment/clerks");
  assert.equal(notices[0]?.closeDate, "2026-08-20");
});

test("skips pagination, archive and month-count links but keeps bare advertisement numbers", () => {
  const html = `<html><body><ul>
    <li><a href="https://mpsc.mizoram.gov.in/posts?month=May&year=2026">May (40)</a></li>
    <li><a href="https://www.keralapsc.gov.in/notifications?page=1&tid=All">Next page ››</a></li>
    <li><a href="https://tpsc.tripura.gov.in/archive-advertisement">View Archive</a></li>
    <li><a href="https://lakshadweep.gov.in/notice_category/recruitment/">Recruitments</a></li>
    <li><a href="https://dnh.gov.in/notice_category/job/">Job &amp; Vacancies</a></li>
    <li><a href="https://gpsc.gujarat.gov.in/HowtoApplyPay">How to Apply</a></li>
    <li><a href="https://gpsc.gujarat.gov.in/AdvertisementDetail?no=2381&amp;tab=">Advt 53/2026-27</a></li>
    <li><a href="https://psc.wb.gov.in/recruitment/clerkship-2026.pdf">Recruitment to the post of Clerk, 2026</a></li>
  </ul></body></html>`;
  const titles = parseHtmlRecruitmentPage(html, "https://psc.wb.gov.in/").notices.map((notice) => notice.title);
  assert.deepEqual(titles.sort(), ["Advt 53/2026-27", "Recruitment to the post of Clerk, 2026"]);
});
