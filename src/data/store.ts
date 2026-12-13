import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { DEFAULT_SETTINGS, SYNCED_SETTINGS } from 'src/core/defaults';
import { today as localToday } from 'src/core/dates';
import { addPastPeriod, dedupePeriods, deletePeriod, endPeriod, removePeriodDay, startPeriod } from 'src/core/merge';
import { predict } from 'src/core/predict';
import { lowRisk } from 'src/core/lowrisk';
import { buildReminderPayload } from './reminders';
import type { DayLog, ISODate, Period, Prediction, Settings } from 'src/core/types';
import { parseCSV, toCSV } from './csv';
import { openDB, memoryDB, type DB } from './db';
import { demoData } from './demo';
import { Outbox, type Op, type OutboxEntry } from './outbox';
import { vault } from 'src/security/instance';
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

/** What one user action changed: per row, the row before (undefined = it did not exist) and the row after. */
interface UndoEntry {
  token: number;
  periods: Map<string, { before: Period | undefined; after: Period }>;
  days: Map<string, { before: DayLog | undefined; after: DayLog }>;
}
/** Id of an undoable action; a toast keeps it so Undo reverts that action and nothing else. null = nothing changed. */
export type UndoToken = number | null;

const isEmptyDay = (d: DayLog) => d.flow === null && d.symptoms.length === 0 && d.mood === null && d.note.trim() === '';

function parseSetting(key: (typeof SYNCED_SETTINGS)[number], v: string): Partial<Settings> {
  if (key === 'typicalPeriodLength' || key === 'typicalCycleLength') {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? { [key]: Math.round(n) } : {};
  }
  if (key === 'partnerPhone') return { partnerPhone: v };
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
  /** The server's own words for why the last sync failed (shown under the friendly line). */
  const syncMessage = signal('');
  const pending = signal(0);
  const ready = signal(false);
  const undoDepth = signal(0);

  const periods = computed(() => allPeriods.value.filter((p) => !p.deleted).sort((a, b) => a.start.localeCompare(b.start)));
  const days = computed(() => allDays.value.filter((d) => !d.deleted).sort((a, b) => a.date.localeCompare(b.date)));
  const prediction: ReadonlySignal<Prediction> = computed(() => predict(allPeriods.value, settings.value, todayISO.value));
  const canUndo = computed(() => undoDepth.value > 0);

  const undoStack: UndoEntry[] = [];
  let tokenSeq = 0;
  let group: UndoEntry | null = null;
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

  async function commitPeriods(next: Period[]): Promise<UndoToken> {
    const before = allPeriods.value;
    if (next.every((p, i) => p === before[i]) && next.length === before.length) return null;
    allPeriods.value = next;
    const token = record(before, next, allDays.value, allDays.value);
    await persist();
    await enqueue(changed(before, next).map((row) => ({ kind: 'period', row }) as Op));
    return token;
  }

  /** Log what changed into the undo stack (merged into the open group, if any). */
  function record(beforeP: Period[], afterP: Period[], beforeD: DayLog[], afterD: DayLog[]): UndoToken {
    const e: UndoEntry = group ?? { token: ++tokenSeq, periods: new Map(), days: new Map() };
    const bp = new Map(beforeP.map((p) => [p.id, p]));
    const bd = new Map(beforeD.map((d) => [d.date, d]));
    let any = false;
    for (const row of afterP) {
      const b = bp.get(row.id);
      if (b === row) continue;
      any = true;
      e.periods.set(row.id, { before: e.periods.has(row.id) ? e.periods.get(row.id)!.before : b, after: row });
    }
    for (const row of afterD) {
      const b = bd.get(row.date);
      if (b === row) continue;
      any = true;
      e.days.set(row.date, { before: e.days.has(row.date) ? e.days.get(row.date)!.before : b, after: row });
    }
    if (!any) return null;
    if (!undoStack.includes(e)) {
      undoStack.push(e);
      if (undoStack.length > 20) undoStack.shift();
    }
    undoDepth.value = undoStack.length;
    return e.token;
  }

  /** Run several store actions as ONE undoable step (one token, one toast). */
  async function batch(fn: () => Promise<unknown>): Promise<UndoToken> {
    const g: UndoEntry = { token: ++tokenSeq, periods: new Map(), days: new Map() };
    group = g;
    try { await fn(); } finally { group = null; }
    return g.periods.size || g.days.size ? g.token : null;
  }

  const mergeOpts = () => ({ now: now(), avgPeriod: prediction.value.avgPeriod ?? settings.value.typicalPeriodLength });

  // ----- actions -----
  const logStart = (date: ISODate = todayISO.value): Promise<UndoToken> => commitPeriods(startPeriod(allPeriods.value, date, 'tap', mergeOpts()));

  async function logEnd(date: ISODate = todayISO.value): Promise<UndoToken> {
    const open = [...allPeriods.value].reverse().find((p) => !p.deleted && p.end === null && p.start <= date);
    if (!open) return null;
    return commitPeriods(endPeriod(allPeriods.value, open.id, date, now()));
  }

  const addPast = (start: ISODate, end: ISODate): Promise<UndoToken> => commitPeriods(addPastPeriod(allPeriods.value, start, end, mergeOpts()));

  const updatePeriod = (p: Period): Promise<UndoToken> =>
    commitPeriods(allPeriods.value.map((x) => (x.id === p.id ? { ...x, ...p, updated_at: now() } : x)));

  const removePeriod = (id: string): Promise<UndoToken> => commitPeriods(deletePeriod(allPeriods.value, id, now()));

  /** "Not a period day": trims, shortens or splits the period holding `date` as one undoable action. */
  const removeDay = (date: ISODate): Promise<UndoToken> => commitPeriods(removePeriodDay(allPeriods.value, date, todayISO.value, mergeOpts()));

  async function saveDay(d: DayLog): Promise<UndoToken> {
    const row: DayLog = { ...d, updated_at: now(), deleted: isEmptyDay(d) };
    const existing = allDays.value.find((x) => x.date === d.date);
    if (!existing && row.deleted) return null;
    const before = allDays.value;
    allDays.value = existing ? before.map((x) => (x.date === d.date ? row : x)) : [...before, row];
    const token = record(allPeriods.value, allPeriods.value, before, allDays.value);
    await persist();
    await enqueue([{ kind: 'day', row }]);
    return token;
  }

  async function updateSettings(patch: Partial<Settings>) {
    settings.value = { ...settings.value, ...patch };
    await persist();
    const ops: Op[] = SYNCED_SETTINGS.filter((k) => k in patch).map((key) => ({ kind: 'setting', key, value: String(settings.value[key]) }));
    if ('syncUrl' in patch || 'syncKey' in patch) {
      failures = 0;
      if (['unauthorized', 'error', 'locked'].includes(syncState.value)) syncState.value = 'idle';
    }
    await enqueue(ops);
    if ('syncUrl' in patch || 'syncKey' in patch || 'reminderHour' in patch || 'reminderKinds' in patch || 'partnerPhone' in patch) scheduleSync();
  }

  /** Revert one action: by token (the one a toast was shown for) or, with no argument, the latest. Only rows the action
   *  left untouched are rolled back, so a later edit to the same row is never clobbered. Restored rows get a fresh
   *  updated_at (they win last-write-wins on the server); rows the action created are soft-deleted. */
  async function undo(token?: number): Promise<boolean> {
    const idx = token === undefined ? undoStack.length - 1 : undoStack.findIndex((e) => e.token === token);
    if (idx < 0) return false;
    const [entry] = undoStack.splice(idx, 1);
    undoDepth.value = undoStack.length;
    const t = now();
    const revert = <T extends { deleted: boolean; updated_at: string }>(cur: T[], map: Map<string, { before: T | undefined; after: T }>, key: (r: T) => string): T[] =>
      cur.map((r) => {
        const h = map.get(key(r));
        if (!h || !(r === h.after || r.updated_at === h.after.updated_at)) return r;
        return h.before ? { ...h.before, updated_at: t } : r.deleted ? r : { ...r, deleted: true, updated_at: t };
      });
    const beforeP = allPeriods.value, beforeD = allDays.value;
    allPeriods.value = revert(beforeP, entry.periods, (p) => p.id);
    allDays.value = revert(beforeD, entry.days, (d) => d.date);
    await persist();
    await enqueue([
      ...changed(beforeP, allPeriods.value).map((row) => ({ kind: 'period', row }) as Op),
      ...changed(beforeD, allDays.value).map((row) => ({ kind: 'day', row }) as Op),
    ]);
    return true;
  }

  const exportCSV = () => toCSV(allPeriods.value, allDays.value);

  async function importCSV(text: string): Promise<{ periods: number; days: number; skipped: number; token: UndoToken }> {
    const parsed = parseCSV(text);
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
    const token = record(beforeP, ps, beforeD, ds);
    await persist();
    await enqueue([
      ...changed(beforeP, ps).map((row) => ({ kind: 'period', row }) as Op),
      ...changed(beforeD, ds).map((row) => ({ kind: 'day', row }) as Op),
    ]);
    return { periods: parsed.periods.length, days: parsed.days.length, skipped: parsed.skipped, token };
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
    const merged = [...byId.values()];
    // Two devices that started the same period offline end up with two rows: fold them into one and propagate that.
    const deduped = dedupePeriods(merged, now());
    allPeriods.value = deduped;
    allDays.value = [...byDate.values()];
    const folded = changed(merged, deduped);
    let patch: Partial<Settings> = {};
    for (const key of SYNCED_SETTINGS) {
      if (key in pull.settings && !outbox.has(`s:${key}`)) patch = { ...patch, ...parseSetting(key, String(pull.settings[key])) };
    }
    settings.value = { ...settings.value, ...patch, lastSyncAt: pull.server_time };
    await persist();
    if (folded.length) await enqueue(folded.map((row) => ({ kind: 'period', row }) as Op));
  }

  async function calendarSync(c: Conn) {
    const p = prediction.value;
    const payload = buildReminderPayload({
      periods: allPeriods.value, days: allDays.value, settings: settings.value, prediction: p,
      lowRisk: lowRisk(allPeriods.value, settings.value, p, todayISO.value), today: todayISO.value,
    });
    const sig = JSON.stringify(payload);
    const meta = (await db.get('meta')) ?? {};
    if (meta.lastCalendar === sig || (!settings.value.remindersOn && meta.lastCalendar === undefined)) return;
    const r = await rpc(c, 'calendar.sync', payload);
    if (r.ok) await db.set('meta', { ...meta, lastCalendar: sig });
  }

  /** Settings → Reminders → "Send me a test reminder": the script drops a calendar event two minutes from now. */
  async function sendTestReminder(kind: string = 'textme'): Promise<{ ok: boolean; message: string }> {
    const c = conn();
    if (!c) return { ok: false, message: 'Set up sync first.' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, message: 'You are offline.' };
    const r = await rpc(c, 'reminder.test', { kind });
    return r.ok ? { ok: true, message: '' } : { ok: false, message: r.kind === 'error' && /Unknown action/i.test(r.message) ? 'Update the script (see SETUP.md) to use test reminders.' : r.message };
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
          syncMessage.value = '';
          void calendarSync(c).catch(() => {});
        } else {
          syncState.value = out.state;
          syncMessage.value = out.message ?? '';
          if (out.state !== 'unauthorized' && out.state !== 'locked' && opts.autoSync) {
            failures++;
            retryTimer = setTimeout(() => void syncNow(), backoffDelay(failures));
          }
        }
      } catch (e) {
        syncState.value = 'error';
        syncMessage.value = e instanceof Error && e.message === 'locked' ? 'This phone is locked' : 'Unexpected error while syncing';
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
      settings.value = { ...DEFAULT_SETTINGS, onboarded: true, showFertile: true }; // demo only: shows every feature; real default is off
      ready.value = true;
      return;
    }
    const [p, d, s] = await Promise.all([db.get('periods'), db.get('days'), db.get('settings')]);
    allPeriods.value = p ?? [];
    allDays.value = d ?? [];
    settings.value = { ...DEFAULT_SETTINGS, ...(s ?? {}), reminderKinds: { ...DEFAULT_SETTINGS.reminderKinds, ...(s?.reminderKinds ?? {}) } };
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
      if (document.visibilityState === 'visible') { refreshToday(); if (syncState.value !== 'unauthorized' && syncState.value !== 'locked') void syncNow(); }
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
    periods, days, settings, prediction, syncState, syncMessage, pending, ready, canUndo, todayISO, demo,
    // actions
    init, logStart, logEnd, addPast, updatePeriod, removePeriod, removeDay, batch, undo, saveDay, updateSettings, sendTestReminder, syncNow, exportCSV, importCSV,
    refreshToday, attachBrowserHooks,
    /** test/debug: pending outbox entries */
    outboxEntries: (): OutboxEntry[] => outbox.all(),
  };
}

export type Store = ReturnType<typeof createStore>;

// ---------- default app instance ----------
// Demo mode is off whenever a PIN is set, so ?demo=1 can never be used to walk around the lock.
const wantsDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).get('demo') === '1' && !vault.configured();
export const store: Store = createStore({ demo: wantsDemo, autoSync: true, ...(wantsDemo ? {} : { db: vault.db }) });

export const {
  periods, days, settings, prediction, syncState, syncMessage, pending, ready, canUndo, todayISO,
  logStart, logEnd, addPast, updatePeriod, removePeriod, removeDay, batch, undo, saveDay, updateSettings, sendTestReminder, syncNow, exportCSV, importCSV,
} = store;

/** Call once at startup (main.tsx). */
export function initStore(): Promise<void> {
  store.attachBrowserHooks();
  if (store.demo || !vault.locked.value) return store.init();
  // PIN set: the data is ciphertext until the lock screen has the key. Load the moment it opens.
  return new Promise((resolve) => {
    const stop = vault.locked.subscribe((l) => { if (!l) { queueMicrotask(() => stop()); void store.init().then(resolve); } });
  });
}
