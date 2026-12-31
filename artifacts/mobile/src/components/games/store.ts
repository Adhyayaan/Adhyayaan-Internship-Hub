import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { getGetGameProgressQueryKey, useSaveGameResult } from '@workspace/api-client-react';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from '../../lib/auth';
import { errMsg } from '../../shared';
import { loadOnboarding, saveOnboarding, type GameId, type results } from './engines';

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

/** The web's useSaveResult: saves a finished game to the student's progress. Retries reuse the id, so a result is stored once. */
export function useSaveResult() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canSave = !!user && !user.isGuide && !user.isAdmin;
  const { mutate } = useSaveGameResult({
    mutation: {
      retry: 3,
      onSuccess: () => qc.invalidateQueries({ queryKey: getGetGameProgressQueryKey() }),
      onError: (error) => { Alert.alert('Your result was not saved', errMsg(error)); },
    },
  });
  return useCallback((result: results.NewResult) => {
    if (canSave) mutate({ data: { id: globalThis.crypto.randomUUID(), ...result } });
  }, [canSave, mutate]);
}
