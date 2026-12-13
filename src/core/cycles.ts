import { diffDays } from './dates';
import type { ISODate, Period } from './types';

export const MIN_CYCLE = 15;
export const MAX_CYCLE = 60;

export interface DoneCycle { start: ISODate; next: ISODate; length: number; periodLength: number | null }

/** Completed cycles (start to the next start) from live periods, 15–60 days only, oldest first. */
export function doneCycles(periods: Period[], todayISO: ISODate): DoneCycle[] {
  const live = periods
    .filter((p) => !p.deleted && p.start <= todayISO)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const out: DoneCycle[] = [];
  for (let i = 0; i + 1 < live.length; i++) {
    const length = diffDays(live[i].start, live[i + 1].start);
    if (length < MIN_CYCLE || length > MAX_CYCLE) continue;
    const e = live[i].end;
    const pl = e ? diffDays(live[i].start, e) + 1 : null;
    out.push({ start: live[i].start, next: live[i + 1].start, length, periodLength: pl !== null && pl >= 1 && pl <= 15 ? pl : null });
  }
  return out;
}

/** Exponentially weighted mean, oldest value first; the newest weighs 1 and each `halfLife` steps back halves it. */
export function weightedMean(values: number[], halfLife = 4): number {
  let num = 0, den = 0;
  for (let i = 0; i < values.length; i++) {
    const w = Math.pow(0.5, (values.length - 1 - i) / halfLife);
    num += values[i] * w;
    den += w;
  }
  return den ? num / den : NaN;
}
