import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { DEFAULT_SETTINGS, SYNCED_SETTINGS } from 'src/core/defaults';
import { today as localToday } from 'src/core/dates';
import { addPastPeriod, deletePeriod, endPeriod, startPeriod } from 'src/core/merge';
import { predict } from 'src/core/predict';
import type { DayLog, ISODate, Period, Prediction, Settings } from 'src/core/types';
import { parseCSV, toCSV } from './csv';
import { openDB, memoryDB, type DB } from './db';
import { demoData } from './demo';
import { Outbox, type Op, type OutboxEntry } from './outbox';
import { backoffDelay, rpc, runSync, type Conn, type PullData, type SyncState } from './sync';

export type { SyncState };

export interface StoreOptions {
  dbName?: string;
  db?: DB;
  fetch?: typeof fetch;
  now?: () => string;
  today?: () => ISODate;
  debounceMs?: number;
  /** Debounced sync after writes, retry/backoff, online + visibility triggers. Off in unit tests. */
  autoSync?: boolean;
  demo?: boolean;
  syncTimeoutMs?: number;
}

interface Snapshot { periods: Period[]; days: DayLog[] }

const isEmptyDay = (d: DayLog) => d.flow === null && d.symptoms.length === 0 && d.mood === null && d.note.trim() === '';

function parseSetting(key: (typeof SYNCED_SETTINGS)[number], v: string): Partial<Settings> {
  if (key === 'typicalPeriodLength' || key === 'typicalCycleLength') {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? { [key]: Math.round(n) } : {};
  }
  return { [key]: v === 'true' } as Partial<Settings>;
}

export function createStore(opts: StoreOptions = {}) {
  const now = opts.now ?? (() => new Date().toISOString());
  const todayFn = opts.today ?? localToday;
  const demo = !!opts.demo;
  const db: DB = opts.db ?? (demo ? memoryDB() : openDB(opts.dbName ?? 'ketchup'));
  const outbox = new Outbox(db);

  const allPeriods = signal<Period[]>([]);
  const allDays = signal<DayLog[]>([]);
  const settings = signal<Settings>({ ...DEFAULT_SETTINGS });
  const todayISO = signal<ISODate>(todayFn());
  const syncState = signal<SyncState>('idle');
  const pending = signal(0);
  const ready = signal(false);
  const undoDepth = signal(0);

  const periods = computed(() => allPeriods.value.filter((p) => !p.deleted).sort((a, b) => a.start.localeCompare(b.start)));
  const days = computed(() => allDays.value.filter((d) => !d.deleted).sort((a, b) => a.date.localeCompare(b.date)));
  const prediction: ReadonlySignal<Prediction> = computed(() => predict(allPeriods.value, settings.value, todayISO.value));
  const canUndo = computed(() => undoDepth.value > 0);

  const undoStack: Snapshot[] = [];
  let failures = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let inflight: Promise<void> | null = null;

  const syncOn = () => !demo;
  const refreshPending = () => { pending.value = outbox.size; };

  async function persist(): Promise<void> {
    if (demo) return;
    await Promise.all([db.set('periods', allPeriods.value), db.set('days', allDays.value), db.set('settings', settings.value)]);
  }

  async function enqueue(ops: Op[]): Promise<void> {
    if (!syncOn() || ops.length === 0) return;
    await outbox.add(ops);
    refreshPending();
    scheduleSync();
  }

  function scheduleSync() {
    if (!opts.autoSync || !syncOn() || !settings.value.syncUrl) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => void syncNow(), opts.debounceMs ?? 1500);
  }

  // ----- mutations on rows -----
  const changed = <T,>(before: T[], after: T[]): T[] => after.filter((r) => !before.includes(r));

  async function commitPeriods(next: Period[], snapshotBefore = true) {
    const before = allPeriods.value;
    if (next.every((p, i) => p === before[i]) && next.length === before.length) return;
    if (snapshotBefore) pushUndo();
    allPeriods.value = next;
    await persist();
    await enqueue(changed(before, next).map((row) => ({ kind: 'period', row }) as Op));
  }

  function pushUndo() {
    undoStack.push({ periods: allPeriods.value, days: allDays.value });
    if (undoStack.length > 20) undoStack.shift();
    undoDepth.value = undoStack.length;
  }

  const mergeOpts = () => ({ now: now(), avgPeriod: prediction.value.avgPeriod ?? settings.value.typicalPeriodLength });

  // ----- actions -----
  const logStart = (date: ISODate = todayISO.value) => commitPeriods(startPeriod(allPeriods.value, date, 'tap', mergeOpts()));

  async function logEnd(date: ISODate = todayISO.value) {
    const open = [...allPeriods.value].reverse().find((p) => !p.deleted && p.end === null && p.start <= date);
    if (!open) return;
    await commitPeriods(endPeriod(allPeriods.value, open.id, date, now()));
  }

  const addPast = (start: ISODate, end: ISODate) => commitPeriods(addPastPeriod(allPeriods.value, start, end, mergeOpts()));

  const updatePeriod = (p: Period) =>
    commitPeriods(allPeriods.value.map((x) => (x.id === p.id ? { ...x, ...p, updated_at: now() } : x)));

  const removePeriod = (id: string) => commitPeriods(deletePeriod(allPeriods.value, id, now()));

  async function saveDay(d: DayLog) {
    const row: DayLog = { ...d, updated_at: now(), deleted: isEmptyDay(d) };
    const existing = allDays.value.find((x) => x.date === d.date);
    if (!existing && row.deleted) return;
    pushUndo();
    allDays.value = existing ? allDays.value.map((x) => (x.date === d.date ? row : x)) : [...allDays.value, row];
    await persist();
    await enqueue([{ kind: 'day', row }]);
  }

  async function updateSettings(patch: Partial<Settings>) {
    settings.value = { ...settings.value, ...patch };
    await persist();
    const ops: Op[] = SYNCED_SETTINGS.filter((k) => k in patch).map((key) => ({ kind: 'setting', key, value: String(settings.value[key]) }));
    if ('syncUrl' in patch || 'syncKey' in patch) {
      failures = 0;
      if (syncState.value === 'unauthorized' || syncState.value === 'error') syncState.value = 'idle';
    }
    await enqueue(ops);
    if ('syncUrl' in patch || 'syncKey' in patch) scheduleSync();
  }

  async function undo(): Promise<boolean> {
    const snap = undoStack.pop();
    undoDepth.value = undoStack.length;
    if (!snap) return false;
    const t = now();
    // Restore by writing the old rows with a fresh updated_at (so they win last-write-wins on the server);
    // rows that didn't exist back then are soft-deleted.
    const restore = <T extends { deleted: boolean; updated_at: string }>(cur: T[], old: T[], key: (r: T) => string): T[] => {
      const oldMap = new Map(old.map((r) => [key(r), r]));
      const out: T[] = [];
      for (const r of cur) {
        const o = oldMap.get(key(r));
        if (o === r) out.push(r);
        else if (!o) out.push(r.deleted ? r : { ...r, deleted: true, updated_at: t });
        else out.push({ ...o, updated_at: t });
      }
      return out;
    };
    const beforeP = allPeriods.value, beforeD = allDays.value;
    allPeriods.value = restore(beforeP, snap.periods, (p) => p.id);
    allDays.value = restore(beforeD, snap.days, (d) => d.date);
    await persist();
    await enqueue([
      ...changed(beforeP, allPeriods.value).map((row) => ({ kind: 'period', row }) as Op),
      ...changed(beforeD, allDays.value).map((row) => ({ kind: 'day', row }) as Op),
    ]);
    return true;
  }

  const exportCSV = () => toCSV(allPeriods.value, allDays.value);

  async function importCSV(text: string): Promise<{ periods: number; days: number; skipped: number }> {
    const parsed = parseCSV(text);
    pushUndo();
    const beforeP = allPeriods.value, beforeD = allDays.value;
    let ps = beforeP;
    for (const p of parsed.periods) {
      ps = p.end === null
        ? startPeriod(ps, p.start, 'import', { ...mergeOpts() })
        : addPastPeriod(ps, p.start, p.end, { ...mergeOpts(), source: 'import' });
      if (p.note) {
        const hit = ps.find((x) => !x.deleted && x.start <= p.start && (x.end ?? p.start) >= p.start);
        if (hit && !hit.note) ps = ps.map((x) => (x === hit ? { ...x, note: p.note } : x));
      }
    }
    const t = now();
    let ds = beforeD;
    for (const d of parsed.days) {
      const row: DayLog = { ...d, updated_at: t, deleted: false };
      ds = ds.some((x) => x.date === d.date) ? ds.map((x) => (x.date === d.date ? row : x)) : [...ds, row];
    }
    allPeriods.value = ps;
    allDays.value = ds;
    await persist();
    await enqueue([
      ...changed(beforeP, ps).map((row) => ({ kind: 'period', row }) as Op),
      ...changed(beforeD, ds).map((row) => ({ kind: 'day', row }) as Op),
    ]);
    return { periods: parsed.periods.length, days: parsed.days.length, skipped: parsed.skipped };
  }

  // ----- sync -----
  function conn(): Conn | null {
    const { syncUrl, syncKey } = settings.value;
    return syncUrl && syncKey ? { url: syncUrl, key: syncKey, fetch: opts.fetch, timeoutMs: opts.syncTimeoutMs } : null;
  }

  async function applyPull(pull: PullData) {
    const byId = new Map(allPeriods.value.map((p) => [p.id, p]));
    for (const r of pull.periods) {
      const cur = byId.get(r.id);
      if (cur && cur.updated_at > r.updated_at) continue; // local is newer (e.g. unsent edit)
      const { server_updated_at: _s, ...row } = r as Period & { server_updated_at?: string };
      byId.set(r.id, row);
    }
    const byDate = new Map(allDays.value.map((d) => [d.date, d]));
    for (const r of pull.days) {
      const cur = byDate.get(r.date);
      if (cur && cur.updated_at > r.updated_at) continue;
      const { server_updated_at: _s, ...row } = r as DayLog & { server_updated_at?: string };
      byDate.set(r.date, row);
    }
    allPeriods.value = [...byId.values()];
    allDays.value = [...byDate.values()];
    let patch: Partial<Settings> = {};
    for (const key of SYNCED_SETTINGS) {
      if (key in pull.settings && !outbox.has(`s:${key}`)) patch = { ...patch, ...parseSetting(key, String(pull.settings[key])) };
    }
    settings.value = { ...settings.value, ...patch, lastSyncAt: pull.server_time };
    await persist();
  }

  async function calendarSync(c: Conn) {
    const p = prediction.value;
    const payload = { nextStart: p.nextStart, windowStart: p.windowStart, windowEnd: p.windowEnd, lateBy: p.lateBy, remindersOn: settings.value.remindersOn };
    const sig = JSON.stringify(payload);
    const meta = (await db.get('meta')) ?? {};
    if (meta.lastCalendar === sig || (!settings.value.remindersOn && meta.lastCalendar === undefined)) return;
    const r = await rpc(c, 'calendar.sync', payload);
    if (r.ok) await db.set('meta', { ...meta, lastCalendar: sig });
  }

  function syncNow(): Promise<void> {
    if (!syncOn()) return Promise.resolve();
    if (inflight) return inflight;
    const c = conn();
    if (!c) return Promise.resolve();
    clearTimeout(retryTimer);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      syncState.value = 'offline';
      return Promise.resolve();
    }
    syncState.value = 'syncing';
    inflight = (async () => {
      try {
        const out = await runSync(c, outbox, settings.value.lastSyncAt);
        refreshPending();
        if (out.state === 'idle' && out.pulled) {
          await applyPull(out.pulled);
          failures = 0;
          syncState.value = 'idle';
          void calendarSync(c).catch(() => {});
        } else {
          syncState.value = out.state;
          if (out.state !== 'unauthorized' && opts.autoSync) {
            failures++;
            retryTimer = setTimeout(() => void syncNow(), backoffDelay(failures));
          }
        }
      } catch {
        syncState.value = 'error';
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  // ----- lifecycle -----
  let started = false;
  async function init(): Promise<void> {
    if (started) return;
    started = true;
    if (demo) {
      const d = demoData(todayISO.value);
      allPeriods.value = d.periods;
      allDays.value = d.days;
      settings.value = { ...DEFAULT_SETTINGS, onboarded: true, showFertile: true };
      ready.value = true;
      return;
    }
    const [p, d, s] = await Promise.all([db.get('periods'), db.get('days'), db.get('settings')]);
    allPeriods.value = p ?? [];
    allDays.value = d ?? [];
    settings.value = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
    await outbox.load();
    refreshPending();
    ready.value = true;
    if (opts.autoSync) scheduleSync();
  }

  function refreshToday() {
    const t = todayFn();
    if (t !== todayISO.value) todayISO.value = t;
  }

  /** Browser-only wiring: date rollover, online/visibility triggers and the 60 s visible-tab poll. */
  function attachBrowserHooks(): () => void {
    if (typeof window === 'undefined') return () => {};
    const onOnline = () => void syncNow();
    const onVisible = () => {
      if (document.visibilityState === 'visible') { refreshToday(); void syncNow(); }
    };
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') { refreshToday(); if (syncState.value !== 'unauthorized') void syncNow(); }
    }, 60000);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }

  return {
    // state
    periods, days, settings, prediction, syncState, pending, ready, canUndo, todayISO, demo,
    // actions
    init, logStart, logEnd, addPast, updatePeriod, removePeriod, undo, saveDay, updateSettings, syncNow, exportCSV, importCSV,
    refreshToday, attachBrowserHooks,
    /** test/debug: pending outbox entries */
    outboxEntries: (): OutboxEntry[] => outbox.all(),
  };
}

export type Store = ReturnType<typeof createStore>;

// ---------- default app instance ----------
const wantsDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).get('demo') === '1';
export const store: Store = createStore({ demo: wantsDemo, autoSync: true });

export const {
  periods, days, settings, prediction, syncState, pending, ready, canUndo, todayISO,
  logStart, logEnd, addPast, updatePeriod, removePeriod, undo, saveDay, updateSettings, syncNow, exportCSV, importCSV,
} = store;

/** Call once at startup (main.tsx). */
export function initStore(): Promise<void> {
  store.attachBrowserHooks();
  return store.init();
}
