import type { LearningReport } from '@workspace/api-client-react';

// Pure: shared with the mobile app (artifacts/mobile/src/shared.ts).

/** The "Quick summary" of a learning report: reasoning, the highest and lowest self-ratings, and the top-rated interests. */
export function reportSummary(report: LearningReport) {
  const reasoning = report.dimensions.find((d) => d.id === 'reasoning');
  const selfRatings = report.dimensions.filter((d) => d.id !== 'reasoning');
  const highest = selfRatings.length ? Math.max(...selfRatings.map((d) => d.score / d.maxScore)) : null;
  const lowest = selfRatings.length ? Math.min(...selfRatings.map((d) => d.score / d.maxScore)) : null;
  const highNames = highest === null ? [] : selfRatings.filter((d) => d.score / d.maxScore === highest).map((d) => d.title);
  const lowNames = lowest === null ? [] : selfRatings.filter((d) => d.score / d.maxScore === lowest).map((d) => d.title);
  const interestScores = report.careers.filter((c) => typeof c.interestScore === 'number');
  const highestInterest = interestScores.length ? Math.max(...interestScores.map((c) => c.interestScore!)) : 0;
  const interestNames = interestScores.filter((c) => c.interestScore === highestInterest).map((c) => c.title);
  return { reasoning, selfRatings, highest, lowest, highNames, lowNames, interestScores, highestInterest, interestNames };
}
