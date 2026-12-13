import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';
import { createStore } from 'src/data/store';
import { backoffDelay } from 'src/data/sync';

const MOCK = resolve(__dirname, '../../apps-script/mock-server.mjs');
const hasMock = existsSync(MOCK);
if (!hasMock) console.warn(`[sync.test] SKIPPED: ${MOCK} does not exist yet (W1b has not delivered the mock server).`);

const KEY = 'ketchup-test-key-0123456789abcdef';
let server: import('node:http').Server;
let url = '';
let mockState: { periods: Map<string, unknown>; days: Map<string, unknown>; settings: Map<string, unknown> };

let clock = Date.UTC(2026, 2, 1);
const tick = () => new Date((clock += 1000)).toISOString();
let n = 0;

function device(over: Parameters<typeof createStore>[0] = {}) {
  const s = createStore({ dbName: `dev-${++n}-${Math.random()}`, today: () => '2026-03-10', autoSync: false, now: tick, ...over });
  return s;
}
async function connected(over: Parameters<typeof createStore>[0] = {}, key = KEY) {
  const s = device(over);
  await s.init();
  await s.updateSettings({ syncUrl: url, syncKey: key });
  return s;
}

beforeAll(async () => {
  if (!hasMock) return;
  const mod = await import(/* @vite-ignore */ pathToFileURL(MOCK).href);
  const m = mod.createMock({ key: KEY });
  mockState = m.state;
  server = m.server;
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
// Every test starts from an empty Sheet: periods left by one test would otherwise be folded into the next test's data by the dedupe step.
beforeEach(() => { mockState?.periods.clear(); mockState?.days.clear(); mockState?.settings.clear(); });
afterAll(async () => {
  if (server) await new Promise((r) => server.close(r));
});

describe.skipIf(!hasMock)('sync against the mock Apps Script server', () => {
  it('push then pull between two devices (phone + laptop)', async () => {
    const phone = await connected();
    const laptop = await connected();
    await phone.logStart('2026-03-08');
    await phone.updateSettings({ typicalCycleLength: 31 });
    await phone.saveDay({ date: '2026-03-09', flow: 'heavy', symptoms: ['cramps'], mood: 'low', note: 'ugh', updated_at: '', deleted: false });
    await phone.syncNow();
    expect(phone.syncState.value).toBe('idle');
    expect(phone.pending.value).toBe(0);
    expect(phone.settings.value.lastSyncAt).toBeTruthy();

    await laptop.syncNow();
    expect(laptop.syncState.value).toBe('idle');
    expect(laptop.periods.value).toHaveLength(1);
    expect(laptop.periods.value[0]).toMatchObject({ start: '2026-03-08', end: null });
    expect(laptop.settings.value.typicalCycleLength).toBe(31);
    expect(laptop.days.value[0]).toMatchObject({ date: '2026-03-09', flow: 'heavy', mood: 'low', symptoms: ['cramps'] });
    expect(laptop.prediction.value.currentPeriod).not.toBeNull();
    // server rows are not leaked into local state
    expect('server_updated_at' in laptop.periods.value[0]).toBe(false);
  });

  it('syncs in both directions, newest edit wins', async () => {
    const phone = await connected();
    const laptop = await connected();
    await phone.addPast('2026-01-01', '2026-01-05');
    await phone.syncNow();
    await laptop.syncNow();
    const p = laptop.periods.value[0];
    await laptop.updatePeriod({ ...p, end: '2026-01-07' }); // newer
    await laptop.syncNow();
    await phone.syncNow();
    expect(phone.periods.value[0].end).toBe('2026-01-07');
  });

  it('propagates undo (soft delete) to the other device', async () => {
    const phone = await connected();
    const laptop = await connected();
    await phone.addPast('2025-06-01', '2025-06-05');
    await phone.syncNow();
    await laptop.syncNow();
    expect(laptop.periods.value.some((p) => p.start === '2025-06-01')).toBe(true);
    await phone.undo();
    await phone.syncNow();
    await laptop.syncNow();
    expect(laptop.periods.value.some((p) => p.start === '2025-06-01')).toBe(false);
  });

  it('two devices that each start the same period offline end up with ONE period', async () => {
    const phone = await connected();
    const laptop = await connected();
    await phone.logStart('2026-03-10');
    await laptop.logStart('2026-03-11'); // different id, a day later, no sync in between
    await phone.syncNow();
    await laptop.syncNow(); // pulls phone's row -> folds the two
    await phone.syncNow(); // pulls laptop's row, folds it too (same winner on both sides)
    await laptop.syncNow();
    await phone.syncNow(); // flush the fold ops
    await laptop.syncNow();
    for (const d of [phone, laptop]) {
      expect(d.periods.value).toHaveLength(1);
      expect(d.periods.value[0]).toMatchObject({ start: '2026-03-10', end: null });
    }
    expect(phone.periods.value[0].id).toBe(laptop.periods.value[0].id);
    expect(phone.pending.value).toBe(0);
    expect(laptop.pending.value).toBe(0);
  });

  it('dedupe also merges overlapping closed periods created on two devices', async () => {
    const phone = await connected();
    const laptop = await connected();
    await phone.addPast('2025-11-02', '2025-11-06');
    await laptop.addPast('2025-11-03', '2025-11-08');
    await phone.syncNow();
    await laptop.syncNow();
    await phone.syncNow();
    for (const d of [phone, laptop]) {
      expect(d.periods.value.filter((p) => p.start.startsWith('2025-11'))).toHaveLength(1);
      expect(d.periods.value.find((p) => p.start.startsWith('2025-11'))).toMatchObject({ start: '2025-11-02', end: '2025-11-08' });
    }
  });

  it('queues while offline (fetch rejects) and flushes when back', async () => {
    let down = true;
    const calls: string[] = [];
    const flaky: typeof fetch = (input, init) => {
      calls.push(String(input));
      if (down) return Promise.reject(new TypeError('Failed to fetch'));
      return fetch(input, init);
    };
    const phone = await connected({ fetch: flaky });
    const laptop = await connected();
    await phone.addPast('2024-05-01', '2024-05-05');
    await phone.logStart('2026-03-09');
    await phone.syncNow();
    expect(phone.syncState.value).toBe('offline');
    expect(phone.pending.value).toBe(2);
    expect(phone.periods.value).toHaveLength(2); // still usable offline

    down = false;
    await phone.syncNow();
    expect(phone.syncState.value).toBe('idle');
    expect(phone.pending.value).toBe(0);
    await laptop.syncNow();
    expect(laptop.periods.value.map((p) => p.start)).toEqual(['2024-05-01', '2026-03-09']);
  });

  it('keeps the outbox across a restart (same DB, new instance)', async () => {
    const dbName = `restart-${Math.random()}`;
    const a = createStore({ dbName, today: () => '2026-03-10', autoSync: false, now: tick });
    await a.init();
    await a.updateSettings({ syncUrl: url, syncKey: 'wrong-key' });
    await a.addPast('2023-02-01', '2023-02-05');
    await a.syncNow();
    expect(a.syncState.value).toBe('unauthorized');
    const b = createStore({ dbName, today: () => '2026-03-10', autoSync: false, now: tick });
    await b.init();
    expect(b.pending.value).toBe(1);
    await b.updateSettings({ syncKey: KEY });
    await b.syncNow();
    expect(b.pending.value).toBe(0);
    expect(b.syncState.value).toBe('idle');
  });

  it('reports unauthorized for a wrong key and keeps the data', async () => {
    const s = await connected({}, 'nope');
    await s.logStart('2026-03-09');
    await s.syncNow();
    expect(s.syncState.value).toBe('unauthorized');
    expect(s.pending.value).toBe(1);
    expect(s.periods.value).toHaveLength(1);
  });

  it('sends text/plain POSTs and batches pushes in groups of 100', async () => {
    const seen: { type: string | null; action: string; ops?: number }[] = [];
    const spy: typeof fetch = (input, init) => {
      const body = JSON.parse(String(init!.body));
      seen.push({ type: new Headers(init!.headers).get('content-type'), action: body.action, ops: body.ops?.length });
      return fetch(input, init);
    };
    const s = await connected({ fetch: spy });
    const csv = 'start,end\n' + Array.from({ length: 230 }, (_, i) => {
      const d = new Date(Date.UTC(1990, 0, 1 + i * 30));
      const e = new Date(d.getTime() + 3 * 86400000);
      return `${d.toISOString().slice(0, 10)},${e.toISOString().slice(0, 10)}`;
    }).join('\n');
    await s.importCSV(csv);
    expect(s.pending.value).toBe(230);
    await s.syncNow();
    const pushes = seen.filter((x) => x.action === 'push');
    expect(pushes.map((p) => p.ops)).toEqual([100, 100, 30]);
    expect(seen.every((x) => x.type === 'text/plain;charset=utf-8')).toBe(true);
    expect(seen[seen.length - 1].action).toBe('pull');
    expect(s.pending.value).toBe(0);
  });

  it('times out a hanging server and goes offline', async () => {
    const hang: typeof fetch = (_i, init) =>
      new Promise((_res, rej) => init!.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
    const s = await connected({ fetch: hang, syncTimeoutMs: 40 });
    await s.logStart('2026-03-09');
    await s.syncNow();
    expect(s.syncState.value).toBe('offline');
    expect(s.pending.value).toBe(1);
  });

  it('maps HTTP 500 and garbage bodies to the error state', async () => {
    const bad: typeof fetch = async () => new Response('<html>oops</html>', { status: 200 });
    const s = await connected({ fetch: bad });
    await s.syncNow();
    expect(s.syncState.value).toBe('error');
    const five: typeof fetch = async () => new Response('x', { status: 500 });
    const t = await connected({ fetch: five });
    await t.syncNow();
    expect(t.syncState.value).toBe('error');
  });

  it('does nothing without a sync URL and key', async () => {
    const s = device();
    await s.init();
    await s.logStart('2026-03-09');
    await s.syncNow();
    expect(s.syncState.value).toBe('idle');
    expect(s.pending.value).toBe(1);
  });

  it('sends calendar.sync after a successful sync when reminders are on', async () => {
    const s = await connected();
    await s.addPast('2026-01-01', '2026-01-05');
    await s.updateSettings({ remindersOn: true });
    await s.syncNow();
    await new Promise((r) => setTimeout(r, 100));
    const cal = (mockState as unknown as { calendar?: unknown }).calendar as { calls: unknown[] } | undefined;
    expect(cal?.calls.length ?? 0).toBeGreaterThan(0);
  });

  it('calendar.sync carries the reminder state, and the test button reaches the script', async () => {
    const s = await connected();
    await s.addPast('2026-01-01', '2026-01-05');
    await s.updateSettings({ remindersOn: true, reminderHour: 18, reminderKinds: { due: true, late: false, checkin: true, end: true, lowrisk: true, comfort: true } });
    await s.syncNow();
    await new Promise((r) => setTimeout(r, 100));
    const cal = (mockState as unknown as { calendar: { calls: Record<string, unknown>[]; test: { title: string } | null } }).calendar;
    const last = cal.calls[cal.calls.length - 1];
    expect(last).toMatchObject({ periodOngoing: false, openPeriodStart: null, reminderHour: 18, remindersOn: true });
    expect(last.reminderKinds).toEqual({ due: true, late: false, checkin: true, end: true, lowrisk: true, comfort: true });
    expect(last).toHaveProperty('lastLogDate', '2026-01-05');
    expect(last).toHaveProperty('lowRiskStart');
    const r = await s.sendTestReminder();
    expect(r).toEqual({ ok: true, message: '' });
    expect(cal.test?.title).toBeTruthy();
  });
});

describe('backoff', () => {
  it('doubles from 2s up to a 60s cap', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(backoffDelay)).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000]);
  });
});
