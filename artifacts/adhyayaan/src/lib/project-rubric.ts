/** One rubric criterion and the marks a guide gave it. */
export type RubricCriterion = { criterion: string; marks: number };

// "1. Research question — 25 marks", "- Analysis: 25 marks", "Reflection (25 marks)", "| Analysis | 25 |"
const markLine = /^\s*(?:\d{1,2}[.)]\s+|[-*•]\s+)?\**(.+?)\**\s*(?:[—–:|-]|\()\s*(\d{1,3})\s*(?:marks?|pts?|points?)?\s*\)?\s*\|?\s*$/i;

/**
 * Reads criterion names and marks from a guide's free-text rubric, so the page can draw the real
 * mark split. It returns an empty list when the text does not clearly list marks; the page then
 * shows the rubric as text only and never guesses.
 */
export function parseRubricMarks(rubric: string): RubricCriterion[] {
  const criteria: RubricCriterion[] = [];
  for (const raw of rubric.split(/\r?\n/)) {
    const line = raw.replace(/^\s*\|/, '').trim();
    if (!line || /^total\b/i.test(line) || /^[-|:\s]+$/.test(line)) continue;
    const match = markLine.exec(line);
    if (!match) continue;
    const criterion = match[1]!.replace(/[|*_#`]/g, '').trim();
    const marks = Number(match[2]);
    if (!criterion || criterion.length > 120 || !Number.isInteger(marks) || marks < 1 || marks > 100) continue;
    if (/^(criterion|criteria|marks?)$/i.test(criterion)) continue;
    criteria.push({ criterion, marks });
  }
  const total = criteria.reduce((sum, c) => sum + c.marks, 0);
  return criteria.length >= 2 && criteria.length <= 8 && total <= 200 ? criteria : [];
}

/** How a rubric criterion score reads to a learner. Low bands also get a word label, and every criterion shows its score and percentage, so colour is never the only signal. */
export type ScoreBand = 'strong' | 'fair' | 'attention' | 'focus';

export function scoreBand(score: number, max: number): ScoreBand {
  const pct = max > 0 ? (score / max) * 100 : 0;
  if (pct >= 75) return 'strong';
  if (pct >= 50) return 'fair';
  if (pct >= 30) return 'attention';
  return 'focus';
}

/** The weakest criterion, as the one thing to work on first; none when every criterion is strong. */
export function keyFocus<T extends { criterion: string; score: number; maxScore: number }>(criteria: T[]): T | null {
  let weakest: T | null = null;
  let weakestPct = Infinity;
  for (const c of criteria) {
    if (c.maxScore <= 0) continue;
    const pct = c.score / c.maxScore;
    if (pct < weakestPct) { weakest = c; weakestPct = pct; }
  }
  return weakest && weakestPct < 0.75 ? weakest : null;
}
