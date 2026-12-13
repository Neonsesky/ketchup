import { addDays, diffDays } from './dates';
import { weightedMean } from './cycles';
import type { CycleStat, ISODate, Period, Prediction, Settings } from './types';

const MIN_CYCLE = 15;
const MAX_CYCLE = 60;
const MAX_HISTORY = 6;
const LEARN_HISTORY = 12; // recency-weighted over this many cycles once there are 3+
const STALE_GRACE = 3;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Drops values outside the Tukey fences. The IQR is floored at 2 days so a very regular history
 *  (IQR 0) doesn't flag a normal 1-day wobble as an outlier. Needs 4+ values to mean anything. */
function dropIqrOutliers(xs: number[]): number[] {
  if (xs.length < 4) return xs;
  const s = [...xs].sort((a, b) => a - b);
  const q1 = quantile(s, 0.25);
  const q3 = quantile(s, 0.75);
  const iqr = Math.max(q3 - q1, 2);
  return xs.filter((x) => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr);
}

function stdDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function predict(periods: Period[], settings: Settings, todayISO: ISODate): Prediction {
  const live = periods
    .filter((p) => !p.deleted && p.start <= todayISO)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));

  const empty: Prediction = {
    cycleDay: null, currentPeriod: null, periodDay: null, nextStart: null, windowStart: null, windowEnd: null,
    lateBy: 0, avgCycle: null, avgPeriod: null, variability: null, confidence: 'none',
    fertileStart: null, fertileEnd: null, ovulation: null, cycles: [],
  };
  if (live.length === 0) return empty;

  // Average period length from closed periods (last 6, sane range only).
  const closedLens = live
    .filter((p) => p.end !== null)
    .map((p) => diffDays(p.start, p.end!) + 1)
    .filter((n) => n >= 1 && n <= 15)
    .slice(-MAX_HISTORY);
  const avgPeriod = closedLens.length ? Math.round(mean(closedLens)) : settings.typicalPeriodLength;

  // Effective end of each period: forgotten open ones are treated as ended at start + avgPeriod - 1.
  const isStale = (p: Period) => p.end === null && diffDays(p.start, todayISO) > avgPeriod + STALE_GRACE;
  const effEnd = (p: Period, i: number): ISODate | null => {
    const next = live[i + 1];
    if (p.end !== null) return p.end;
    if (isStale(p) || next) {
      const e = addDays(p.start, avgPeriod - 1);
      return next && e >= next.start ? addDays(next.start, -1) : e;
    }
    return null; // genuinely ongoing
  };

  const cycles: CycleStat[] = live.map((p, i) => {
    const e = effEnd(p, i);
    return {
      start: p.start,
      length: live[i + 1] ? diffDays(p.start, live[i + 1].start) : null,
      periodLength: e ? diffDays(p.start, e) + 1 : null,
    };
  });

  const gaps = cycles
    .map((c) => c.length)
    .filter((n): n is number => n !== null && n >= MIN_CYCLE && n <= MAX_CYCLE)
    .slice(-MAX_HISTORY);
  const kept = dropIqrOutliers(gaps);

  // 3+ cycles: exponentially weighted (half-life 4 cycles) over the last 12 valid ones.
  const wide = dropIqrOutliers(cycles
    .map((c) => c.length)
    .filter((n): n is number => n !== null && n >= MIN_CYCLE && n <= MAX_CYCLE)
    .slice(-LEARN_HISTORY));
  const avgCycle = wide.length >= 3 ? Math.round(weightedMean(wide)) : kept.length ? Math.round(mean(kept)) : settings.typicalCycleLength;
  const sd = kept.length >= 2 ? stdDev(kept) : null;
  const confidence: Prediction['confidence'] = kept.length >= 3 ? 'ok' : 'low';
  const half = kept.length < 3 ? 2 : clamp(Math.round(sd ?? 0), 1, 4);

  const last = live[live.length - 1];
  const nextStart = addDays(last.start, avgCycle);
  const windowStart = addDays(nextStart, -half);
  const windowEnd = addDays(nextStart, half);
  const ovulation = addDays(nextStart, -14);

  // Ongoing means no end date at all (end === today is already over). A forgotten-open one is not ongoing either.
  const currentPeriod = last.end === null && !isStale(last) ? last : null;

  return {
    cycleDay: diffDays(last.start, todayISO) + 1,
    currentPeriod,
    periodDay: currentPeriod ? diffDays(currentPeriod.start, todayISO) + 1 : null,
    nextStart,
    windowStart,
    windowEnd,
    lateBy: Math.max(0, diffDays(windowEnd, todayISO)),
    avgCycle,
    avgPeriod,
    variability: sd === null ? null : Math.round(sd * 10) / 10,
    confidence,
    fertileStart: addDays(ovulation, -5),
    fertileEnd: addDays(ovulation, 1),
    ovulation,
    cycles,
  };
}

/** The latest live period if it was left open far past its usual length (the user probably forgot to end it). */
export function staleOpenPeriod(periods: Period[], avgPeriod: number, todayISO: ISODate): Period | null {
  const live = periods.filter((p) => !p.deleted).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const last = live[live.length - 1];
  return last && last.end === null && diffDays(last.start, todayISO) > avgPeriod + STALE_GRACE ? last : null;
}
