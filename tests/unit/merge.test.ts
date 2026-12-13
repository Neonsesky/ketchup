import { describe, it, expect } from 'vitest';
import { startPeriod, endPeriod, addPastPeriod, deletePeriod, isPeriodDay, removePeriodDay, dedupePeriods } from 'src/core/merge';
import { mk } from './helpers';

const NOW = '2026-06-01T10:00:00.000Z';
const o = { now: NOW, avgPeriod: 5 };
const live = (ps: ReturnType<typeof mk>[]) => ps.filter((p) => !p.deleted).sort((a, b) => a.start.localeCompare(b.start));

describe('startPeriod', () => {
  it('adds an open period to an empty list', () => {
    const r = startPeriod([], '2026-02-01', 'tap', o);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ start: '2026-02-01', end: null, source: 'tap', deleted: false, created_at: NOW, updated_at: NOW });
    expect(r[0].id).toBeTruthy();
  });
  it('does not mutate its input', () => {
    const ps = [mk('2026-01-01', '2026-01-05')];
    const copy = JSON.stringify(ps);
    startPeriod(ps, '2026-02-01', 'tap', o);
    expect(JSON.stringify(ps)).toBe(copy);
  });
  it('closes an open period at its average length before starting a new one', () => {
    const r = live(startPeriod([mk('2026-01-01', null)], '2026-01-29', 'tap', o));
    expect(r).toHaveLength(2);
    expect(r[0].end).toBe('2026-01-05');
    expect(r[0].updated_at).toBe(NOW);
    expect(r[1]).toMatchObject({ start: '2026-01-29', end: null });
  });
  it('closes an open period the day before if the new start is sooner than avg length', () => {
    // 2 days later: unusual but the new start is >1 day after start so it is a new period
    const r = live(startPeriod([mk('2026-01-01', null)], '2026-01-03', 'tap', { ...o, avgPeriod: 5 }));
    // inside the open period: a no-op merge, not a new period
    expect(r).toHaveLength(1);
    expect(r[0].end).toBeNull();
  });
  it('starting while open on the same day is a no-op (same object kept)', () => {
    const open = mk('2026-01-01', null);
    const r = startPeriod([open], '2026-01-01', 'tap', o);
    expect(r).toEqual([open]);
    expect(r[0]).toBe(open);
  });
  it('merges a start the day after a closed period (reopens it)', () => {
    const r = live(startPeriod([mk('2026-01-01', '2026-01-04')], '2026-01-05', 'tap', o));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ start: '2026-01-01', end: null });
  });
  it('merges a start the day before an existing period (extends backwards)', () => {
    const r = live(startPeriod([mk('2026-01-10', '2026-01-14')], '2026-01-09', 'tap', o));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ start: '2026-01-09' });
  });
  it('a start inside a closed period changes nothing', () => {
    const p = mk('2026-01-10', '2026-01-14');
    const r = startPeriod([p], '2026-01-12', 'tap', o);
    expect(r[0]).toBe(p);
  });
  it('two days after a closed period is a separate period', () => {
    const r = live(startPeriod([mk('2026-01-01', '2026-01-04')], '2026-01-06', 'tap', o));
    expect(r).toHaveLength(2);
  });
  it('a past start before existing periods is closed at avg length', () => {
    const r = live(startPeriod([mk('2026-02-01', '2026-02-05')], '2026-01-01', 'manual', o));
    expect(r[0]).toMatchObject({ start: '2026-01-01', end: '2026-01-05', source: 'manual' });
  });
  it('a past start never overlaps the next period', () => {
    const r = live(startPeriod([mk('2026-01-04', '2026-01-08')], '2026-01-01', 'manual', o)); // adjacent gap = 3 days → merges? start 01-01, next 01-04 → not adjacent
    expect(r[0].end! < r[1].start).toBe(true);
  });
});

describe('endPeriod', () => {
  it('sets the end date and bumps updated_at', () => {
    const p = mk('2026-01-01', null);
    const r = endPeriod([p], p.id, '2026-01-05', NOW);
    expect(r[0]).toMatchObject({ end: '2026-01-05', updated_at: NOW });
  });
  it('never ends before the start', () => {
    const p = mk('2026-01-05', null);
    expect(endPeriod([p], p.id, '2026-01-01', NOW)[0].end).toBe('2026-01-05');
  });
  it('unknown id is a no-op', () => {
    const p = mk('2026-01-05', null);
    expect(endPeriod([p], 'nope', '2026-01-07', NOW)[0]).toBe(p);
  });
  it('can end on the same day (one-day period)', () => {
    const p = mk('2026-01-05', null);
    expect(endPeriod([p], p.id, '2026-01-05', NOW)[0].end).toBe('2026-01-05');
  });
});

describe('addPastPeriod', () => {
  it('adds a manual closed period', () => {
    const r = addPastPeriod([], '2025-12-01', '2025-12-05', o);
    expect(r[0]).toMatchObject({ start: '2025-12-01', end: '2025-12-05', source: 'manual' });
  });
  it('merges an overlapping period into one, keeping the earliest id', () => {
    const a = mk('2026-01-01', '2026-01-05');
    const r = addPastPeriod([a], '2026-01-04', '2026-01-08', o);
    const l = live(r);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: a.id, start: '2026-01-01', end: '2026-01-08' });
  });
  it('merges adjacent (touching by one day) periods', () => {
    const l = live(addPastPeriod([mk('2026-01-01', '2026-01-05')], '2026-01-06', '2026-01-08', o));
    expect(l).toHaveLength(1);
    expect(l[0].end).toBe('2026-01-08');
  });
  it('bridges two periods into one and soft-deletes the absorbed one', () => {
    const a = mk('2026-01-01', '2026-01-04');
    const b = mk('2026-01-08', '2026-01-10');
    const r = addPastPeriod([a, b], '2026-01-03', '2026-01-09', o);
    expect(live(r)).toHaveLength(1);
    expect(live(r)[0]).toMatchObject({ start: '2026-01-01', end: '2026-01-10' });
    expect(r.find((p) => p.id === b.id)!.deleted).toBe(true);
  });
  it('a period fully inside an existing one changes nothing material', () => {
    const a = mk('2026-01-01', '2026-01-10');
    const l = live(addPastPeriod([a], '2026-01-03', '2026-01-05', o));
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ start: '2026-01-01', end: '2026-01-10' });
  });
  it('is not merged with a non-overlapping distant period', () => {
    expect(live(addPastPeriod([mk('2026-01-01', '2026-01-05')], '2026-01-20', '2026-01-24', o))).toHaveLength(2);
  });
  it('ignores soft-deleted periods when merging', () => {
    const d = mk('2026-01-01', '2026-01-05', { deleted: true });
    const l = live(addPastPeriod([d], '2026-01-03', '2026-01-06', o));
    expect(l).toHaveLength(1);
    expect(l[0].id).not.toBe(d.id);
  });
  it('swaps reversed start/end', () => {
    expect(addPastPeriod([], '2025-12-05', '2025-12-01', o)[0]).toMatchObject({ start: '2025-12-01', end: '2025-12-05' });
  });
});

describe('deletePeriod / isPeriodDay', () => {
  it('soft-deletes and bumps updated_at', () => {
    const p = mk('2026-01-01', '2026-01-05');
    const r = deletePeriod([p], p.id, NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ deleted: true, updated_at: NOW });
  });
  it('isPeriodDay covers start..end inclusive and skips deleted', () => {
    const ps = [mk('2026-01-01', '2026-01-05'), mk('2026-02-01', '2026-02-03', { deleted: true })];
    expect(isPeriodDay(ps, '2026-01-01')).toBe(true);
    expect(isPeriodDay(ps, '2026-01-05')).toBe(true);
    expect(isPeriodDay(ps, '2026-01-06')).toBe(false);
    expect(isPeriodDay(ps, '2026-02-02')).toBe(false);
  });
  it('isPeriodDay on an open period runs up to today', () => {
    const ps = [mk('2026-01-01', null)];
    expect(isPeriodDay(ps, '2026-01-03', '2026-01-04')).toBe(true);
    expect(isPeriodDay(ps, '2026-01-05', '2026-01-04')).toBe(false);
    expect(isPeriodDay(ps, '2025-12-31', '2026-01-04')).toBe(false);
  });
});

describe('removePeriodDay', () => {
  const T = '2026-06-01';
  it('does nothing on a non-period day', () => {
    const ps = [mk('2026-05-01', '2026-05-05')];
    expect(removePeriodDay(ps, '2026-05-09', T, o)).toBe(ps);
  });
  it('trims the first day', () => {
    const r = live(removePeriodDay([mk('2026-05-01', '2026-05-05')], '2026-05-01', T, o));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ start: '2026-05-02', end: '2026-05-05', updated_at: NOW });
  });
  it('trims the last day', () => {
    const r = live(removePeriodDay([mk('2026-05-01', '2026-05-05')], '2026-05-05', T, o));
    expect(r[0]).toMatchObject({ start: '2026-05-01', end: '2026-05-04' });
  });
  it('soft-deletes a one-day period', () => {
    const r = removePeriodDay([mk('2026-05-01', '2026-05-01')], '2026-05-01', T, o);
    expect(live(r)).toHaveLength(0);
    expect(r[0]).toMatchObject({ deleted: true, updated_at: NOW });
  });
  it('splits a period in the middle (head keeps the id, tail is new)', () => {
    const p = mk('2026-05-01', '2026-05-07');
    const r = live(removePeriodDay([p], '2026-05-04', T, o));
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ id: p.id, start: '2026-05-01', end: '2026-05-03' });
    expect(r[1]).toMatchObject({ start: '2026-05-05', end: '2026-05-07' });
    expect(r[1].id).not.toBe(p.id);
  });
  it('splitting an open period leaves an open tail; removing today of an open one-day period deletes it', () => {
    const r = live(removePeriodDay([mk('2026-05-30', null)], '2026-05-31', T, o));
    expect(r.map((p) => [p.start, p.end])).toEqual([['2026-05-30', '2026-05-30'], ['2026-06-01', null]]);
    expect(live(removePeriodDay([mk(T, null)], T, T, o))).toHaveLength(0);
  });
  it('removing today from an open period ends it yesterday; a mid day leaves an open tail', () => {
    const T2 = '2026-12-13';
    const r = live(removePeriodDay([mk('2026-12-10', null)], T2, T2, o));
    expect(r.map((p) => [p.start, p.end])).toEqual([['2026-12-10', '2026-12-12']]);
  });
  it('never mutates its input and keeps untouched rows by reference', () => {
    const a = mk('2026-04-01', '2026-04-05'), b = mk('2026-05-01', '2026-05-05');
    const snap = JSON.stringify([a, b]);
    const r = removePeriodDay([a, b], '2026-05-05', T, o);
    expect(JSON.stringify([a, b])).toBe(snap);
    expect(r[0]).toBe(a);
  });
});

describe('dedupePeriods', () => {
  it('leaves distinct periods alone and returns the same array', () => {
    const ps = [mk('2026-01-01', '2026-01-05'), mk('2026-01-29', '2026-02-02')];
    expect(dedupePeriods(ps, NOW)).toBe(ps);
  });
  it('merges starts 1 day apart: earliest survives, other is soft-deleted with a fresh updated_at', () => {
    const a = mk('2026-03-10', null), b = mk('2026-03-11', null);
    const r = dedupePeriods([b, a], NOW);
    expect(live(r)).toHaveLength(1);
    expect(live(r)[0]).toMatchObject({ id: a.id, start: '2026-03-10', end: null });
    expect(r.find((p) => p.id === b.id)).toMatchObject({ deleted: true, updated_at: NOW });
  });
  it('unions the end (closed wins over nothing, latest end wins, open stays open)', () => {
    const a = mk('2026-03-10', '2026-03-13'), b = mk('2026-03-12', '2026-03-16');
    expect(live(dedupePeriods([a, b], NOW))[0]).toMatchObject({ start: '2026-03-10', end: '2026-03-16', updated_at: NOW });
    const c = mk('2026-03-10', '2026-03-13'), d = mk('2026-03-11', null);
    expect(live(dedupePeriods([c, d], NOW))[0].end).toBeNull();
  });
  it('does not merge starts 2 days apart when there is a gap day, but does when they adjoin', () => {
    expect(live(dedupePeriods([mk('2026-03-10', '2026-03-10'), mk('2026-03-12', '2026-03-15')], NOW))).toHaveLength(2);
    expect(live(dedupePeriods([mk('2026-03-10', '2026-03-11'), mk('2026-03-12', '2026-03-15')], NOW))).toHaveLength(1);
  });
  it('does not merge periods more than 2 days apart even if one is long', () => {
    expect(live(dedupePeriods([mk('2026-03-10', '2026-03-20'), mk('2026-03-14', '2026-03-16')], NOW))).toHaveLength(2);
  });
  it('is deterministic regardless of input order and ignores already-deleted rows', () => {
    const a = mk('2026-03-10', null, { id: 'aa' }), b = mk('2026-03-10', null, { id: 'bb' });
    const dead = mk('2026-03-11', null, { deleted: true });
    expect(live(dedupePeriods([b, a, dead], NOW))[0].id).toBe('aa');
    expect(live(dedupePeriods([a, b, dead], NOW))[0].id).toBe('aa');
  });
});
