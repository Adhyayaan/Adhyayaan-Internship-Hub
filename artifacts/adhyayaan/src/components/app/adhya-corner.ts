import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

/** Which screen corner Adhya sits in: top/bottom then left/right. */
export type Corner = 'tl' | 'tr' | 'bl' | 'br';
const KEY = 'adhyayaan:adhya-corner';
const CORNERS: Corner[] = ['tl', 'tr', 'bl', 'br'];
/** Movement under this many pixels is a tap, not a drag. */
const DRAG_THRESHOLD = 6;

const saved = (): Corner => {
  try {
    const v = window.localStorage.getItem(KEY);
    return CORNERS.includes(v as Corner) ? (v as Corner) : 'br';
  } catch { return 'br'; }
};

/** The corner nearest to a point on screen. */
export const nearestCorner = (x: number, y: number, w: number, h: number): Corner =>
  `${y < h / 2 ? 't' : 'b'}${x < w / 2 ? 'l' : 'r'}` as Corner;

/** Arrow keys move Adhya to the corner in that direction. */
export function cornerForKey(corner: Corner, key: string): Corner | null {
  const v = corner[0]!, h = corner[1]!;
  if (key === 'ArrowUp') return `t${h}` as Corner;
  if (key === 'ArrowDown') return `b${h}` as Corner;
  if (key === 'ArrowLeft') return `${v}l` as Corner;
  if (key === 'ArrowRight') return `${v}r` as Corner;
  return null;
}

/**
 * Lets the student drag Adhya's button to any of the four corners, so it never covers what they are reading.
 * While dragging, the element follows the pointer; on release it snaps to the nearest corner, which is remembered
 * on this device. A tap still opens Adhya, and arrow keys move it for keyboard users.
 * `moving` returns the element that should follow the pointer (the whole dock, or the minimized launcher).
 */
export function useAdhyaCorner(moving: () => HTMLElement | null) {
  const [corner, setCornerState] = useState<Corner>(saved);
  const [dragging, setDragging] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const moved = useRef(false);

  const setCorner = useCallback((next: Corner) => {
    setCornerState(next);
    try { window.localStorage.setItem(KEY, next); } catch { /* private mode: remember for this visit only */ }
  }, []);

  // Another tab moved Adhya: follow it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setCornerState(saved()); };
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('storage', onStorage); stop.current?.(); };
  }, []);

  const clearInline = () => {
    const el = moving();
    if (!el) return;
    for (const p of ['left', 'top', 'right', 'bottom', 'transition']) el.style.removeProperty(p);
  };

  // Once pressed, follow the pointer on the whole window: a quick flick leaves the button before the drag starts.
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = moving();
    const rect = el?.getBoundingClientRect();
    if (!el || !rect) return;
    const s = { x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, id: e.pointerId };
    moved.current = false;

    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== s.id) return;
      const target = moving();
      if (!target) return;
      if (!moved.current) {
        if (Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < DRAG_THRESHOLD) return;
        moved.current = true;
        setDragging(true);
      }
      ev.preventDefault();
      const { width, height } = target.getBoundingClientRect();
      const left = Math.min(Math.max(ev.clientX - s.dx, 4), window.innerWidth - width - 4);
      const top = Math.min(Math.max(ev.clientY - s.dy, 4), window.innerHeight - height - 4);
      Object.assign(target.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto', transition: 'none' });
    };
    const end = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== s.id) return;
      stop.current?.();
      if (!moved.current) return;
      clearInline();
      setDragging(false);
      if (ev.type === 'pointerup') setCorner(nearestCorner(ev.clientX, ev.clientY, window.innerWidth, window.innerHeight));
      // A drag that ends off the button fires no click there, so nothing is left to swallow.
      window.setTimeout(() => { moved.current = false; }, 0);
    };
    stop.current?.();
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stop.current = null;
    };
  };

  /** Swallow the click that ends a drag, so dropping Adhya does not also open it. */
  const onClickCapture = (e: MouseEvent<HTMLElement>) => {
    if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const next = cornerForKey(corner, e.key);
    if (!next) return;
    e.preventDefault();
    if (next !== corner) setCorner(next);
  };

  return {
    corner,
    dragging,
    handlers: { onPointerDown, onClickCapture, onKeyDown },
  };
}
