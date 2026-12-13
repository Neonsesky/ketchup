import { signal } from '@preact/signals';

/** The six findable secrets (the day-one line and the 11:11 wish count only once she has seen the wish). */
export const EGG_IDS = ['letter', 'blush', 'together', 'rain', 'wish', 'credits'] as const;
export type EggId = (typeof EGG_IDS)[number];

const KEY = 'ketchup.eggs.found';
const read = (): EggId[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is EggId => (EGG_IDS as readonly string[]).includes(x)) : [];
  } catch { return []; }
};

/** Found eggs live on this device only. */
export const found = signal<EggId[]>(read());

export function markFound(id: EggId) {
  if (found.value.includes(id)) return;
  found.value = [...found.value, id];
  try { localStorage.setItem(KEY, JSON.stringify(found.value)); } catch { /* private mode: fine */ }
}

export type EggSheet = 'letter' | 'together' | 'credits' | null;
export const eggSheet = signal<EggSheet>(null);

export type Fx = { id: number; kind: 'rain' | 'burst' | 'mark'; x?: number; y?: number };
export const fx = signal<Fx | null>(null);
let seq = 0;
let fxTimer: ReturnType<typeof setTimeout> | undefined;

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playFx(kind: Fx['kind'], at?: { x: number; y: number }) {
  const id = ++seq;
  fx.value = { id, kind, ...at };
  clearTimeout(fxTimer);
  fxTimer = setTimeout(() => { if (fx.value?.id === id) fx.value = null; }, reducedMotion() ? 2200 : 5200);
}

/** Once-per-day memory (heart burst on our day). */
export function once(key: string, day: string): boolean {
  try {
    if (localStorage.getItem(key) === day) return false;
    localStorage.setItem(key, day);
  } catch { /* ignore */ }
  return true;
}
