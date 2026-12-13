import type { ISODate } from './types';

// All date maths is pure Y-M-D via UTC-noon epoch days: no local-time Date, so DST can't shift a day.
const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');

function toEpochDay(d: ISODate): number {
  const [y, m, day] = d.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, day, 12) / DAY);
}
function fromEpochDay(n: number): ISODate {
  const dt = new Date(n * DAY); // n*DAY is UTC midnight; fine for getUTC*
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function fmtISO(y: number, m0: number, d: number): ISODate {
  return `${y}-${pad(m0 + 1)}-${pad(d)}`;
}

export function isValidISO(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return fromEpochDay(toEpochDay(d)) === d;
}

/** Local calendar date today. */
export function today(): ISODate {
  const n = new Date();
  return fmtISO(n.getFullYear(), n.getMonth(), n.getDate());
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromEpochDay(toEpochDay(d) + n);
}

/** b minus a, in whole days. */
export function diffDays(a: ISODate, b: ISODate): number {
  return toEpochDay(b) - toEpochDay(a);
}

/** 0 = Sunday. */
export function weekday(d: ISODate): number {
  return (((toEpochDay(d) + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}

export function parts(d: ISODate): { y: number; m: number; d: number } {
  const [y, m, day] = d.split('-').map(Number);
  return { y, m: m - 1, d: day };
}

export function fmtShort(d: ISODate): string {
  const p = parts(d);
  return `${MONTHS[p.m].slice(0, 3)} ${p.d}`;
}

export function fmtLong(d: ISODate): string {
  const p = parts(d);
  return `${WEEKDAYS[weekday(d)]} ${p.d} ${MONTHS[p.m]}`;
}

export function monthName(m0: number): string {
  return MONTHS[m0];
}

/** Full weeks covering the month. month is 0-based. weekStartsOn: 0 Sun, 1 Mon. */
export function monthMatrix(year: number, month: number, weekStartsOn: 0 | 1 = 1): ISODate[][] {
  const first = fmtISO(year, month, 1);
  const lead = (weekday(first) - weekStartsOn + 7) % 7;
  const start = addDays(first, -lead);
  const daysInMonth = diffDays(first, month === 11 ? fmtISO(year + 1, 0, 1) : fmtISO(year, month + 1, 1));
  const weeks = Math.ceil((lead + daysInMonth) / 7);
  const out: ISODate[][] = [];
  for (let w = 0; w < weeks; w++) out.push(Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
  return out;
}
