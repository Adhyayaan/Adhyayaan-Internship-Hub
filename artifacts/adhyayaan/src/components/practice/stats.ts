/** Pure rules for the Practice page, shared with the mobile app. */

export type ConceptStat = { name: string; correct: number; total: number };
export type LevelStats = Record<string, { c: number; t: number }>;
type Scored = { feedback: { cognitiveLevel: string; concept: string; correct: boolean }[] };

export const DIFF = ['', 'Foundation', 'Intermediate', 'Advanced'];
export const MIN_QUESTION_COUNT = 2;
export const MAX_QUESTION_COUNT = 50;

export const SKILLS = [
  { key: 'understand', label: 'Understand' },
  { key: 'apply', label: 'Apply' },
  { key: 'analyze', label: 'Analyse' },
] as const;

export const conceptState = (c: ConceptStat) => {
  const r = c.correct / Math.max(1, c.total);
  return r >= 0.67 ? 'secure' : r < 0.5 ? 'review' : 'building';
};

/** Correct and total answers per question type, across scored sets. */
export function levelStats(finished: Scored[]): LevelStats {
  const m: LevelStats = {};
  finished.forEach((a) => a.feedback.forEach((f) => { const k = f.cognitiveLevel; m[k] ??= { c: 0, t: 0 }; m[k].t++; if (f.correct) m[k].c++; }));
  return m;
}

/** Answers per concept (case-insensitive), most practised first. */
export function conceptStats(finished: Scored[]): ConceptStat[] {
  const m = new Map<string, ConceptStat>();
  finished.forEach((a) => a.feedback.forEach((f) => {
    const key = f.concept.trim();
    const s = m.get(key.toLowerCase()) ?? { name: key, correct: 0, total: 0 };
    s.total++; if (f.correct) s.correct++;
    m.set(key.toLowerCase(), s);
  }));
  return [...m.values()].sort((p, q) => q.total - p.total);
}

export type SolutionBlock = { kind: 'list'; items: string[] } | { kind: 'text'; text: string };

/** The explanation as a worked solution: "- " or "1." lines become a list; other lines are paragraphs. */
export function solutionBlocks(text: string): SolutionBlock[] {
  const blocks: SolutionBlock[] = [];
  for (const line of text.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (m) { if (last?.kind === 'list') last.items.push(m[1]!); else blocks.push({ kind: 'list', items: [m[1]!] }); }
    else blocks.push({ kind: 'text', text: line });
  }
  return blocks;
}
