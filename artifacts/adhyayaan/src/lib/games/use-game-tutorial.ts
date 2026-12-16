import { useState } from 'react';
import { loadOnboarding, saveOnboarding, type GameId } from './onboarding';

/** Lesson and beginner-tip state for one game: the lesson opens by itself until it has been seen once. */
export function useGameTutorial(game: GameId) {
  const [preferences, setPreferences] = useState(() => loadOnboarding(game));
  const [open, setOpen] = useState(!preferences.seen);
  const update = (next: typeof preferences) => {
    setPreferences(next);
    saveOnboarding(game, next);
  };
  const onOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value && !preferences.seen) update({ ...preferences, seen: true });
  };
  return {
    open,
    onOpenChange,
    onFinish: () => onOpenChange(false),
    bar: { tips: preferences.tips, onTips: (tips: boolean) => update({ ...preferences, tips }), onLearn: () => setOpen(true) },
  };
}
