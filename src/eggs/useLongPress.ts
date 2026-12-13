import { useRef } from 'preact/hooks';

/** Long-press (default 600 ms). Cancels on release, leave, or a drag over 10 px. `fired` is true until the
 *  click that follows the release has been seen, so a long-press never also counts as a tap. */
export function useLongPress(onLong: () => void, ms = 600) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => { clearTimeout(timer.current); origin.current = null; };
  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      if (e.button > 0) return;
      fired.current = false;
      origin.current = { x: e.clientX, y: e.clientY };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { fired.current = true; origin.current = null; try { navigator.vibrate?.(15); } catch { /* ignore */ } onLong(); }, ms);
    },
    onPointerMove: (e: PointerEvent) => {
      const o = origin.current;
      if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: Event) => e.preventDefault(),
  };
  /** Call at the top of an onClick: true when this click is just the tail of a long-press. */
  const consumed = () => { const f = fired.current; fired.current = false; return f; };
  return { handlers, consumed };
}
