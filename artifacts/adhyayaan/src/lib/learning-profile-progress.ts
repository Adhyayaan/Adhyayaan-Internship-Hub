import type { LearningProfileState } from '@workspace/api-client-react';

/** Real progress through part 1: the open attempt's saved answers out of the part's questions, as a whole percent. */
export function coreProfilePercent(state: LearningProfileState) {
  const one = state.sittings[0];
  return one?.total ? Math.round((one.answered / one.total) * 100) : 0;
}

/** What the student should do next on the learning profile, or null when it is complete. */
export function profileNextStep(state: LearningProfileState | undefined) {
  if (!state) return null;
  const [one, two] = state.sittings;
  if (!state.coreCompletedAt) return { kind: 'core' as const, href: '/onboarding', inProgress: one?.status === 'inProgress' };
  if (!state.fullCompletedAt && two) return { kind: 'full' as const, href: '/learning-profile/test/2', inProgress: two.status === 'inProgress', dueAt: state.dueAt, minutes: two.minutes };
  return null;
}

/** Share of all learning-profile questions answered across both sittings (100 when complete). */
export function profileOverallPercent(state: LearningProfileState | undefined): number {
  const sittings = state?.sittings ?? [];
  const total = sittings.reduce((n, s) => n + (s.total ?? 0), 0);
  const answered = sittings.reduce((n, s) => n + (s.answered ?? 0), 0);
  return total ? Math.round((answered / total) * 100) : 0;
}
