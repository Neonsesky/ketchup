import { describe, expect, it } from 'vitest';
import { classify, type CycleDialProps } from 'src/ui/CycleDial';
import { addDays } from 'src/core/dates';

const base: CycleDialProps = {
  today: '2026-12-13', cycleDay: 12, cycleLength: 29, periodStart: '2026-12-02', periodEnd: '2026-12-06', periodLength: 5,
  windowStart: '2026-12-29', windowEnd: '2027-01-02', fertileStart: '2026-12-13', fertileEnd: '2026-12-19', showFertile: true,
  animate: false, label: 'x',
};

describe('CycleDial classify', () => {
  it('marks period, past, future and window days', () => {
    const { kinds, todayIdx, n } = classify(base);
    expect(todayIdx).toBe(11);
    expect(kinds.slice(0, 5)).toEqual(Array(5).fill('period'));
    expect(kinds.slice(5, 12)).toEqual(Array(7).fill('past'));
    expect(kinds[12]).toBe('future');
    expect(kinds[27]).toBe('window'); // Dec 29 = index 27
    expect(n).toBe(29);
  });
  it('soft-fills the rest of an ongoing period', () => {
    const k = classify({ ...base, cycleDay: 2, periodStart: '2026-12-12', periodEnd: null }).kinds;
    expect(k.slice(0, 5)).toEqual(['period', 'period', 'period-soon', 'period-soon', 'period-soon']);
  });
  it('grows the ring when late and honours showFertile', () => {
    expect(classify({ ...base, cycleDay: 33 }).n).toBe(33);
    expect(classify({ ...base, showFertile: false }).fertile.size).toBe(0);
    expect(classify({ ...base, cycleDay: null }).kinds.every((k) => k === 'ghost')).toBe(true);
  });
});

describe('stale open period (forgotten end)', () => {
  it('Today feeds the dial an assumed end so the ring is not all period', () => {
    // mirrors Today/index.tsx: open=null, last.end=null -> end = start + periodLen - 1
    const today = '2026-12-13', start = '2026-11-03', periodLen = 5;
    const end = addDays(start, periodLen - 1);
    const r = classify({
      today, cycleDay: 41, cycleLength: 28, periodStart: start, periodEnd: end, periodLength: periodLen,
      windowStart: null, windowEnd: null, fertileStart: null, fertileEnd: null, showFertile: false,
      animate: false, label: '',
    } as never);
    expect(r.kinds.filter((k) => k === 'period').length).toBe(5);
  });
});
