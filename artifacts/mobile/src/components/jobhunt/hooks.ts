import { useCallback, useState, useSyncExternalStore } from 'react';
import { Alert, Linking } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetJobhuntInsightsQueryKey, getGetJobhuntJobQueryKey, getGetJobhuntJobSyllabusQueryKey, getGetJobhuntSavedSyllabusQueryKey,
  getListJobhuntJobsQueryKey, getListJobhuntSavedJobsQueryKey, useRemoveJobhuntSavedJob, useSaveJobhuntJob, type CareerJob,
} from '@workspace/api-client-react';
import { topicKey } from '../../../../adhyayaan/src/lib/jobhunt-study';
import { errMsg } from '../../shared';

export const openUrl = (url: string) => { void Linking.openURL(url).catch(() => Alert.alert('Could not open the link', url)); };

/** Saving and unsaving a notice, keeping every JobHunt view that shows it in step (the web's useToggleSave). */
export function useToggleSave() {
  const save = useSaveJobhuntJob();
  const remove = useRemoveJobhuntSavedJob();
  const client = useQueryClient();
  const [pending, setPending] = useState<string | null>(null);
  const toggle = async (job: Pick<CareerJob, 'id' | 'saved'>) => {
    setPending(job.id);
    try {
      if (job.saved) await remove.mutateAsync({ jobId: job.id }); else await save.mutateAsync({ jobId: job.id });
      await Promise.all([
        getListJobhuntSavedJobsQueryKey(), [getListJobhuntJobsQueryKey()[0]], getGetJobhuntJobQueryKey(job.id), getGetJobhuntJobSyllabusQueryKey(job.id),
        getGetJobhuntSavedSyllabusQueryKey(), getGetJobhuntInsightsQueryKey(),
      ].map((queryKey) => client.invalidateQueries({ queryKey })));
    } catch (e) {
      Alert.alert('Could not update saved notices', errMsg(e));
    } finally { setPending(null); }
  };
  return { toggle, pending };
}

// shortcut: ticked topics last until the app closes (the web keeps them in localStorage; SecureStore is
// too small for a long list); keep them in AsyncStorage if students ask for them to persist.
const studied = new Map<string, Set<string>>();
const listeners = new Set<() => void>();
let version = 0;
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Topics marked as studied, per account; a topic ticked in one notice counts in every notice that has it. */
export function useStudiedTopics(userId?: string) {
  useSyncExternalStore(subscribe, () => version);
  const set = userId ? studied.get(userId) ?? new Set<string>() : new Set<string>();
  const toggle = useCallback((topic: string) => {
    if (!userId) return;
    const next = new Set(studied.get(userId) ?? []);
    const key = topicKey(topic);
    if (next.has(key)) next.delete(key); else next.add(key);
    studied.set(userId, next);
    version++;
    listeners.forEach((fn) => fn());
  }, [userId]);
  const isStudied = (topic: string) => set.has(topicKey(topic));
  return { isStudied, toggle };
}
