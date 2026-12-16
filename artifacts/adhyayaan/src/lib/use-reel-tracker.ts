import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetReelsLearnedTodayQueryKey, trackReel, type Reel } from '@workspace/api-client-react';
import { newWatchState, watchEnded, watchStep, type ReelEvent } from './reel-learning';

/** Views and finishes already sent while this page is open, so a reel that loops or is scrolled back to is not sent again. */
const sent = new Set<string>();

/**
 * Tells the server when a student watched a reel (2 seconds of play) and finished it (90%, or the end), once each,
 * and records shares and taps on the next-step link. `watched` turns true as soon as the server has the finish.
 */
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
        // Let the next timeupdate try again.
        sent.delete(key);
        state.current = event === 'view' ? { ...state.current, viewed: false } : { ...state.current, completed: false };
      });
  }, [reel.id, queryClient]);

  const onTimeUpdate = useCallback((video: HTMLVideoElement) => {
    const result = watchStep(state.current, video.currentTime, video.duration);
    state.current = result.state;
    result.events.forEach(send);
  }, [send]);

  const onEnded = useCallback(() => {
    const result = watchEnded(state.current);
    state.current = result.state;
    result.events.forEach(send);
  }, [send]);

  /** Forget the playhead when the reel leaves view, so coming back does not count as a jump. */
  const reset = useCallback(() => { state.current = { ...state.current, last: null }; }, []);

  const trackShare = useCallback(() => { trackReel(reel.id, { event: 'share' }).catch(() => {}); }, [reel.id]);
  const trackCta = useCallback(() => { trackReel(reel.id, { event: 'cta' }).catch(() => {}); }, [reel.id]);

  return { watched, onTimeUpdate, onEnded, reset, trackShare, trackCta };
}
