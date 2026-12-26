import type { CareerJob } from '@workspace/api-client-react';

// JobHunt labels and dates. Pure, so the mobile app shares them.

export const labelFor = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const dateFor = (date?: string | null) => date ? new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not stated';
export const shortDate = (date: string) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const textOr = (value?: string | null) => value || 'Not stated';

export const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export function daysUntil(date: string, today = todayInIndia()) {
  return Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export const lifecycleLabel = (value: CareerJob['lifecycle']) => ({
  upcoming: 'Opening soon', open: 'Applications open', closed: 'Applications closed', exam_announced: 'Exam or selection update',
  completed: 'Result or process completed', cancelled: 'Cancelled', archived: 'Archived', unknown: 'Dates not confirmed',
}[value] ?? 'Dates not confirmed');

export const eligibilityLabel = (status: CareerJob['eligibility']['status']) => ({
  eligible: 'You can apply', potentially_eligible: 'Likely eligible', additional_information_required: 'Add details to confirm',
  manual_verification_required: 'Check the notice', future_eligibility: 'After your course', not_eligible: 'Not eligible',
}[status] ?? labelFor(status));

export const STATUS_LABELS: Record<string, string> = {
  interested: 'Interested', planning: 'Planning', started: 'Started form', applied: 'Applied', admit_card_available: 'Admit card available',
  exam_completed: 'Exam completed', result_awaited: 'Result awaited', shortlisted: 'Shortlisted', selected: 'Selected',
  not_selected: 'Not selected', withdrawn: 'Withdrawn',
};

/** Tracker stages grouped into the four phases of an application. */
export const PHASES = [
  { id: 'considering', label: 'Considering', statuses: ['interested', 'planning'] },
  { id: 'applying', label: 'Applying', statuses: ['started', 'applied'] },
  { id: 'exam', label: 'Exam', statuses: ['admit_card_available', 'exam_completed', 'result_awaited'] },
  { id: 'outcome', label: 'Outcome', statuses: ['shortlisted', 'selected', 'not_selected', 'withdrawn'] },
] as const;

/** Up to two letters standing for the recruiting authority, taken from its own name. */
export function authorityInitials(authority: string) {
  const words = authority.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]{2,}$/.test(w));
  const skip = new Set(['and', 'the', 'for', 'of']);
  const letters = words.filter((w) => !skip.has(w.toLowerCase())).map((w) => w[0]!.toUpperCase());
  return (letters.slice(0, 2).join('') || authority.slice(0, 2)).toUpperCase();
}
