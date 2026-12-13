import { addDays, diffDays, monthName, parts, weekday, today as _t } from 'src/core/dates';
import type { ISODate, Period, Prediction, Settings } from 'src/core/types';

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const WEEK_HEAD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface Range { start: ISODate; end: ISODate }

export const inRange = (rs: Range[], d: ISODate): Range | undefined => rs.find((r) => r.start <= d && d <= r.end);

/** Live periods as inclusive ranges. An open period runs up to today (or its own start day). */
export function loggedRanges(periods: Period[], todayISO: ISODate): Range[] {
  return periods
    .filter((p) => !p.deleted)
    .map((p) => ({ start: p.start, end: p.end ?? (todayISO > p.start ? todayISO : p.start) }))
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

export function periodDayNumber(periods: Period[], date: ISODate, todayISO: ISODate): number | null {
  const p = periods.find((x) => !x.deleted && x.start <= date && date <= (x.end ?? (todayISO > x.start ? todayISO : x.start)));
  return p ? diffDays(p.start, date) + 1 : null;
}

export function periodOn(periods: Period[], date: ISODate, todayISO: ISODate): Period | undefined {
  return periods.find((x) => !x.deleted && x.start <= date && date <= (x.end ?? (todayISO > x.start ? todayISO : x.start)));
}

export type Step =
  | { kind: 'update'; period: Period }
  | { kind: 'remove'; id: string }
  | { kind: 'addPast'; start: ISODate; end: ISODate }
  | { kind: 'start'; date: ISODate };

/** "Not a period day": trim, shorten or split the period that holds `date`. Each step is one store action. */
export function planRemoveDay(periods: Period[], date: ISODate, todayISO: ISODate): Step[] {
  const p = periodOn(periods, date, todayISO);
  if (!p) return [];
  const next = addDays(date, 1);
  const prev = addDays(date, -1);
  if (date === p.start) {
    if (p.end === null) return next <= todayISO ? [{ kind: 'update', period: { ...p, start: next } }] : [{ kind: 'remove', id: p.id }];
    return p.end === date ? [{ kind: 'remove', id: p.id }] : [{ kind: 'update', period: { ...p, start: next } }];
  }
  if (p.end !== null && date === p.end) return [{ kind: 'update', period: { ...p, end: prev } }];
  const steps: Step[] = [{ kind: 'update', period: { ...p, end: prev } }];
  if (p.end !== null) steps.push({ kind: 'addPast', start: next, end: p.end });
  else if (next <= todayISO) steps.push({ kind: 'start', date: next });
  return steps;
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
