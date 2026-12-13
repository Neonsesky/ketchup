import { useEffect, useState } from 'preact/hooks';
import { toastItem, runToastUndo, dismissToast, type ToastItem } from './toast';
import { COPY } from 'src/brand';
import './toast.css';

/** Renders the current toast. Keeps the last one mounted for the exit transition. */
export function ToastHost() {
  const cur = toastItem.value;
  const [shown, setShown] = useState<ToastItem | null>(null);
  const [vis, setVis] = useState(false);

  useEffect(() => {
    if (cur) {
      setShown(cur);
      const r = requestAnimationFrame(() => setVis(true));
      return () => cancelAnimationFrame(r);
    }
    setVis(false);
    const t = setTimeout(() => setShown(null), 260);
    return () => clearTimeout(t);
  }, [cur]);

  return (
    <div class="toast-host" role="status" aria-live="polite">
      {shown && (
        <div class={`toast${vis ? ' toast--in' : ''}`} key={shown.id}>
          <span class="toast__msg">{shown.message}</span>
          {shown.action && (
            <button class="toast__undo" onClick={() => shown.action!.run()}>{shown.action.label}</button>
          )}
          {shown.undoable && (
            <button class="toast__undo" onClick={() => void runToastUndo()}>
              {COPY.common.undo}
            </button>
          )}
          <button class="toast__x" aria-label={COPY.common.close} onClick={() => dismissToast()}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}
