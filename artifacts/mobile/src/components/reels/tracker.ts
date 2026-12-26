import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetReelsLearnedTodayQueryKey, trackReel, type Reel } from '@workspace/api-client-react';
import { newWatchState, watchEnded, watchStep, type ReelEvent } from '../../shared';

// Port of lib/use-reel-tracker.ts: the same watch rules (reel-learning.ts), fed from the native player's time updates.

/** Views and finishes already sent while the app is open, so a looping or revisited reel is not sent again. */
const sent = new Set<string>();

export function useReelTracker(reel: Reel) {
  const queryClient = useQueryClient();
  const [watched, setWatched] = useState(reel.isWatched);
  const state = useRef(newWatchState(reel.isWatched));

  useEffect(() => {
    if (!reel.isWatched) return;
    setWatched(true);
    state.current = { ...state.current, viewed: true, completed: true };
  }, [reel.isWatched]);

  const send = useCallback((event: ReelEvent) => {
    const key = `${reel.id}:${event}`;
    if (sent.has(key)) return;
    sent.add(key);
    trackReel(reel.id, { event, watchDurationSec: Math.round(state.current.played) })
      .then((result) => {
        if (event !== 'complete') return;
        if (result.watched) setWatched(true);
        void queryClient.invalidateQueries({ queryKey: getGetReelsLearnedTodayQueryKey() });
      })
      .catch(() => {
        sent.delete(key);
        state.current = event === 'view' ? { ...state.current, viewed: false } : { ...state.current, completed: false };
      });
  }, [reel.id, queryClient]);

  const onTime = useCallback((currentTime: number, duration: number) => {
    const result = watchStep(state.current, currentTime, duration);
    state.current = result.state;
    result.events.forEach(send);
  }, [send]);
  const onEnded = useCallback(() => {
    const result = watchEnded(state.current);
    state.current = result.state;
    result.events.forEach(send);
  }, [send]);
  const reset = useCallback(() => { state.current = { ...state.current, last: null }; }, []);
  const trackShare = useCallback(() => { trackReel(reel.id, { event: 'share' }).catch(() => {}); }, [reel.id]);
  const trackCta = useCallback(() => { trackReel(reel.id, { event: 'cta' }).catch(() => {}); }, [reel.id]);

  return { watched, onTime, onEnded, reset, trackShare, trackCta };
}
