import type { Action } from './env/GridEnv';

const KEYS: Record<string, Action> = {
  ArrowUp: 0,
  KeyW: 0,
  ArrowRight: 1,
  KeyD: 1,
  ArrowDown: 2,
  KeyS: 2,
  ArrowLeft: 3,
  KeyA: 3,
};

export const SWIPE_THRESHOLD = 30;

/** Map a swipe vector to an action, or null if it is shorter than the threshold. */
export function swipeAction(dx: number, dy: number, threshold = SWIPE_THRESHOLD): Action | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

/**
 * Arrow keys / WASD anywhere on the page, plus swipes (touchstart → touchend) on `surface`.
 * Returns a function that removes the listeners.
 */
export function bindInput(surface: HTMLElement, onAction: (a: Action) => void): () => void {
  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const a = KEYS[e.code];
    if (a === undefined) return;
    e.preventDefault();
    onAction(a);
  };

  let sx = 0;
  let sy = 0;
  let tracking = false;
  const onStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    tracking = true;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  };
  const onEnd = (e: TouchEvent) => {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches[0];
    const a = swipeAction(t.clientX - sx, t.clientY - sy);
    if (a !== null) {
      e.preventDefault();
      onAction(a);
    }
  };
  const onMove = (e: TouchEvent) => {
    if (tracking) e.preventDefault(); // keep the page from scrolling while swiping on the grid
  };

  window.addEventListener('keydown', onKey);
  surface.addEventListener('touchstart', onStart, { passive: true });
  surface.addEventListener('touchmove', onMove, { passive: false });
  surface.addEventListener('touchend', onEnd, { passive: false });
  return () => {
    window.removeEventListener('keydown', onKey);
    surface.removeEventListener('touchstart', onStart);
    surface.removeEventListener('touchmove', onMove);
    surface.removeEventListener('touchend', onEnd);
  };
}
