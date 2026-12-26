import { useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { loadOnboarding, saveOnboarding, type GameId } from './engines';

/** localStorage stand-in for the shared engines' load/save helpers (prefs, onboarding, a saved Sudoku). */
export const gameStore = {
  getItem: (key: string) => SecureStore.getItem(key),
  setItem: (key: string, value: string) => SecureStore.setItem(key, value),
  removeItem: (key: string) => { void SecureStore.deleteItemAsync(key); },
};

/** The web's useGameTutorial: the lesson opens by itself until it has been seen once. */
export function useGameTutorial(game: GameId) {
  const [prefs, setPrefs] = useState(() => loadOnboarding(game, gameStore));
  const [open, setOpen] = useState(!prefs.seen);
  const update = (next: typeof prefs) => { setPrefs(next); saveOnboarding(game, next, gameStore); };
  const onOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value && !prefs.seen) update({ ...prefs, seen: true });
  };
  return {
    open, onOpenChange, onFinish: () => onOpenChange(false),
    bar: { tips: prefs.tips, onTips: (tips: boolean) => update({ ...prefs, tips }), onLearn: () => setOpen(true) },
  };
}
