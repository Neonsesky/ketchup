import { describe, expect, it } from 'vitest';
import { planRemoveDay, loggedRanges, projections, overlapsOther } from 'src/screens/Calendar/helpers';
import type { Period } from 'src/core/types';

const P = (id: string, start: string, end: string | null): Period => ({ id, start, end, source: 'tap', note: '', created_at: '', updated_at: '', deleted: false });
const T = '2026-12-13';

describe('calendar helpers', () => {
  it('removing the only day deletes the period', () => {
    expect(planRemoveDay([P('a', '2026-12-02', '2026-12-02')], '2026-12-02', T)).toEqual([{ kind: 'remove', id: 'a' }]);
  });
  it('first and last day trim', () => {
    const p = P('a', '2026-12-02', '2026-12-05');
    expect(planRemoveDay([p], '2026-12-02', T)).toEqual([{ kind: 'update', period: { ...p, start: '2026-12-03' } }]);
    expect(planRemoveDay([p], '2026-12-05', T)).toEqual([{ kind: 'update', period: { ...p, end: '2026-12-04' } }]);
  });
  it('middle day splits into two', () => {
    const p = P('a', '2026-12-02', '2026-12-05');
    expect(planRemoveDay([p], '2026-12-03', T)).toEqual([
      { kind: 'update', period: { ...p, end: '2026-12-02' } },
      { kind: 'addPast', start: '2026-12-04', end: '2026-12-05' },
    ]);
  });
  it('open period: removing today only ends it yesterday; mid day restarts open', () => {
    const p = P('a', '2026-12-10', null);
    expect(planRemoveDay([p], T, T)).toEqual([{ kind: 'update', period: { ...p, end: '2026-12-12' } }]);
    expect(planRemoveDay([p], '2026-12-11', T)).toEqual([
      { kind: 'update', period: { ...p, end: '2026-12-10' } },
      { kind: 'start', date: '2026-12-12' },
    ]);
  });
  it('non-period day yields nothing; deleted periods ignored', () => {
    expect(planRemoveDay([P('a', '2026-12-02', '2026-12-05')], '2026-12-09', T)).toEqual([]);
    expect(loggedRanges([{ ...P('a', '2026-12-02', '2026-12-05'), deleted: true }], T)).toEqual([]);
  });
  it('overlap check ignores itself', () => {
    const ps = [P('a', '2026-12-02', '2026-12-05'), P('b', '2026-11-02', '2026-11-05')];
    expect(overlapsOther(ps, 'a', '2026-12-02', '2026-12-06', T)).toBe(false);
    expect(overlapsOther(ps, 'a', '2026-11-04', '2026-12-06', T)).toBe(true);
  });
  it('projections never mark the past', () => {
    const pr = projections({ nextStart: '2026-12-10', avgCycle: 28, avgPeriod: 5, fertileStart: '2026-11-25', fertileEnd: '2026-12-01', ovulation: '2026-11-26' } as never,
      { typicalCycleLength: 28, typicalPeriodLength: 5 } as never, T);
    expect(pr.period[0]).toEqual({ start: T, end: '2026-12-14' });
    expect(pr.period).toHaveLength(3);
    expect(pr.ovulation.every((o) => o >= T)).toBe(true);
  });
});
