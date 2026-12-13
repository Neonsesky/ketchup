import { describe, expect, it } from 'vitest';
import { createStore } from 'src/data/store';
import { memoryDB } from 'src/data/db';
import { connectCheck, restoreFromSheet } from 'src/data/connect';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { beforeAll } from 'vitest';

type Mock = { state: { periods: Map<string, unknown> }; handleRaw: (t: string) => unknown };
let createMock: (o?: { key?: string; clock?: () => number }) => Mock;
beforeAll(async () => {
  const mod = await import(/* @vite-ignore */ pathToFileURL(resolve('apps-script/mock-server.mjs')).href);
  createMock = mod.createMock;
});

const KEY = 'ketchup-test-key-0123456789abcdef';
const URL_ = 'https://script.google.com/macros/s/X/exec';
let T = Date.UTC(2026, 11, 13);

function fetchTo(mock: Mock): typeof fetch {
  return (async (_u: unknown, init: RequestInit) => {
    const reply = mock.handleRaw(String(init.body));
    return new Response(JSON.stringify(reply), { status: 200 });
  }) as typeof fetch;
}
const cfg = (mock: Mock, key = KEY) => ({ url: URL_, key, fetch: fetchTo(mock) });

describe('connectCheck: precise result', () => {
  it('connected / mismatch / locked / needs setup / unreachable', async () => {
    expect((await connectCheck(cfg(createMock({ key: KEY })))).code).toBe('connected');
    expect((await connectCheck(cfg(createMock({ key: KEY }), 'wrong-wrong-wrong'))).code).toBe('mismatch');
    const locked = createMock({ key: KEY, clock: () => T });
    for (let i = 0; i < 10; i++) await connectCheck(cfg(locked, 'wrong-wrong-wrong'));
    expect((await connectCheck(cfg(locked))).code).toBe('locked');
    expect((await connectCheck(cfg(createMock({ key: 'short' }), 'short'))).code).toBe('needsSetup');
    const down = { url: URL_, key: KEY, fetch: (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch };
    expect((await connectCheck(down)).code).toBe('unreachable');
  });
  it('messages say the right thing', async () => {
    expect((await connectCheck(cfg(createMock({ key: KEY }), 'nope-nope-nope'))).message).toBe("Passphrase doesn't match");
  });
});

describe('restore from the Sheet on a blank device', () => {
  it('pulls every period, day and setting back', async () => {
    const mock = createMock({ key: KEY });
    const phone = createStore({ db: memoryDB(), fetch: fetchTo(mock), today: () => '2026-12-13', now: () => '2026-12-13T08:00:00.000Z' });
    await phone.init();
    await phone.updateSettings({ onboarded: true, syncUrl: URL_, syncKey: KEY, typicalCycleLength: 31 });
    await phone.addPast('2026-10-01', '2026-10-05');
    await phone.addPast('2026-11-01', '2026-11-05');
    await phone.saveDay({ date: '2026-11-02', flow: 'heavy', symptoms: ['cramps'], mood: null, note: 'ouch', updated_at: '', deleted: false });
    await phone.syncNow();
    expect(mock.state.periods.size).toBe(2);

    // lost phone / forgot PIN: brand-new empty device
    const fresh = createStore({ db: memoryDB(), fetch: fetchTo(mock), today: () => '2026-12-13' });
    await fresh.init();
    expect(fresh.periods.value.length).toBe(0);
    const r = await restoreFromSheet(fresh, cfg(mock));
    expect(r.code).toBe('connected');
    expect(fresh.periods.value.map((p) => p.start)).toEqual(['2026-10-01', '2026-11-01']);
    expect(fresh.days.value.map((d) => d.note)).toEqual(['ouch']);
    expect(fresh.settings.value.typicalCycleLength).toBe(31);
    expect(fresh.settings.value.onboarded).toBe(true);
    expect(fresh.settings.value.syncUrl).toBe(URL_);
  });

  it('does not save the connection when the passphrase is wrong', async () => {
    const mock = createMock({ key: KEY });
    const fresh = createStore({ db: memoryDB(), fetch: fetchTo(mock) });
    await fresh.init();
    const r = await restoreFromSheet(fresh, cfg(mock, 'wrong-wrong-wrong'));
    expect(r.code).toBe('mismatch');
    expect(fresh.settings.value.syncKey).toBe('');
    expect(fresh.settings.value.onboarded).toBe(false);
  });
});

describe('sync status carries the real reason', () => {
  it('server message surfaces next to the friendly line; locked is its own state', async () => {
    const mock = createMock({ key: 'short' });
    const s = createStore({ db: memoryDB(), fetch: fetchTo(mock) });
    await s.init();
    await s.updateSettings({ syncUrl: URL_, syncKey: 'short' });
    await s.syncNow();
    expect(s.syncState.value).toBe('error');
    expect(s.syncMessage.value).toMatch(/Run setup\(\)/);

    const m2 = createMock({ key: KEY, clock: () => T });
    for (let i = 0; i < 10; i++) m2.handleRaw(JSON.stringify({ key: 'x'.repeat(30), action: 'ping' }));
    const s2 = createStore({ db: memoryDB(), fetch: fetchTo(m2) });
    await s2.init();
    await s2.updateSettings({ syncUrl: URL_, syncKey: KEY });
    await s2.syncNow();
    expect(s2.syncState.value).toBe('locked');
  });
});

describe('demo mode never touches real data', () => {
  it('opens no IndexedDB and writes nothing', async () => {
    const before = (await indexedDB.databases()).map((d) => d.name);
    const demo = createStore({ demo: true, dbName: 'must-not-be-opened' });
    await demo.init();
    await demo.updateSettings({ syncKey: 'abc' });
    await demo.logStart('2026-12-01');
    const after = (await indexedDB.databases()).map((d) => d.name);
    expect(after).toEqual(before);
    expect(after).not.toContain('must-not-be-opened');
  });
});
