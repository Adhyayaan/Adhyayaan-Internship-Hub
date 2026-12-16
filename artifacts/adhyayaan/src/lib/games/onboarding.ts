/** Remembers, per game, whether the player has seen the lesson and whether beginner tips are on. */
export type GameId = 'chess' | 'sudoku' | 'nback' | 'stroop' | 'memory-matrix' | 'math-sprint';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const key = (game: GameId) => `adhyayaan.games.${game}.onboarding`;
export type Onboarding = { seen: boolean; tips: boolean };

/** New players start with tips on; the lesson opens by itself until it has been seen once. */
export function loadOnboarding(game: GameId, storage: Store | undefined = globalThis.localStorage): Onboarding {
  try {
    const raw = JSON.parse(storage?.getItem(key(game)) ?? 'null') as Partial<Onboarding> | null;
    if (!raw) return { seen: false, tips: true };
    return { seen: raw.seen === true, tips: raw.tips !== false };
  } catch { return { seen: false, tips: true }; }
}
export function saveOnboarding(game: GameId, value: Onboarding, storage: Store | undefined = globalThis.localStorage) {
  try { storage?.setItem(key(game), JSON.stringify(value)); } catch { /* optional */ }
}
