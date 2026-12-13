import { signal } from '@preact/signals';
import { undo, type UndoToken } from 'src/data/store';
import { COPY } from 'src/brand';

export interface ToastItem { id: number; message: string; undoable: boolean; onUndo?: () => void | Promise<void>; duration: number; action?: { label: string; run: () => void } }

export const toastItem = signal<ToastItem | null>(null);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Show a toast. Pass the UndoToken the store action returned and Undo reverts exactly that action (a null token = nothing
 *  changed, so no Undo button). A function gives a custom undo. Auto-hides after 6 s. */
export function showToast(message: string, opts: { undo?: UndoToken | (() => void | Promise<void>); duration?: number; action?: { label: string; run: () => void } } = {}) {
  const hasUndo = typeof opts.undo === 'function' || typeof opts.undo === 'number';
  const duration = opts.duration ?? (hasUndo ? 6000 : 3200);
  const id = ++seq;
  const tok = opts.undo;
  const onUndo = typeof tok === 'function' ? tok : typeof tok === 'number' ? () => void undo(tok) : undefined;
  toastItem.value = { id, message, undoable: hasUndo, onUndo, duration, action: opts.action };
  clearTimeout(timer);
  if (Number.isFinite(duration)) timer = setTimeout(() => dismissToast(id), duration);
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
