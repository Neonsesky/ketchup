import { addDays, diffDays, monthName, parts, weekday, today as _t } from 'src/core/dates';
import type { ISODate, Period, Prediction, Settings } from 'src/core/types';

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const WEEK_HEAD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface Range { start: ISODate; end: ISODate }

export const inRange = (rs: Range[], d: ISODate): Range | undefined => rs.find((r) => r.start <= d && d <= r.end);

/** Last day a period covers. Open: runs to today, unless forgotten (older than avg + 3 days), then start + avg - 1 like predict. */
export function periodEnd(p: Period, todayISO: ISODate, avgPeriod = 5): ISODate {
  if (p.end !== null) return p.end;
  if (diffDays(p.start, todayISO) > avgPeriod + 3) return addDays(p.start, avgPeriod - 1);
  return todayISO > p.start ? todayISO : p.start;
}

/** Live periods as inclusive ranges. */
export function loggedRanges(periods: Period[], todayISO: ISODate, avgPeriod = 5): Range[] {
  return periods
    .filter((p) => !p.deleted)
    .map((p) => ({ start: p.start, end: periodEnd(p, todayISO, avgPeriod) }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export interface Projection { period: Range[]; fertile: Range[]; ovulation: ISODate[] }

/** Next three expected periods (and fertile windows), clipped so nothing in the past is drawn as "expected". */
export function projections(pred: Prediction, s: Settings, todayISO: ISODate): Projection {
  const out: Projection = { period: [], fertile: [], ovulation: [] };
  if (!pred.nextStart) return out;
  const cycle = pred.avgCycle ?? s.typicalCycleLength;
  const len = pred.avgPeriod ?? s.typicalPeriodLength;
  const clip = (r: Range): Range | null => {
    const start = r.start < todayISO ? todayISO : r.start;
    return start <= r.end ? { start, end: r.end } : null;
  };
  for (let k = 0; k < 3; k++) {
    const shift = k * cycle;
    const p = clip({ start: addDays(pred.nextStart, shift), end: addDays(pred.nextStart, shift + len - 1) });
    if (p) out.period.push(p);
    if (pred.fertileStart && pred.fertileEnd) {
      const f = clip({ start: addDays(pred.fertileStart, shift), end: addDays(pred.fertileEnd, shift) });
      if (f) out.fertile.push(f);
    }
    if (pred.ovulation) {
      const o = addDays(pred.ovulation, shift);
      if (o >= todayISO) out.ovulation.push(o);
    }
  }
  return out;
}

export function periodDayNumber(periods: Period[], date: ISODate, todayISO: ISODate, avgPeriod = 5): number | null {
  const p = periods.find((x) => !x.deleted && x.start <= date && date <= periodEnd(x, todayISO, avgPeriod));
  return p ? diffDays(p.start, date) + 1 : null;
}

export function periodOn(periods: Period[], date: ISODate, todayISO: ISODate, avgPeriod = 5): Period | undefined {
  return periods.find((x) => !x.deleted && x.start <= date && date <= periodEnd(x, todayISO, avgPeriod));
}

/** True if [start,end] touches another live period (used when editing). */
export function overlapsOther(periods: Period[], id: string, start: ISODate, end: ISODate | null, todayISO: ISODate): boolean {
  const e = end ?? (todayISO > start ? todayISO : start);
  return periods.some((p) => !p.deleted && p.id !== id && p.start <= e && start <= (p.end ?? (todayISO > p.start ? todayISO : p.start)));
}

export function fmtRange(start: ISODate, end: ISODate | null, todayISO: ISODate): string {
  const f = (d: ISODate) => {
    const x = parts(d);
    const base = `${monthName(x.m).slice(0, 3)} ${x.d}`;
    return x.y === parts(todayISO).y ? base : `${base}, ${x.y}`;
  };
  return end === null ? `${f(start)} – now` : start === end ? f(start) : `${f(start)} – ${f(end)}`;
}

export const dayWord = (d: ISODate) => `${WEEKDAY_SHORT[weekday(d)]} ${parts(d).d} ${monthName(parts(d).m)}`;
export const todayISOFallback = _t;
