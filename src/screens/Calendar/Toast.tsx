import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { COPY } from 'src/brand';
import { undo } from 'src/data/store';

interface T { id: number; message: string; steps: number }
const current = signal<T | null>(null);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Local Calendar toast with Undo (6 s). TODO(W3a): swap for the app-level toast when it exists. */
export function showToast(message: string, steps = 0) {
  clearTimeout(timer);
  current.value = { id: ++seq, message, steps };
  timer = setTimeout(() => (current.value = null), 6000);
}

export function hideToast() {
  clearTimeout(timer);
  current.value = null;
}

export function Toasts() {
  useEffect(() => () => clearTimeout(timer), []);
  const t = current.value;
  return (
    <div class="cal-toast-wrap" role="status" aria-live="polite">
      {t && (
        <div class="cal-toast" key={t.id}>
          <span class="cal-toast__msg">{t.message}</span>
          {t.steps > 0 && (
            <button
              type="button"
              class="cal-toast__undo"
              onClick={async () => {
                clearTimeout(timer);
                for (let i = 0; i < t.steps; i++) await undo();
                navigator.vibrate?.(10);
                showToast(COPY.toast.undone);
              }}
            >
              {COPY.common.undo}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
