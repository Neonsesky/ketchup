import { createStore, get, set, del, type UseStore } from 'idb-keyval';
import type { DayLog, Period, Settings } from 'src/core/types';
import type { OutboxEntry } from './outbox';

/** Tiny typed wrapper over IndexedDB (via idb-keyval). One database per name so tests can simulate two devices. */
export interface KV {
  periods: Period[];
  days: DayLog[];
  settings: Partial<Settings>;
  outbox: OutboxEntry[];
  meta: { seq?: number; lastCalendar?: string };
}

export interface DB {
  get<K extends keyof KV>(key: K): Promise<KV[K] | undefined>;
  set<K extends keyof KV>(key: K, value: KV[K]): Promise<void>;
  clear(): Promise<void>;
}

export function openDB(name = 'ketchup'): DB {
  const store: UseStore = createStore(name, 'kv');
  return {
    get: (k) => get(k, store),
    set: (k, v) => set(k, v, store),
    async clear() {
      for (const k of ['periods', 'days', 'settings', 'outbox', 'meta']) await del(k, store);
    },
  };
}

/** In-memory stand-in used for demo mode: nothing touches disk. */
export function memoryDB(): DB {
  const m = new Map<string, unknown>();
  return {
    async get(k) { return m.get(k) as never; },
    async set(k, v) { m.set(k, v); },
    async clear() { m.clear(); },
  };
}
