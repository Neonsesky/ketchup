import { describe, it, expect } from 'vitest';
import { createStore } from 'src/data/store';
import { diffDays } from 'src/core/dates';

let n = 0;
const T = '2026-03-10';
function mkStore(extra: Parameters<typeof createStore>[0] = {}) {
  return createStore({ dbName: `t${++n}-${Math.random()}`, today: () => T, autoSync: false, ...extra });
}

describe('store basics', () => {
  it('starts empty with defaults and no prediction', async () => {
    const s = mkStore();
    await s.init();
    expect(s.periods.value).toEqual([]);
    expect(s.settings.value.typicalCycleLength).toBe(28);
    expect(s.prediction.value.confidence).toBe('none');
    expect(s.syncState.value).toBe('idle');
  });
  it('logStart adds an open period and updates the prediction reactively', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-03-08');
    expect(s.periods.value).toHaveLength(1);
    expect(s.prediction.value.currentPeriod?.start).toBe('2026-03-08');
    expect(s.prediction.value.periodDay).toBe(3);
  });
  it('logStart defaults to today', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart();
    expect(s.periods.value[0].start).toBe(T);
  });
  it('logEnd closes the open period', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-03-08');
    await s.logEnd('2026-03-10');
    expect(s.periods.value[0].end).toBe('2026-03-10');
    expect(s.prediction.value.currentPeriod).toBeNull(); // has an end date, so no longer ongoing
  });
  it('logEnd with nothing open is a no-op', async () => {
    const s = mkStore();
    await s.init();
    await s.logEnd();
    expect(s.periods.value).toEqual([]);
    expect(s.pending.value).toBe(0);
  });
  it('logStart while a period is open closes the earlier one', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-01-01');
    await s.logStart('2026-01-29');
    const ps = s.periods.value;
    expect(ps).toHaveLength(2);
    expect(ps[0].end).toBe('2026-01-05');
  });
  it('addPast, updatePeriod and removePeriod', async () => {
    const s = mkStore();
    await s.init();
    await s.addPast('2026-01-01', '2026-01-05');
    const p = s.periods.value[0];
    expect(p.source).toBe('manual');
    await s.updatePeriod({ ...p, end: '2026-01-06', note: 'long one' });
    expect(s.periods.value[0]).toMatchObject({ end: '2026-01-06', note: 'long one' });
    await s.removePeriod(p.id);
    expect(s.periods.value).toEqual([]);
  });
});

describe('persistence and outbox', () => {
  it('writes to IndexedDB so a new instance on the same DB sees it', async () => {
    const dbName = `persist-${Math.random()}`;
    const a = createStore({ dbName, today: () => T, autoSync: false });
    await a.init();
    await a.logStart('2026-03-08');
    await a.updateSettings({ typicalCycleLength: 30 });
    const b = createStore({ dbName, today: () => T, autoSync: false });
    await b.init();
    expect(b.periods.value).toHaveLength(1);
    expect(b.settings.value.typicalCycleLength).toBe(30);
    expect(b.pending.value).toBeGreaterThan(0);
  });
  it('enqueues one outbox entry per changed row', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-01-01');
    expect(s.pending.value).toBe(1);
    await s.logStart('2026-01-29'); // closes the first, adds the second
    expect(s.pending.value).toBe(2);
  });
  it('only syncs shared settings, never the URL or key', async () => {
    const s = mkStore();
    await s.init();
    await s.updateSettings({ syncUrl: 'http://x', syncKey: 'k' });
    expect(s.pending.value).toBe(0);
    await s.updateSettings({ typicalPeriodLength: 6 });
    expect(s.pending.value).toBe(1);
  });
  it('saveDay upserts and an empty log becomes a deletion', async () => {
    const s = mkStore();
    await s.init();
    const base = { date: '2026-03-09', flow: 'heavy' as const, symptoms: ['cramps' as const], mood: null, note: '', updated_at: '', deleted: false };
    await s.saveDay(base);
    expect(s.days.value).toHaveLength(1);
    await s.saveDay({ ...base, flow: 'light' });
    expect(s.days.value).toHaveLength(1);
    expect(s.days.value[0].flow).toBe('light');
    await s.saveDay({ ...base, flow: null, symptoms: [] });
    expect(s.days.value).toHaveLength(0);
  });
});

describe('undo', () => {
  it('undoes a start', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-03-08');
    expect(s.canUndo.value).toBe(true);
    await s.undo();
    expect(s.periods.value).toEqual([]);
    expect(s.canUndo.value).toBe(false);
  });
  it('undoes a delete and an end', async () => {
    const s = mkStore();
    await s.init();
    await s.addPast('2026-01-01', '2026-01-05');
    const id = s.periods.value[0].id;
    await s.removePeriod(id);
    await s.undo();
    expect(s.periods.value).toHaveLength(1);
    await s.updatePeriod({ ...s.periods.value[0], end: '2026-01-07' });
    await s.undo();
    expect(s.periods.value[0].end).toBe('2026-01-05');
  });
  it('undo of start-while-open restores the earlier period as open', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-01-01');
    await s.logStart('2026-01-29');
    await s.undo();
    expect(s.periods.value).toHaveLength(1);
    expect(s.periods.value[0].end).toBeNull();
  });
  it('undo is queued for sync with a newer updated_at so it wins last-write-wins', async () => {
    let t = 0;
    const s = mkStore({ now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++t)).toISOString() });
    await s.init();
    await s.logStart('2026-03-08');
    const before = s.pending.value;
    await s.undo();
    expect(before).toBe(1);
    expect(s.pending.value).toBe(1); // same row, newer op replaces the old one
    const row = s.outboxEntries()[0].op;
    expect(row.kind === 'period' && row.row.deleted).toBe(true);
    expect(row.kind === 'period' && row.row.updated_at > '2026-01-01T00:00:01.000Z').toBe(true);
  });
  it('undo(token) reverts that action, not the latest one', async () => {
    const s = mkStore();
    await s.init();
    const t1 = await s.addPast('2026-01-01', '2026-01-05');
    const t2 = await s.addPast('2026-02-01', '2026-02-05');
    expect(t1).not.toBeNull();
    expect(t2).not.toBe(t1);
    expect(await s.undo(t1!)).toBe(true);
    expect(s.periods.value.map((p) => p.start)).toEqual(['2026-02-01']);
    expect(await s.undo(t1!)).toBe(false); // already used
    expect(await s.undo()).toBe(true); // latest remaining = t2
    expect(s.periods.value).toEqual([]);
  });
  it('undo(token) does not clobber a later edit to the same row', async () => {
    let t = 0;
    const s = mkStore({ now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++t)).toISOString() });
    await s.init();
    const t1 = await s.addPast('2026-01-01', '2026-01-05');
    await s.updatePeriod({ ...s.periods.value[0], end: '2026-01-07' });
    await s.undo(t1!);
    expect(s.periods.value[0].end).toBe('2026-01-07'); // the later edit is untouched
  });
  it('a no-op action returns a null token', async () => {
    const s = mkStore();
    await s.init();
    await s.logStart('2026-03-08');
    expect(await s.logStart('2026-03-08')).toBeNull();
  });
  it('batch() makes several actions one undo step, removeDay splits in one step', async () => {
    const s = mkStore({ today: () => '2026-03-20' });
    await s.init();
    await s.addPast('2026-03-01', '2026-03-07');
    const t = await s.removeDay('2026-03-04');
    expect(s.periods.value.map((p) => [p.start, p.end])).toEqual([['2026-03-01', '2026-03-03'], ['2026-03-05', '2026-03-07']]);
    await s.undo(t!);
    expect(s.periods.value.map((p) => [p.start, p.end])).toEqual([['2026-03-01', '2026-03-07']]);
    const b = await s.batch(async () => { await s.logStart('2026-03-18'); await s.saveDay({ date: '2026-03-18', flow: 'light', symptoms: [], mood: null, note: '', updated_at: '', deleted: false }); });
    expect(s.periods.value).toHaveLength(2);
    expect(s.days.value).toHaveLength(1);
    await s.undo(b!);
    expect(s.periods.value).toHaveLength(1);
    expect(s.days.value).toHaveLength(0);
  });
  it('undo with nothing to undo resolves false', async () => {
    const s = mkStore();
    await s.init();
    expect(await s.undo()).toBe(false);
  });
});

describe('csv through the store', () => {
  it('exports then imports into a fresh store', async () => {
    const a = mkStore();
    await a.init();
    await a.addPast('2026-01-01', '2026-01-05');
    await a.addPast('2026-01-29', '2026-02-02');
    await a.saveDay({ date: '2026-01-02', flow: 'heavy', symptoms: ['cramps'], mood: 'low', note: 'ugh', updated_at: '', deleted: false });
    const csv = a.exportCSV();
    const b = mkStore();
    await b.init();
    const r = await b.importCSV(csv);
    expect(r).toMatchObject({ periods: 2, days: 1 });
    expect(b.periods.value.map((p) => p.start)).toEqual(['2026-01-01', '2026-01-29']);
    expect(b.periods.value[0].source).toBe('import');
    expect(b.days.value[0].mood).toBe('low');
  });
  it('import merges with existing overlapping periods', async () => {
    const s = mkStore();
    await s.init();
    await s.addPast('2026-01-01', '2026-01-05');
    await s.importCSV('start,end\n2026-01-04,2026-01-08\n');
    expect(s.periods.value).toHaveLength(1);
    expect(s.periods.value[0].end).toBe('2026-01-08');
  });
});

describe('demo mode', () => {
  it('seeds ~4 years of realistic cycles, deterministically', async () => {
    const a = mkStore({ demo: true });
    const b = mkStore({ demo: true });
    await a.init();
    await b.init();
    const ps = a.periods.value;
    expect(ps.length).toBeGreaterThanOrEqual(45);
    expect(JSON.stringify(ps.map((p) => [p.start, p.end]))).toBe(JSON.stringify(b.periods.value.map((p) => [p.start, p.end])));
    const closed = ps.filter((p) => p.end);
    for (const p of closed) {
      const len = diffDays(p.start, p.end!) + 1;
      expect(len).toBeGreaterThanOrEqual(4);
      expect(len).toBeLessThanOrEqual(6);
    }
    const starts = ps.map((p) => p.start);
    for (let i = 1; i < starts.length; i++) {
      const gap = diffDays(starts[i - 1], starts[i]);
      expect(gap).toBeGreaterThanOrEqual(27);
      expect(gap).toBeLessThanOrEqual(31);
    }
    expect(diffDays(starts[0], T)).toBeGreaterThan(365 * 3.8);
    expect(a.days.value.length).toBeGreaterThan(20);
    expect(a.prediction.value.confidence).toBe('ok');
  });
  it('is never persisted or synced', async () => {
    const dbName = `demo-${Math.random()}`;
    const a = createStore({ dbName, today: () => T, autoSync: false, demo: true });
    await a.init();
    expect(a.pending.value).toBe(0);
    await a.logStart('2026-03-09');
    expect(a.pending.value).toBe(0);
    const b = createStore({ dbName, today: () => T, autoSync: false });
    await b.init();
    expect(b.periods.value).toEqual([]);
  });
});
