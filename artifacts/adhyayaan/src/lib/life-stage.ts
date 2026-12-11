import { Briefcase, Coffee, GraduationCap, Search, type LucideIcon } from 'lucide-react';
import type { LifeStage } from '@workspace/api-client-react';

export type StageForm = { lifeStage: LifeStage | ''; college: string; discipline: string };

type StageGroup = {
  key: string;
  title: string;
  hint: string;
  icon: LucideIcon;
  /** The first option is picked when the card is chosen; a group with one option shows no second choice. */
  options: { stage: LifeStage; label: string }[];
};

/** Four plain answers to "Which sounds like you?". Every API LifeStage appears exactly once. */
export const STAGE_GROUPS: StageGroup[] = [
  {
    key: 'studying', title: 'I’m studying', hint: 'School, college or university', icon: GraduationCap,
    options: [
      { stage: 'undergraduate', label: 'Graduation' },
      { stage: 'postgraduate', label: 'Post-graduation' },
      { stage: 'diploma', label: 'Diploma or ITI' },
      { stage: 'school', label: 'School (Class 11–12)' },
      { stage: 'doctoral', label: 'PhD or research' },
    ],
  },
  {
    key: 'job', title: 'I’m looking for a job', hint: 'Finished studies, or preparing for exams', icon: Search,
    options: [
      { stage: 'job_seeking', label: 'Finished my studies' },
      { stage: 'exam_preparation', label: 'Preparing for exams' },
    ],
  },
  {
    key: 'working', title: 'I’m working', hint: 'Want to grow or switch jobs', icon: Briefcase,
    options: [
      { stage: 'working', label: 'In a job' },
      { stage: 'self_employed', label: 'Self-employed or freelance' },
    ],
  },
  {
    key: 'break', title: 'I’m taking a break', hint: 'Planning to return to study or work', icon: Coffee,
    options: [{ stage: 'career_break', label: 'Taking a break' }],
  },
];

export function groupOf(stage: string): StageGroup | undefined {
  return STAGE_GROUPS.find((g) => g.options.some((o) => o.stage === stage));
}

/** Students name their institution; the server requires it for the same stages. */
export function isStudying(stage: string): boolean {
  return groupOf(stage)?.key === 'studying';
}

/** Examples that fit what the learner is studying. */
export const COURSE_EXAMPLE: Partial<Record<LifeStage, { college: string; course: string }>> = {
  undergraduate: { college: 'Jadavpur University', course: 'B.Tech ECE' },
  postgraduate: { college: 'University of Calcutta', course: 'M.Sc Chemistry' },
  diploma: { college: 'Govt. Polytechnic, Durgapur', course: 'Diploma in Electrical' },
  school: { college: 'Hindu School, Kolkata', course: 'Class 12 Science' },
  doctoral: { college: 'IIT Kharagpur', course: 'PhD, Environmental Science' },
};

/** For the profile page and the AI coach, e.g. "I’m studying · Graduation". */
export function lifeStageLabel(stage: string): string {
  const group = groupOf(stage);
  if (!group) return '';
  return group.options.length > 1 ? `${group.title} · ${group.options.find((o) => o.stage === stage)!.label}` : group.title;
}

/** The message to show, or null when the answers are complete. */
export function stageProblem(f: StageForm): string | null {
  if (!f.lifeStage) return 'Choose the answer that sounds most like you.';
  if (isStudying(f.lifeStage) && f.college.trim().length < 2) return 'Enter the name of your college or school.';
  if (f.discipline.trim().length < 2) return isStudying(f.lifeStage) ? 'Enter your course.' : 'Enter your highest qualification.';
  return null;
}
