import { describe, it, expect } from 'vitest';
import { predict } from 'src/core/predict';
import { addDays, diffDays } from 'src/core/dates';
import { lowRisk, LOWRISK_MIN_CYCLES } from 'src/core/lowrisk';
import { mk, settings } from './helpers';

/** Periods with the given gaps; the last one starts `ago` days before `today`. Returns [periods, today]. */
function history(gaps: number[], ago: number, len = 5) {
  const today = '2026-06-15';
  const last = addDays(today, -ago);
  const starts = [last];
  for (let i = gaps.length - 1; i >= 0; i--) starts.unshift(addDays(starts[0], -gaps[i]));
  return { today, periods: starts.map((s, i) => mk(s, i === starts.length - 1 && ago < len ? null : addDays(s, len - 1))), last };
}
const run = (gaps: number[], ago: number, over = {}) => {
  const h = history(gaps, ago);
  const pred = predict(h.periods, settings, h.today);
  return { ...h, pred, r: lowRisk(h.periods, { ...settings, showLowRisk: true, ...over }, pred, h.today) };
};
const six = [28, 28, 28, 28, 28, 28]; // 6 completed cycles = 7 periods

describe('lowRisk: gating', () => {
  it('is off when the setting is off', () => {
    expect(run(six, 3, { showLowRisk: false }).r.status).toBe('off');
  });
  it('is locked under 6 completed cycles and reports progress', () => {
    const { r } = run([28, 28, 28], 3);
    expect(r.status).toBe('locked');
    expect(r.have).toBe(3);
    expect(r.need).toBe(LOWRISK_MIN_CYCLES);
    expect(r.days).toEqual([]);
  });
  it('exactly 6 cycles unlocks', () => {
    expect(run(six, 3).r.status).toBe('ready');
  });
  it('5 cycles stay locked', () => {
    expect(run([28, 28, 28, 28, 28], 3).r.status).toBe('locked');
  });
  it('no periods at all is locked with 0', () => {
    const r = lowRisk([], { ...settings, showLowRisk: true }, predict([], settings, '2026-06-15'), '2026-06-15');
    expect(r.status).toBe('locked');
    expect(r.have).toBe(0);
  });
  it('cycles outside 15-60 days do not count', () => {
    expect(run([28, 28, 28, 28, 28, 90], 3).r.status).toBe('locked');
  });
  it('spread over 10 days means variable: no drops and a reason', () => {
    const { r } = run([24, 36, 25, 35, 28, 28], 3);
    expect(r.status).toBe('variable');
    expect(r.days).toEqual([]);
  });
  it('spread of exactly 10 is allowed', () => {
    expect(run([25, 35, 28, 28, 28, 28], 3).r.status).toBe('ready');
  });
});

describe('lowRisk: calendar rule', () => {
  it('fertile = shortest-18 .. longest-11 in cycle days', () => {
    const { r } = run([26, 30, 28, 28, 28, 28], 3);
    expect(r.fertileFrom).toBe(8);
    expect(r.fertileTo).toBe(19);
  });
  it('drops are every cycle day outside the fertile days', () => {
    const { r, last } = run(six, 3);
    // 28-day cycles: fertile 10..17
    expect(r.fertileFrom).toBe(10);
    expect(r.fertileTo).toBe(17);
    const nums = r.days.map((d) => diffDays(last, d) + 1).filter((n) => n <= 28);
    expect(nums).toEqual([4, 5, 6, 7, 8, 9, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28]);
  });
  it('consecutive days 20, 21, 22 are all marked outside the fertile days', () => {
    const { r, last } = run(six, 19); // cycle day 20
    for (const n of [20, 21, 22]) expect(r.days).toContain(addDays(last, n - 1));
  });
  it('never marks the past', () => {
    const { r, today } = run(six, 6);
    expect(r.days.every((d) => d >= today)).toBe(true);
  });
  it('marks today when it qualifies and says so', () => {
    const { r, today } = run(six, 4); // cycle day 5
    expect(r.days).toContain(today);
    expect(r.today).toBe(true);
  });
  it('the next day is a drop too (contiguous)', () => {
    const { r, today } = run(six, 5); // cycle day 6
    expect(r.today).toBe(true);
    expect(r.days).toContain(addDays(today, 1));
  });
  it('inside fertile days: next drop is right after the fertile days', () => {
    const { r, last } = run(six, 11); // cycle day 12
    expect(r.today).toBe(false);
    expect(r.nextDay).toBe(addDays(last, 17)); // day 18, first past day 17
  });
  it('covers the next predicted cycle but not the one after', () => {
    const { r, pred } = run(six, 3);
    const next = pred.nextStart!;
    expect(r.days.some((d) => d >= next)).toBe(true);
    expect(r.days.every((d) => d < addDays(next, 28))).toBe(true);
  });
  it('next-cycle drops start at its day 1', () => {
    const { r, pred } = run(six, 3);
    expect(r.days).toContain(pred.nextStart!);
  });
  it('limits to the last 12 cycles', () => {
    // old short cycles beyond 12 back must not widen the fertile range
    const { r } = run([20, 20, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], 3);
    expect(r.fertileFrom).toBe(10);
  });
  it('stays sorted and unique', () => {
    const { r } = run(six, 3);
    expect([...r.days]).toEqual([...new Set(r.days)].sort());
  });
});

describe('lowRisk: safety stops', () => {
  it('late period: no drops, status late', () => {
    const { r, pred } = run(six, 28 + 5);
    expect(pred.lateBy).toBeGreaterThan(0);
    expect(r.status).toBe('late');
    expect(r.days).toEqual([]);
  });
  it('just inside the window is not late yet and still has no drops after window start', () => {
    const { r, pred, today } = run(six, 28);
    expect(pred.lateBy).toBe(0);
    expect(r.status).toBe('ready');
    expect(r.days.every((d) => d >= today)).toBe(true);
  });
  it('stale open period: no drops', () => {
    const h = history(six, 20);
    h.periods[h.periods.length - 1].end = null;
    const pred = predict(h.periods, settings, h.today);
    const r = lowRisk(h.periods, { ...settings, showLowRisk: true }, pred, h.today);
    expect(r.status).toBe('stale');
    expect(r.days).toEqual([]);
  });
  it('ongoing period is fine and day 1 passed', () => {
    const { r } = run(six, 1);
    expect(r.status).toBe('ready');
    expect(r.days.length).toBeGreaterThan(0);
  });
  it('late then a new period logged restores drops', () => {
    const h = history(six, 36);
    const pred0 = predict(h.periods, settings, h.today);
    expect(lowRisk(h.periods, { ...settings, showLowRisk: true }, pred0, h.today).status).toBe('late');
    const periods = [...h.periods, mk(addDays(h.today, -1), null)];
    const pred = predict(periods, settings, h.today);
    expect(lowRisk(periods, { ...settings, showLowRisk: true }, pred, h.today).status).toBe('ready');
  });
  it('ignores deleted periods when counting cycles', () => {
    const h = history(six, 3);
    h.periods[2].deleted = true;
    const pred = predict(h.periods, settings, h.today);
    expect(lowRisk(h.periods, { ...settings, showLowRisk: true }, pred, h.today).status).toBe('locked');
  });
});

describe('lowRisk: nextRunStart (for reminders)', () => {
  it('is the first day after the fertile days, not a mid-run day', () => {
    const { r, last } = run(six, 3); // cycle day 4, fertile 10..17
    expect(r.nextRunStart).toBe(addDays(last, 17)); // day 18
  });
  it('is the same run start even while today is inside the run', () => {
    const { r, last } = run(six, 20); // cycle day 21, in the run that began on day 18
    expect(r.today).toBe(true);
    expect(r.nextRunStart).toBe(addDays(last, 28 + 17)); // the next cycle's day 18
  });
  it('is null when lower-risk days are not available', () => {
    expect(run(six, 3, { showLowRisk: false }).r.nextRunStart).toBeNull();
    expect(run([28, 28, 28], 3).r.nextRunStart).toBeNull();
  });
  it('today counts when the run starts today', () => {
    const { r, today } = run(six, 17); // cycle day 18
    expect(r.nextRunStart).toBe(today);
  });
});
