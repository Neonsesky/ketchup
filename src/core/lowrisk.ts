import { addDays, diffDays } from './dates';
import { doneCycles } from './cycles';
import { staleOpenPeriod } from './predict';
import type { ISODate, Period, Prediction, Settings } from './types';

/** Calendar-method (Ogino-Knaus) "lower-risk" days. An estimate only, never birth control. */
export const LOWRISK_MIN_CYCLES = 6;
export const LOWRISK_MAX_SPREAD = 10;
const HISTORY = 12;

export type LowRiskStatus = 'off' | 'locked' | 'variable' | 'stale' | 'late' | 'none' | 'ready';

export interface LowRiskResult {
  status: LowRiskStatus;
  /** Completed valid cycles seen / needed to unlock. */
  have: number;
  need: number;
  /** Cycle days (1-based) treated as fertile by the rule; null unless ready. */
  fertileFrom: number | null;
  fertileTo: number | null;
  /** Sorted lower-risk dates, today onwards, current + next predicted cycle only. */
  days: ISODate[];
  today: boolean;
  /** First lower-risk date after today (when today is not one). */
  nextDay: ISODate | null;
}

export function lowRisk(periods: Period[], settings: Settings, pred: Prediction, todayISO: ISODate): LowRiskResult {
  const res = (status: LowRiskStatus, extra: Partial<LowRiskResult> = {}): LowRiskResult => ({
    status, have: 0, need: LOWRISK_MIN_CYCLES, fertileFrom: null, fertileTo: null, days: [], today: false, nextDay: null, ...extra,
  });
  if (!settings.showLowRisk) return res('off');

  const cycles = doneCycles(periods, todayISO).slice(-HISTORY);
  const have = cycles.length;
  if (have < LOWRISK_MIN_CYCLES) return res('locked', { have });

  const lens = cycles.map((c) => c.length);
  const shortest = Math.min(...lens), longest = Math.max(...lens);
  if (longest - shortest > LOWRISK_MAX_SPREAD) return res('variable', { have });

  const lastCycle = pred.cycles[pred.cycles.length - 1];
  if (!lastCycle || pred.avgCycle === null || !pred.nextStart) return res('none', { have });
  const avgPeriod = pred.avgPeriod ?? settings.typicalPeriodLength;
  if (staleOpenPeriod(periods, avgPeriod, todayISO)) return res('stale', { have });
  if (pred.lateBy > 0) return res('late', { have });

  const fertileFrom = Math.max(1, shortest - 18);
  const fertileTo = longest - 11;
  const len = pred.avgCycle;
  const days: ISODate[] = [];
  // Current and next predicted cycle only. Odd cycle days from day 1, outside the fertile days.
  for (const start of [lastCycle.start, pred.nextStart]) {
    for (let n = 1; n < len; n += 2) {
      if (n >= fertileFrom && n <= fertileTo) continue;
      const d = addDays(start, n - 1);
      if (d < todayISO) continue;
      if (start === lastCycle.start && d >= pred.nextStart) continue;
      days.push(d);
    }
  }
  days.sort();
  const isToday = days.includes(todayISO);
  const nextDay = days.find((d) => d > todayISO) ?? null;
  return res('ready', { have, fertileFrom, fertileTo, days, today: isToday, nextDay: isToday ? null : nextDay });
}

/** Lower-risk lookup used by the calendar and dial. */
export const lowRiskSet = (r: LowRiskResult): Set<ISODate> => new Set(r.days);
export const daysUntil = (from: ISODate, to: ISODate) => diffDays(from, to);
