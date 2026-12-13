import { describe, it, expect } from 'vitest';
import { predict } from 'src/core/predict';
import { addDays } from 'src/core/dates';
import { mk, settings } from './helpers';

/** periods starting every `gaps[i]` days from `first`, each 5 days long (closed). */
function series(first: string, gaps: number[], len = 5) {
  const out = [mk(first, addDays(first, len - 1))];
  let s = first;
  for (const g of gaps) { s = addDays(s, g); out.push(mk(s, addDays(s, len - 1))); }
  return out;
}

describe('predict: basics', () => {
  it('empty data gives confidence none and nothing predicted', () => {
    const p = predict([], settings, '2026-03-01');
    expect(p.confidence).toBe('none');
    expect(p.nextStart).toBeNull();
    expect(p.cycleDay).toBeNull();
    expect(p.currentPeriod).toBeNull();
    expect(p.lateBy).toBe(0);
    expect(p.cycles).toEqual([]);
  });
  it('ignores deleted periods', () => {
    const p = predict([mk('2026-02-01', '2026-02-05', { deleted: true })], settings, '2026-02-10');
    expect(p.confidence).toBe('none');
  });
  it('one period falls back to typical lengths with low confidence', () => {
    const p = predict([mk('2026-02-01', '2026-02-05')], settings, '2026-02-10');
    expect(p.confidence).toBe('low');
    expect(p.avgCycle).toBe(28);
    expect(p.avgPeriod).toBe(5);
    expect(p.nextStart).toBe('2026-03-01');
    expect(p.windowStart).toBe('2026-02-27');
    expect(p.windowEnd).toBe('2026-03-03');
    expect(p.cycleDay).toBe(10);
    expect(p.currentPeriod).toBeNull();
    expect(p.variability).toBeNull();
  });
  it('uses user typical cycle length when history is thin', () => {
    const p = predict([mk('2026-02-01', '2026-02-05')], { ...settings, typicalCycleLength: 32 }, '2026-02-10');
    expect(p.nextStart).toBe('2026-03-05');
  });
  it('regular cycles give ok confidence and tight window', () => {
    const ps = series('2026-01-01', [28, 28, 28, 28]);
    const p = predict(ps, settings, '2026-05-10');
    expect(p.confidence).toBe('ok');
    expect(p.avgCycle).toBe(28);
    expect(p.variability).toBe(0);
    expect(p.nextStart).toBe('2026-05-21'); // last start 2026-04-23
  });
  it('two cycles is still low confidence with ±2 window', () => {
    const ps = series('2026-01-01', [28, 30]);
    const p = predict(ps, settings, '2026-03-05');
    expect(p.confidence).toBe('low');
    expect(p.avgCycle).toBe(29);
    const ns = p.nextStart!;
    expect(p.windowStart).toBe(addDays(ns, -2));
    expect(p.windowEnd).toBe(addDays(ns, 2));
  });
  it('cycles list records length and period length', () => {
    const ps = series('2026-01-01', [28, 30]);
    const p = predict(ps, settings, '2026-03-05');
    expect(p.cycles.map((c) => c.length)).toEqual([28, 30, null]);
    expect(p.cycles.map((c) => c.periodLength)).toEqual([5, 5, 5]);
  });
  it('sorts unsorted input', () => {
    const ps = series('2026-01-01', [28, 28, 28]).reverse();
    expect(predict(ps, settings, '2026-04-20').avgCycle).toBe(28);
  });
});

describe('predict: windows and variability', () => {
  it('irregular cycles widen the window (clamped to 4)', () => {
    const ps = series('2025-01-01', [20, 40, 22, 38, 21, 39]);
    const p = predict(ps, settings, '2026-01-01');
    expect(p.variability).toBeGreaterThan(4);
    const ns = p.nextStart!;
    expect(diff(p.windowStart!, ns)).toBe(4);
    expect(diff(ns, p.windowEnd!)).toBe(4);
  });
  it('very regular cycles clamp window to at least ±1', () => {
    const ps = series('2025-01-01', [28, 28, 28, 28, 28]);
    const p = predict(ps, settings, '2025-07-01');
    expect(diff(p.windowStart!, p.nextStart!)).toBe(1);
    expect(diff(p.nextStart!, p.windowEnd!)).toBe(1);
  });
  it('moderate variation gives ±SD window', () => {
    const ps = series('2025-01-01', [26, 30, 26, 30]);
    const p = predict(ps, settings, '2025-06-01');
    expect(diff(p.windowStart!, p.nextStart!)).toBe(2); // SD = 2
  });
});

function diff(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

describe('predict: outliers', () => {
  it('drops gaps over 60 days', () => {
    const p = predict(series('2025-01-01', [28, 90, 28, 28]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(28);
  });
  it('drops gaps under 15 days', () => {
    const p = predict(series('2025-01-01', [28, 9, 28, 28]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(28);
  });
  it('boundary values 15 and 60 are kept', () => {
    const p = predict(series('2025-01-01', [15, 60]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(38); // round(37.5)
  });
  it('IQR removes a 45-day outlier among ~28s', () => {
    const p = predict(series('2025-01-01', [28, 29, 28, 30, 29, 45]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(29);
  });
  it('IQR keeps a tiny spread instead of dropping everything (IQR 0)', () => {
    const p = predict(series('2025-01-01', [28, 28, 28, 29]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(28); // round(28.25)
    expect(p.confidence).toBe('ok');
  });
  it('all gaps invalid falls back to typical', () => {
    const p = predict(series('2025-01-01', [5, 100]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(28);
    expect(p.confidence).toBe('low');
  });
  it('uses only the last 12 valid cycles, recency weighted', () => {
    const p = predict(series('2024-01-01', [40, 40, 40, ...Array(12).fill(28)]), settings, '2026-01-01');
    expect(p.avgCycle).toBe(28);
    const q = predict(series('2024-01-01', [40, 40, 40, 28, 28, 28, 28, 28, 28]), settings, '2026-01-01');
    expect(q.avgCycle).toBeGreaterThan(28);
    expect(q.avgCycle).toBeLessThan(34);
  });
});

describe('predict: open and forgotten periods', () => {
  it('open period is current with periodDay', () => {
    const ps = [...series('2026-01-01', [28]), mk('2026-02-05', null)];
    const p = predict(ps, settings, '2026-02-07');
    expect(p.currentPeriod?.start).toBe('2026-02-05');
    expect(p.periodDay).toBe(3);
    expect(p.cycleDay).toBe(3);
  });
  it('closed period (end set) is never current, even if today is inside it', () => {
    const p = predict([mk('2026-02-05', '2026-02-09')], settings, '2026-02-06');
    expect(p.currentPeriod).toBeNull();
    expect(p.periodDay).toBeNull();
  });
  it('period ended in the past is not current', () => {
    const p = predict([mk('2026-02-05', '2026-02-09')], settings, '2026-02-10');
    expect(p.currentPeriod).toBeNull();
    expect(p.periodDay).toBeNull();
  });
  it('forgotten open period is auto-closed after avgPeriod+3 days', () => {
    const ps = [mk('2026-02-01', null)];
    const fresh = predict(ps, settings, '2026-02-09'); // 8 days in: 5+3 = 8, not older
    expect(fresh.currentPeriod).not.toBeNull();
    const stale = predict(ps, settings, '2026-02-10'); // 9 days in
    expect(stale.currentPeriod).toBeNull();
    expect(stale.cycles[0].periodLength).toBe(5);
    expect(stale.nextStart).toBe('2026-03-01');
  });
  it('stale open period still shapes the next prediction from its start', () => {
    const ps = [...series('2026-01-01', [28, 28]), mk('2026-03-26', null)];
    const p = predict(ps, settings, '2026-04-10');
    expect(p.nextStart).toBe('2026-04-23');
    expect(p.currentPeriod).toBeNull();
  });
  it('avgPeriod is the mean of closed periods', () => {
    const ps = [mk('2026-01-01', '2026-01-04'), mk('2026-01-29', '2026-02-03'), mk('2026-02-26', '2026-03-02')];
    expect(predict(ps, settings, '2026-03-10').avgPeriod).toBe(5); // (4+6+5)/3
  });
  it('stale threshold uses avgPeriod from history', () => {
    const ps = [mk('2026-01-01', '2026-01-03'), mk('2026-01-29', '2026-01-31'), mk('2026-02-26', null)]; // avg 3
    expect(predict(ps, settings, '2026-03-04').currentPeriod).not.toBeNull(); // 6 days later, limit 3+3
    expect(predict(ps, settings, '2026-03-05').currentPeriod).toBeNull();
  });
  it('a future-dated period is ignored for today-based maths', () => {
    const p = predict([mk('2026-02-01', '2026-02-05'), mk('2026-03-10', null)], settings, '2026-02-10');
    expect(p.nextStart).toBe('2026-03-01');
  });
});

describe('predict: late, fertile', () => {
  const ps = series('2026-01-01', [28, 28, 28]); // last start 2026-03-26, next 2026-04-23
  it('not late inside the window', () => {
    const p = predict(ps, settings, '2026-04-24');
    expect(p.nextStart).toBe('2026-04-23');
    expect(p.lateBy).toBe(0);
  });
  it('lateBy counts days past windowEnd', () => {
    const p = predict(ps, settings, '2026-04-28');
    expect(p.windowEnd).toBe('2026-04-24');
    expect(p.lateBy).toBe(4);
  });
  it('before the window lateBy is 0', () => {
    expect(predict(ps, settings, '2026-04-01').lateBy).toBe(0);
  });
  it('ovulation is 14 days before next start; fertile is ov-5..ov+1', () => {
    const p = predict(ps, settings, '2026-04-01');
    expect(p.ovulation).toBe('2026-04-09');
    expect(p.fertileStart).toBe('2026-04-04');
    expect(p.fertileEnd).toBe('2026-04-10');
  });
  it('no fertile window without data', () => {
    const p = predict([], settings, '2026-04-01');
    expect(p.fertileStart).toBeNull();
    expect(p.ovulation).toBeNull();
  });
});

describe('predict: ongoing = no end date', () => {
  const base = series('2026-01-01', [28, 28]);
  it('period ended today is no longer current', () => {
    const open = mk('2026-03-01', null);
    expect(predict([...base, open], settings, '2026-03-03').currentPeriod?.id).toBe(open.id);
    const ended = mk('2026-03-01', '2026-03-03');
    const p = predict([...base, ended], settings, '2026-03-03');
    expect(p.currentPeriod).toBeNull();
    expect(p.periodDay).toBeNull();
    expect(p.cycleDay).toBe(3);
  });
  it('same-day start+end is not ongoing', () => {
    expect(predict([mk('2026-03-03', '2026-03-03')], settings, '2026-03-03').currentPeriod).toBeNull();
  });
  it('forgotten-open period is not current and is reported stale', async () => {
    const { staleOpenPeriod } = await import('src/core/predict');
    const open = mk('2026-03-03', null);
    expect(predict([open], settings, '2026-03-20').currentPeriod).toBeNull();
    expect(staleOpenPeriod([open], 5, '2026-03-20')?.id).toBe(open.id);
    expect(staleOpenPeriod([open], 5, '2026-03-08')).toBeNull();
  });
});
