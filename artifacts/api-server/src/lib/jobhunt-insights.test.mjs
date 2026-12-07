import test from "node:test";
import assert from "node:assert/strict";
import { jobhuntInsights } from "./jobhunt-insights.ts";

const job = (id, over = {}) => ({
  id, title: `Post ${id}`, authority: "SSC", sector: "General administration", publishedAt: null, closeDate: null,
  match: { label: "Good match", score: 70, checked: true }, eligibility: { status: "eligible" }, ...over,
});

test("overview numbers come from the scored notices, the student's list and their tracker", () => {
  const today = "2026-12-07";
  const actionable = [
    job("a", { closeDate: "2026-12-09", publishedAt: "2026-12-05" }),
    job("b", { closeDate: "2026-12-20", sector: "Railways" }),
    job("c", { match: { label: "Low match", score: 30, checked: true } }),
    job("d", { match: { label: "Not eligible", score: 0, checked: true }, eligibility: { status: "not_eligible" } }),
    job("e", { closeDate: "2026-12-06" }),
  ];
  const insights = jobhuntInsights({
    actionable,
    mine: [
      { ...job("b", { closeDate: "2026-12-20" }), saved: true, applicationStatus: null },
      { ...job("a", { closeDate: "2026-12-09" }), saved: false, applicationStatus: "planning" },
      { ...job("x", { closeDate: "2026-11-01" }), saved: true, applicationStatus: null },
    ],
    applications: [{ status: "planning" }, { status: "applied" }, { status: "applied" }],
    today,
    weeks: 3,
  });
  assert.equal(insights.actionableCount, 5);
  assert.equal(insights.recommendedCount, 3);
  assert.equal(insights.eligibleCount, 4);
  assert.equal(insights.closingThisWeekCount, 1);
  assert.equal(insights.newThisWeekCount, 1);
  assert.deepEqual(insights.matchBands.map((band) => band.count), [0, 3, 0, 1, 1]);
  assert.deepEqual(insights.topSectors, [{ sector: "General administration", count: 2 }, { sector: "Railways", count: 1 }]);
  assert.deepEqual(insights.deadlineWeeks, [
    { weekStart: "2026-12-07", count: 1 }, { weekStart: "2026-12-14", count: 1 }, { weekStart: "2026-12-21", count: 0 },
  ]);
  assert.deepEqual(insights.upcomingDeadlines.map((entry) => [entry.jobId, entry.daysLeft]), [["a", 2], ["b", 13]]);
  assert.equal(insights.pipeline.find((stage) => stage.status === "applied").count, 2);
  assert.equal(insights.pipeline.length, 11);
});
