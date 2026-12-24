import type { LearningProfileState } from '@workspace/api-client-react';

/** Real progress through part 1: the open attempt's saved answers out of the part's questions, as a whole percent. */
export function coreProfilePercent(state: LearningProfileState) {
  const one = state.sittings[0];
  return one?.total ? Math.round((one.answered / one.total) * 100) : 0;
}
