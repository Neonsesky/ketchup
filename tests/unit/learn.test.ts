import { describe, it, expect } from 'vitest';
import { predict } from 'src/core/predict';
import { addDays } from 'src/core/dates';
import { weightedMean } from 'src/core/cycles';
import {
  backtest, findPatterns, forYou, glance, loggingStats, milestone, periodTrend, phaseOf, yearlyAverages,
} from 'src/core/learn';
import type { DayLog, Mood, Symptom } from 'src/core/types';
import { mk, settings } from './helpers';

const TODAY = '2026-06-15';
function build(gaps: number[], ago = 3, len = 5) {
  const last = addDays(TODAY, -ago);
  const starts = [last];
  for (let i = gaps.length - 1; i >= 0; i--) starts.unshift(addDays(starts[0], -gaps[i]));
  return starts.map((s, i) => mk(s, i === starts.length - 1 && ago < len ? null : addDays(s, len - 1)));
}
const log = (date: string, symptoms: Symptom[] = [], mood: Mood | null = null): DayLog =>
  ({ date, flow: null, symptoms, mood, note: '', updated_at: '2026-01-01T00:00:00.000Z', deleted: false });

/** 8 cycles of 28 days; `fn(start, k)` yields logs for cycle k. */
function cyc(n: number, fn: (start: string, k: number) => DayLog[]) {
  const periods = build(Array(n).fill(28));
  const days = periods.slice(0, -1).flatMap((p, k) => fn(p.start, k));
  return { periods, days };
}

describe('weightedMean', () => {
  it('equals the plain mean for constant values', () => expect(weightedMean([28, 28, 28])).toBeCloseTo(28));
  it('weights recent values more', () => {
    const w = weightedMean([24, 24, 24, 24, 32, 32, 32, 32]);
    expect(w).toBeGreaterThan(28);
    expect(w).toBeLessThan(32);
  });
  it('halves the weight every 4 cycles', () => {
    // newest 30 (w=1), 4 back 20 (w=.5): (30 + 10) / 1.5
    expect(weightedMean([20, 30], 1)).toBeCloseTo((20 * 0.5 + 30) / 1.5);
    expect(weightedMean([20, 1, 1, 1, 30], 4)).toBeCloseTo((20 * 0.5 + 1 * (0.5 ** 0.75 + 0.5 ** 0.5 + 0.5 ** 0.25) + 30) / (0.5 + 0.5 ** 0.75 + 0.5 ** 0.5 + 0.5 ** 0.25 + 1));
  });
  it('single value returns itself', () => expect(weightedMean([31])).toBe(31));
});

describe('predict with recency weighting', () => {
  it('under 3 cycles keeps the old rule', () => {
    const p = predict(build([30, 30]), settings, TODAY);
    expect(p.avgCycle).toBe(30);
    expect(p.confidence).toBe('low');
  });
  it('leans toward the newest cycles', () => {
    const periods = build([26, 26, 26, 26, 26, 26, 31, 31, 31, 31, 31, 31]);
    const p = predict(periods, settings, TODAY);
    expect(p.avgCycle).toBeGreaterThan(28);
    expect(p.avgCycle).toBeLessThanOrEqual(31);
  });
  it('only reads the last 12 cycles', () => {
    const old = predict(build([40, 40, 40, ...Array(12).fill(28)]), settings, TODAY);
    expect(old.avgCycle).toBe(28);
  });
  it('keeps the public shape', () => {
    const p = predict(build([28, 28, 28, 28]), settings, TODAY);
    expect(Object.keys(p).sort()).toEqual(['avgCycle', 'avgPeriod', 'confidence', 'currentPeriod', 'cycleDay', 'cycles', 'fertileEnd', 'fertileStart', 'lateBy', 'nextStart', 'ovulation', 'periodDay', 'variability', 'windowEnd', 'windowStart']);
  });
});

describe('defaults', () => {
  it('lower-risk days are on by default, which is also what an existing install migrates to', async () => {
    const { DEFAULT_SETTINGS, SYNCED_SETTINGS } = await import('src/core/defaults');
    expect(DEFAULT_SETTINGS.showLowRisk).toBe(true);
    const old = { typicalCycleLength: 30 } as Record<string, unknown>; // settings saved before W5
    expect(({ ...DEFAULT_SETTINGS, ...old } as typeof DEFAULT_SETTINGS).showLowRisk).toBe(true);
    expect((SYNCED_SETTINGS as readonly string[]).includes('showLowRisk')).toBe(false);
  });
});

describe('milestone', () => {
  it.each([[0, 'start'], [2, 'start'], [3, 'learning'], [5, 'learning'], [6, 'knows'], [11, 'knows'], [12, 'heart'], [30, 'heart']])('%i cycles is %s', (n, key) => {
    expect(milestone(n).key).toBe(key);
  });
  it('reports periods to the next level and progress', () => {
    expect(milestone(4).toNext).toBe(2);
    expect(milestone(4).progress).toBeCloseTo(4 / 12);
    expect(milestone(12).toNext).toBeNull();
    expect(milestone(40).progress).toBe(1);
  });
});

describe('backtest', () => {
  it('needs history before it can grade itself', () => {
    expect(backtest(build([28, 28]), settings, TODAY).guesses).toEqual([]);
  });
  it('perfectly regular cycles have zero error', () => {
    const b = backtest(build(Array(8).fill(28)), settings, TODAY);
    expect(b.recentMean).toBe(0);
    expect(b.guesses.every((g) => g.error === 0)).toBe(true);
  });
  it('only uses data from before each cycle', () => {
    // the final 40-day cycle must be graded against a model that never saw it
    const b = backtest(build([28, 28, 28, 28, 28, 40]), settings, TODAY);
    const last = b.guesses[b.guesses.length - 1];
    expect(last.actual).toBe(40);
    expect(last.predicted).toBe(28);
    expect(last.error).toBe(12);
  });
  it('averages the last 6 guesses', () => {
    const b = backtest(build([28, 28, 28, 28, 28, 28, 28, 30, 26, 28, 28, 28]), settings, TODAY);
    expect(b.guesses.length).toBeGreaterThan(6);
    const last6 = b.guesses.slice(-6).map((g) => g.error);
    expect(b.recentMean).toBeCloseTo(last6.reduce((a, c) => a + c, 0) / 6);
    expect(b.recent).toHaveLength(6);
  });
  it('flags an improving trend', () => {
    const b = backtest(build([24, 32, 25, 31, 27, 29, 28, 28, 28, 28, 28, 28, 28, 28]), settings, TODAY);
    expect(b.trend).toBe('better');
  });
  it('ignores deleted periods', () => {
    const ps = build(Array(6).fill(28));
    ps[2].deleted = true;
    expect(backtest(ps, settings, TODAY).guesses.every((g) => g.error >= 0)).toBe(true);
  });
});

describe('findPatterns: symptoms', () => {
  it('finds cramps on days 1-2', () => {
    const { periods, days } = cyc(7, (s) => [log(s, ['cramps']), log(addDays(s, 1), ['cramps']), log(addDays(s, 10), [], 'good')]);
    const ins = findPatterns(periods, days, TODAY);
    const c = ins.find((i) => i.symptom === 'cramps')!;
    expect(c.anchor).toBe('start');
    expect(c.from).toBe(1);
    expect(c.to).toBeLessThanOrEqual(2);
    expect(c.text).toMatch(/^Cramps usually show up on days? 1/);
  });
  it('finds headaches about 2 days before the next period', () => {
    const { periods, days } = cyc(7, (s) => [log(addDays(s, 26), ['headache']), log(s, [], 'good')]);
    const h = findPatterns(periods, days, TODAY).find((i) => i.symptom === 'headache')!;
    expect(h.anchor).toBe('end');
    expect(h.from).toBe(2);
    expect(h.text).toBe('Headaches tend to arrive about 2 days before Ketchup.');
  });
  it('words a last-week pattern', () => {
    const { periods, days } = cyc(7, (s, k) => [log(addDays(s, 21 + (k % 7)), ['tired'])]);
    const t = findPatterns(periods, days, TODAY).find((i) => i.symptom === 'tired')!;
    expect(t.text).toBe('You often feel tired in the last week of your cycle.');
  });
  it('says nothing when a symptom shows up in fewer than 3 cycles', () => {
    const { periods, days } = cyc(7, (s, k) => [log(s, k < 2 ? ['cramps'] : []), log(addDays(s, 9), [], 'good')]);
    expect(findPatterns(periods, days, TODAY).find((i) => i.symptom === 'cramps')).toBeUndefined();
  });
  it('says nothing when under half the cycles have it', () => {
    const { periods, days } = cyc(8, (s, k) => [log(s, k < 3 ? ['cramps'] : []), log(addDays(s, 9), [], 'good')]);
    expect(findPatterns(periods, days, TODAY).find((i) => i.symptom === 'cramps')).toBeUndefined();
  });
  it('exactly 3 of 6 cycles (50%) is enough', () => {
    const { periods, days } = cyc(6, (s, k) => [log(s, k % 2 === 0 ? ['cramps'] : []), log(addDays(s, 9), [], 'good')]);
    expect(findPatterns(periods, days, TODAY).find((i) => i.symptom === 'cramps')).toBeDefined();
  });
  it('scattered symptoms with no common window are not a pattern', () => {
    const { periods, days } = cyc(7, (s, k) => [log(addDays(s, k * 4), ['acne'])]);
    expect(findPatterns(periods, days, TODAY).find((i) => i.symptom === 'acne')).toBeUndefined();
  });
  it('no logs, no insights', () => {
    expect(findPatterns(build(Array(7).fill(28)), [], TODAY)).toEqual([]);
  });
  it('ignores deleted logs', () => {
    const { periods, days } = cyc(7, (s) => [{ ...log(s, ['cramps']), deleted: true }]);
    expect(findPatterns(periods, days, TODAY)).toEqual([]);
  });
  it('needs completed cycles', () => {
    const periods = build([28, 28]);
    const days = [log(periods[0].start, ['cramps']), log(periods[1].start, ['cramps'])];
    expect(findPatterns(periods, days, TODAY)).toEqual([]);
  });
  it('returns at most 5, strongest first', () => {
    const syms: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];
    const { periods, days } = cyc(7, (s) => syms.map((x, i) => log(addDays(s, i * 3), [x])));
    const ins = findPatterns(periods, days, TODAY);
    expect(ins.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < ins.length; i++) expect(ins[i - 1].score).toBeGreaterThanOrEqual(ins[i].score);
  });
  it('gives each insight a strip that fits inside the cycle', () => {
    const { periods, days } = cyc(7, (s) => [log(addDays(s, 26), ['headache']), log(s, [], 'good')]);
    const h = findPatterns(periods, days, TODAY)[0];
    expect(h.strip.len).toBe(28);
    expect(h.strip.from).toBe(27);
    expect(h.strip.to).toBe(27);
  });
});

describe('findPatterns: mood', () => {
  it('finds a cluster of best moods mid-cycle', () => {
    const { periods, days } = cyc(7, (s) => {
      const out: DayLog[] = [];
      for (let d = 0; d < 28; d++) out.push(log(addDays(s, d), [], d >= 7 && d <= 12 ? 'great' : 'meh'));
      return out;
    });
    const m = findPatterns(periods, days, TODAY).find((i) => i.kind === 'mood' && i.mood === 'high')!;
    expect(m).toBeDefined();
    expect(m.from).toBeGreaterThanOrEqual(6);
    expect(m.to).toBeLessThanOrEqual(15);
    expect(m.text).toMatch(/^Your best moods cluster around days \d+/);
  });
  it('finds a pre-period dip', () => {
    const { periods, days } = cyc(7, (s) => {
      const out: DayLog[] = [];
      for (let d = 0; d < 28; d++) out.push(log(addDays(s, d), [], d >= 24 ? 'low' : 'good'));
      return out;
    });
    const m = findPatterns(periods, days, TODAY).find((i) => i.kind === 'mood' && i.mood === 'low')!;
    expect(m).toBeDefined();
    expect(m.anchor).toBe('end');
  });
  it('does not claim days nobody logged a mood on', () => {
    const { periods, days } = cyc(7, (s) => {
      const out: DayLog[] = [];
      for (let d = 0; d < 28; d++) if (d <= 12) out.push(log(addDays(s, d), [], d >= 8 ? 'great' : 'low'));
      return out;
    });
    const m = findPatterns(periods, days, TODAY).find((i) => i.kind === 'mood' && i.mood === 'high')!;
    expect(m.to).toBeLessThanOrEqual(13);
  });
  it('a mood that only shows up in a minority of cycles is not a pattern', () => {
    const { periods, days } = cyc(8, (s, k) => Array.from({ length: 28 }, (_, d) => log(addDays(s, d), [], k < 3 && d >= 8 && d <= 12 ? 'great' : d % 7 === 0 ? 'meh' : null)).filter((x) => x.mood));
    expect(findPatterns(periods, days, TODAY).find((i) => i.kind === 'mood' && i.mood === 'high')).toBeUndefined();
  });
  it('flat moods produce nothing', () => {
    const { periods, days } = cyc(7, (s) => Array.from({ length: 28 }, (_, d) => log(addDays(s, d), [], 'good')));
    expect(findPatterns(periods, days, TODAY).filter((i) => i.kind === 'mood')).toEqual([]);
  });
});

describe('phaseOf', () => {
  it('period days are menstrual', () => expect(phaseOf(2, 28, 5)).toBe('menstrual'));
  it('follicular follows the period', () => expect(phaseOf(7, 28, 5)).toBe('follicular'));
  it('ovulation is around cycle length minus 14', () => {
    expect(phaseOf(14, 28, 5)).toBe('ovulation');
    expect(phaseOf(13, 28, 5)).toBe('ovulation');
    expect(phaseOf(15, 28, 5)).toBe('ovulation');
  });
  it('luteal after ovulation', () => {
    expect(phaseOf(20, 28, 5)).toBe('luteal');
    expect(phaseOf(40, 28, 5)).toBe('luteal');
  });
  it('a long cycle moves ovulation later', () => {
    expect(phaseOf(14, 35, 5)).toBe('follicular');
    expect(phaseOf(21, 35, 5)).toBe('ovulation');
  });
  it('honours a different luteal length', () => {
    expect(phaseOf(16, 28, 5, 12)).toBe('ovulation');
  });
  it('a short cycle never puts ovulation inside the period', () => {
    expect(phaseOf(3, 18, 5)).toBe('menstrual');
    expect(phaseOf(6, 18, 5)).not.toBe('menstrual');
  });
});

describe('forYou', () => {
  const { periods, days } = cyc(7, (s) => [log(addDays(s, 23), ['tired']), log(addDays(s, 24), ['tired']), log(addDays(s, 25), ['tired']), log(s, [], 'good')]);
  const ins = findPatterns(periods, days, TODAY);
  it('is null when there are no insights', () => {
    expect(forYou([], { today: TODAY, cycleDay: 5, daysToNext: 20, avgCycle: 28, avgPeriod: 5, inPeriod: false })).toBeNull();
  });
  it('is warm and specific on a matching day', () => {
    const c = forYou(ins, { today: TODAY, cycleDay: 24, daysToNext: 5, avgCycle: 28, avgPeriod: 5, inPeriod: false })!;
    expect(c.active).toBe(true);
    expect(c.body).toContain('Early night?');
    expect(c.body).toContain('Day 24');
    expect(c.phase).toBe('luteal');
  });
  it('falls back to a general pattern on other days', () => {
    const c = forYou(ins, { today: TODAY, cycleDay: 9, daysToNext: 20, avgCycle: 28, avgPeriod: 5, inPeriod: false })!;
    expect(c.active).toBe(false);
    expect(c.body.length).toBeGreaterThan(10);
  });
  it('rotates through insights day by day', () => {
    const many = [...ins, ...ins.map((i) => ({ ...i, id: i.id + 'x', text: 'other' }))];
    const seen = new Set<string>();
    for (let k = 0; k < 6; k++) {
      const c = forYou(many, { today: addDays(TODAY, k), cycleDay: 9, daysToNext: 20, avgCycle: 28, avgPeriod: 5, inPeriod: false })!;
      seen.add(c.insight.id);
    }
    expect(seen.size).toBe(many.length);
  });
  it('same day gives the same card', () => {
    const ctx = { today: TODAY, cycleDay: 9, daysToNext: 20, avgCycle: 28, avgPeriod: 5, inPeriod: false };
    expect(forYou(ins, ctx)).toEqual(forYou(ins, ctx));
  });
  it('is null when the cycle day is unknown', () => {
    expect(forYou(ins, { today: TODAY, cycleDay: null, daysToNext: null, avgCycle: 28, avgPeriod: 5, inPeriod: false })).toBeNull();
  });
});

describe('glance', () => {
  it('is null before 3 completed cycles', () => {
    expect(glance(build([28, 28]), [], TODAY)).toBeNull();
  });
  it('builds a typical cycle with hotspots', () => {
    const { periods, days } = cyc(6, (s) => [log(s, ['cramps']), log(addDays(s, 1), ['cramps'])]);
    const g = glance(periods, days, TODAY)!;
    expect(g.len).toBe(28);
    expect(g.intensity).toHaveLength(28);
    expect(g.intensity[0]).toBe(1);
    expect(g.intensity[15]).toBe(0);
    expect(g.top[0]).toMatchObject({ from: 1 });
  });
  it('has no hotspots without symptom logs', () => {
    const g = glance(build(Array(5).fill(28)), [], TODAY)!;
    expect(Math.max(...g.intensity)).toBe(0);
    expect(g.top).toEqual([]);
  });
});

describe('stats', () => {
  it('yearly averages group by start year', () => {
    const ps = build(Array(30).fill(28));
    const y = yearlyAverages(ps, TODAY);
    expect(y.length).toBeGreaterThanOrEqual(2);
    expect(y.every((r) => r.avg === 28)).toBe(true);
  });
  it('periodTrend compares recent with earlier periods', () => {
    const ps = build(Array(11).fill(28)).map((p, i) => ({ ...p, end: addDays(p.start, i < 6 ? 3 : 5) }));
    expect(periodTrend(ps, TODAY)!.delta).toBeGreaterThan(0);
    expect(periodTrend(build([28, 28]), TODAY)).toBeNull();
  });
  it('logging stats count the last 30 days and the streak', () => {
    const days = [0, 1, 2, 5, 40].map((k) => log(addDays(TODAY, -k), ['tired']));
    expect(loggingStats(days, TODAY)).toEqual({ last30: 4, streak: 3 });
  });
  it('a streak survives an unlogged today', () => {
    const days = [1, 2, 3].map((k) => log(addDays(TODAY, -k), ['tired']));
    expect(loggingStats(days, TODAY).streak).toBe(3);
  });
  it('nothing logged', () => {
    expect(loggingStats([], TODAY)).toEqual({ last30: 0, streak: 0 });
  });
});
