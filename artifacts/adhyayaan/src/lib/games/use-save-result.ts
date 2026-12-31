import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetGameProgressQueryKey, useSaveGameResult } from '@workspace/api-client-react';
import { toast } from '@/hooks/use-toast';
import { errMsg, useAuth } from '@/lib/app';
import type { NewResult } from './results';

/** Saves a finished game to the student's progress. Retries reuse the id, so a result is stored once. */
export function useSaveResult() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canSave = !!user && !user.isGuide && !user.isAdmin;
  const { mutate } = useSaveGameResult({
    mutation: {
      retry: 3,
      onSuccess: () => qc.invalidateQueries({ queryKey: getGetGameProgressQueryKey() }),
      onError: (error) => { toast({ title: 'Your result was not saved', description: errMsg(error), variant: 'destructive' }); },
    },
  });
  return useCallback((result: NewResult) => {
    if (canSave) mutate({ data: { id: crypto.randomUUID(), ...result } });
  }, [canSave, mutate]);
}
