/**
 * Rules that keep practice sets from repeating. Pure, so they can be tested without the AI or the database.
 *
 * A model given the same course and the same instructions tends to write the same questions, so each set
 * is pointed at a rotating slice of the course's modules and a different mix of question styles, and every
 * generated question is checked against the learner's earlier questions for that course at every level.
 */

export const QUESTIONS_PER_BATCH = 10;
/**
 * Two questions whose character-trigram overlap (Dice coefficient) is at or above this are treated as the same question.
 * Measured on real sets: reworded repeats scored 0.6–0.7, while different questions on the same course scored below 0.5.
 */
export const TOO_SIMILAR = 0.6;

/** Ways to ask about an idea. Each batch gets a different selection, so sets differ in kind as well as topic. */
export const QUESTION_ANGLES = [
  "spot the mistake in what someone did and choose the fix",
  "choose the best next step in a realistic situation",
  "interpret a short record, observation or piece of data",
  "compare two approaches and choose the better one for the situation",
  "explain an idea correctly to a supervisor, client or community member",
  "check the quality of a finished piece of work",
  "make an ethical, safety or consent decision",
  "predict what will happen if something is done or skipped",
  "decide which evidence supports a claim",
  "plan or order the steps of a task",
  "troubleshoot why something went wrong",
  "apply a rule or definition to an unfamiliar example",
] as const;

/**
 * How a question is presented. Without this the model writes nearly every question as "<Name> is an intern working
 * on …", which reads as the same question again even when the topic changes.
 */
export const QUESTION_FORMATS = [
  "a short scenario about a named person (at most one in five questions use this format)",
  "a direct question with no story",
  "a short quoted extract (a sentence, caption, headline, note or record) for the learner to judge",
  "a small table or list of figures to interpret",
  "a message or instruction from a supervisor, client or community member",
  "a statement to evaluate: which option correctly says whether it is right and why",
  "a before-and-after comparison of two versions of the same work",
] as const;

/** Practice levels, described so that sets at different levels differ in kind, not only in wording. */
export const LEVEL_GUIDE: Record<number, string> = {
  1: "Foundation: each question checks one core idea with a short, concrete, everyday example. Keep the scenario to one or two sentences and guide the reasoning.",
  2: "Intermediate: each question puts an idea to work in a new, realistic workplace situation where the learner must combine two or three given facts.",
  3: "Advanced: each question gives a richer case with competing evidence, a trade-off or a flawed decision to critique. All distractors must be plausible to a partly prepared learner.",
};

export type CognitiveLevel = "understand" | "apply" | "analyze";
/** After one question of each kind, extra questions follow the level: more recall at Foundation, more analysis at Advanced. */
const COGNITIVE_EXTRAS: Record<number, CognitiveLevel[]> = {
  1: ["understand", "apply"],
  2: ["apply", "analyze", "understand"],
  3: ["analyze", "apply"],
};

/**
 * The cognitive level of each question in a batch, in order. Every batch of three or more covers all three levels;
 * a batch of two takes the two that suit the practice level.
 */
export function cognitiveMix(count: number, difficulty: number): CognitiveLevel[] {
  const extras = COGNITIVE_EXTRAS[difficulty] ?? COGNITIVE_EXTRAS[1]!;
  if (count < 3) return (difficulty === 1 ? ["understand", "apply"] as CognitiveLevel[] : ["apply", "analyze"] as CognitiveLevel[]).slice(0, count);
  const mix: CognitiveLevel[] = ["understand", "apply", "analyze"];
  for (let i = 0; mix.length < count; i++) mix.push(extras[i % extras.length]!);
  return mix;
}

/**
 * The cognitive levels still needed after some questions were accepted: what `target` asks for minus what
 * `accepted` already has, padded from `target` when the model over-supplied a level, so replacements keep the set's mix.
 */
export function missingLevels(target: CognitiveLevel[], accepted: CognitiveLevel[], count: number): CognitiveLevel[] {
  const left = [...target];
  for (const level of accepted) {
    const at = left.indexOf(level);
    if (at >= 0) left.splice(at, 1);
  }
  for (let i = 0; left.length < count; i++) left.push(target[i % target.length]!);
  return left.slice(0, count);
}

export function normalizeQuestion(question: string) {
  return question.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
}

function trigrams(text: string) {
  const chars = [...` ${normalizeQuestion(text)} `];
  const set = new Set<string>();
  for (let i = 0; i + 3 <= chars.length; i++) set.add(chars.slice(i, i + 3).join(""));
  return set;
}

function dice(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared++;
  return (2 * shared) / (a.size + b.size);
}

/** How alike two questions read, from 0 (nothing shared) to 1 (the same text). Works for English and Bengali. */
export function questionSimilarity(a: string, b: string) {
  return dice(trigrams(a), trigrams(b));
}

/** Remembers questions and answers whether a new one repeats any of them. */
export function createRepeatGuard(previous: string[] = [], threshold = TOO_SIMILAR) {
  const known = previous.map(trigrams);
  return {
    repeats(question: string) {
      const grams = trigrams(question);
      return known.some((other) => dice(grams, other) >= threshold);
    },
    add(question: string) { known.push(trigrams(question)); },
  };
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** One batch: for each question, in order, the module it is about and the kind of task it sets. */
export type BatchPlan = { count: number; modules: string[]; angles: string[]; formats: string[] };

/**
 * Splits a set into batches of at most QUESTIONS_PER_BATCH and gives every question its own module and question style.
 * Modules the learner has practised least come first (ties in random order), so repeated sets move through the
 * whole course instead of returning to the same few topics, and a set uses as many different modules as it can.
 */
export function planBatches(
  questionCount: number,
  modules: string[],
  moduleUse: Record<string, number> = {},
  random: () => number = Math.random,
): BatchPlan[] {
  const batchTotal = Math.ceil(questionCount / QUESTIONS_PER_BATCH);
  const counts = Array.from({ length: batchTotal }, (_, i) =>
    Math.floor(questionCount / batchTotal) + Number(i < questionCount % batchTotal));
  const order = shuffle(modules, random).sort((a, b) => (moduleUse[a] ?? 0) - (moduleUse[b] ?? 0));
  const angles = shuffle(QUESTION_ANGLES, random);
  const formats = shuffle(QUESTION_FORMATS, random);
  let next = 0;
  return counts.map((count) => {
    const at = Array.from({ length: count }, () => next++);
    return {
      count,
      modules: at.map((i) => order[i % order.length]!),
      angles: at.map((i) => angles[i % angles.length]!),
      formats: at.map((i) => formats[i % formats.length]!),
    };
  });
}

/**
 * Added to modules used in the learner's two most recent sets, so each set moves to other modules. The most recent
 * set's modules are avoided most strongly; with few modules, the set before that gives way first.
 */
const RECENT_SET_PENALTY = [1000, 100];

/**
 * How strongly to avoid each module, lowest first in planBatches: how often it has been practised, plus a large
 * penalty if one of the two most recent sets (`set` 0 or 1) used it. Questions record their module; an older question that does
 * not is counted against the one module whose title shares the most words with its concept, if any.
 */
export function moduleUsage(modules: string[], history: { module?: string; concept: string; set?: number }[]) {
  const use: Record<string, number> = Object.fromEntries(modules.map((m) => [m, 0]));
  const words = modules.map((m) => new Set(normalizeQuestion(m).split(" ").filter((w) => w.length > 3)));
  for (const item of history) {
    let module = item.module;
    if (module === undefined) {
      const conceptWords = normalizeQuestion(item.concept).split(" ");
      let best = 0;
      modules.forEach((m, i) => {
        const shared = conceptWords.filter((w) => words[i]!.has(w)).length;
        if (shared > best) { best = shared; module = m; }
      });
    }
    if (module === undefined || !(module in use)) continue;
    use[module]! += 1 + (RECENT_SET_PENALTY[item.set ?? -1] ?? 0);
  }
  return use;
}
