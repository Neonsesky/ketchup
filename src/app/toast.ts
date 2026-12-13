import { signal } from '@preact/signals';
import { undo } from 'src/data/store';
import { COPY } from 'src/brand';

export interface ToastItem { id: number; message: string; undoable: boolean; onUndo?: () => void | Promise<void>; duration: number }

export const toastItem = signal<ToastItem | null>(null);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Show a toast. `undo: true` wires the store's undo(); pass a function for custom undo. Auto-hides after 6 s. */
export function showToast(message: string, opts: { undo?: boolean | (() => void | Promise<void>); duration?: number } = {}) {
  const duration = opts.duration ?? (opts.undo ? 6000 : 3200);
  const id = ++seq;
  const onUndo = typeof opts.undo === 'function' ? opts.undo : opts.undo ? () => void undo() : undefined;
  toastItem.value = { id, message, undoable: !!opts.undo, onUndo, duration };
  clearTimeout(timer);
  timer = setTimeout(() => dismissToast(id), duration);
}

export function dismissToast(id?: number) {
  if (id !== undefined && toastItem.value?.id !== id) return;
  clearTimeout(timer);
  toastItem.value = null;
}

export async function runToastUndo() {
  const t = toastItem.value;
  if (!t?.onUndo) return;
  dismissToast();
  await t.onUndo();
  showToast(COPY.toast.undone);
}

/** Light haptic tap on primary actions (no-op where unsupported). */
export function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch { /* ignore */ }
}
