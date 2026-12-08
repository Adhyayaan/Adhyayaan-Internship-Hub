/**
 * Suggests internships that fit a student's learning profile. Pure and deterministic: the same profile always gives
 * the same list, and every suggestion carries plain reasons the student can check.
 *
 * Signals, strongest first: the student's subject, the kinds of work they enjoy (RIASEC, from part 2), their goals,
 * and practical fit (weekly hours, device). Before part 2, a few personality scales stand in lightly for interests.
 * These are suggestions to explore, never a judgement of suitability.
 */
import type { InterestType } from "../data/learning-profile-v1";
import { interestTitles } from "../data/learning-profile-v1.ts";
import type { Scales } from "./learning-profile-derive";
import type { InterestResult, ProfileContext } from "./learning-profile-score";

export type MatchCourse = { id: string; title: string; hours: number; disciplines: string[] };
export type CourseMatch = { courseId: string; score: number; fit: "best" | "good"; reasons: string[] };

/** The kinds of work each internship involves most, strongest first. Authored by hand from each course's modules. */
export const COURSE_WORK_TYPES: Record<string, InterestType[]> = {
  "01": ["I", "S", "C"], "02": ["A", "C"], "03": ["C", "A", "I"], "04": ["S", "E", "C"], "05": ["S", "A"],
  "06": ["S", "E"], "07": ["C", "E"], "08": ["C", "S", "I"], "09": ["I", "R", "C"], "10": ["I", "C"],
  "11": ["I", "C"], "12": ["I", "A", "E"], "13": ["A", "C"], "14": ["A", "E", "S"], "15": ["S", "A", "I"],
  "16": ["I", "C"], "17": ["S", "C"], "18": ["C", "I"], "19": ["R", "I"], "20": ["R", "I"],
  "21": ["R", "I", "C"], "22": ["I", "R", "C"], "23": ["S", "I"], "24": ["S", "A"], "25": ["R", "S"],
  "26": ["R", "I"], "27": ["I", "R"], "28": ["R", "I", "C"], "29": ["E", "S", "A"], "30": ["E", "C"],
};

type Goal = ProfileContext["goals"][number];
/** Internships that build experience most useful for each goal. */
const GOAL_COURSES: Record<Exclude<Goal, "unsure">, string[]> = {
  job: ["06", "07", "10", "11", "12", "13", "14", "30"],
  government: ["01", "04", "07", "08", "09", "17"],
  higherStudies: ["01", "10", "15", "16", "22", "27"],
  business: ["07", "08", "14", "29", "30"],
};
const GOAL_NAMES: Record<Exclude<Goal, "unsure">, string> = {
  job: "a private-sector job", government: "a government job", higherStudies: "higher studies", business: "starting a business",
};
/** Hard to do well on a phone alone. */
const NEEDS_COMPUTER = new Set(["09", "10", "11"]);
/** Build speaking and writing, for students who asked for help with that. */
const COMMUNICATION = new Set(["06", "12", "14", "24"]);

const WEIGHTS = [1, 0.6, 0.35];
const norm = (s: string) => s.trim().toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ");

function subjectFit(course: MatchCourse, discipline: string) {
  const d = norm(discipline);
  if (!d) return 0;
  const listed = course.disciplines.map(norm);
  if (listed.includes(d)) return 3;
  if (listed.some((x) => x !== "general" && (x.includes(d) || d.includes(x)))) return 2;
  return listed.includes("general") ? 0.75 : 0;
}

/** Before part 2: soft stand-ins for interests from part 1 scales. */
function proxyInterests(scales: Scales): Partial<Record<InterestType, number>> {
  const band = (id: keyof Scales) => scales[id]?.band;
  const out: Partial<Record<InterestType, number>> = {};
  const add = (t: InterestType, n: number) => { out[t] = (out[t] ?? 0) + n; };
  if (band("extraversion") === "higher") { add("S", 0.5); add("E", 0.5); }
  if (band("extraversion") === "lower") { add("I", 0.4); add("C", 0.3); }
  if (band("openness") === "higher") { add("A", 0.5); add("I", 0.4); }
  if (band("agreeableness") === "higher") add("S", 0.4);
  if (band("conscientiousness") === "higher" || band("planning") === "higher") add("C", 0.4);
  return out;
}

export function matchCourses(input: {
  courses: MatchCourse[];
  exclude?: string[];
  discipline: string;
  context: ProfileContext | null;
  scales: Scales;
  interests: InterestResult | null;
  limit?: number;
}): CourseMatch[] {
  const { context, interests } = input;
  const exclude = new Set(input.exclude ?? []);
  const proxy = interests ? null : proxyInterests(input.scales);
  const top = interests?.differentiated ? interests.top : [];

  const scored = input.courses.filter((c) => !exclude.has(c.id)).map((course) => {
    const reasons: string[] = [];
    let score = 0;

    const subject = subjectFit(course, input.discipline);
    score += subject;
    if (subject >= 2) reasons.push(`Matches your subject, ${input.discipline.trim()}`);

    const types = COURSE_WORK_TYPES[course.id] ?? [];
    if (interests) {
      // Each of the course's work types counts by how much the student enjoys it, the course's main type most.
      score += types.reduce((n, t, i) => n + (interests.scores[t] / 100) * (WEIGHTS[i] ?? 0.3), 0) * 4;
      const shared = types.filter((t) => top.includes(t));
      if (shared.length) reasons.push(`Uses the ${shared.slice(0, 2).map((t) => interestTitles[t].en.toLowerCase()).join(" and ")} work you enjoy`);
    } else if (proxy) {
      score += types.reduce((n, t, i) => n + (proxy[t] ?? 0) * (WEIGHTS[i] ?? 0.3), 0) * 2;
    }

    const goals = (context?.goals ?? []).filter((g): g is Exclude<Goal, "unsure"> => g !== "unsure" && GOAL_COURSES[g as Exclude<Goal, "unsure">]?.includes(course.id));
    score += goals.length * 1.5;
    if (goals.length) reasons.push(`Builds experience for ${goals.map((g) => GOAL_NAMES[g]).join(" and ")}`);

    if (context?.helpWanted.includes("communication") && COMMUNICATION.has(course.id)) {
      score += 0.5;
      reasons.push("Practises the speaking and writing you want help with");
    }

    if (course.hours >= 120) {
      if (context?.weeklyHours === "lt3") score -= 1.5;
      else if (context?.weeklyHours === "3to6") score -= 0.5;
    } else if (context?.weeklyHours === "lt3" || context?.weeklyHours === "3to6") {
      reasons.push(`A ${course.hours}-hour pathway that fits your weekly study time`);
    }
    if (context?.device === "phone" && NEEDS_COMPUTER.has(course.id)) score -= 1;

    return { courseId: course.id, score: Math.round(score * 100) / 100, reasons };
  });

  // Ties keep catalogue order so the list is stable.
  const ranked = scored.sort((a, b) => b.score - a.score).slice(0, input.limit ?? 4);
  const best = ranked[0]?.score ?? 0;
  return ranked.map((m, i) => ({
    ...m,
    fit: i === 0 || m.score >= best - 0.75 ? "best" as const : "good" as const,
    reasons: m.reasons.length ? m.reasons.slice(0, 3) : ["A good general starting point"],
  }));
}
