import { addDays } from './dates';
import type { ISODate, Period } from './types';

/** Pure helpers: every function returns a new array and keeps untouched Period objects by reference,
 *  so callers can diff by identity to find which rows changed (and need syncing). */

export interface MergeOpts {
  /** ISO timestamp for created_at/updated_at (injectable for tests). */
  now?: string;
  /** Average period length in days, used to close forgotten periods. */
  avgPeriod?: number;
  id?: string;
  /** Source stamped on a newly created period (default depends on the function). */
  source?: Period['source'];
}

const nowISO = () => new Date().toISOString();
const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const isLive = (p: Period) => !p.deleted;
/** Last day an open period can plausibly still be running (matches predict's forgotten-period rule). */
const reach = (p: Period, avg: number): ISODate => p.end ?? addDays(p.start, avg + 3);

function make(start: ISODate, end: ISODate | null, source: Period['source'], now: string, id?: string): Period {
  return { id: id ?? newId(), start, end, source, note: '', created_at: now, updated_at: now, deleted: false };
}

/** Union [start,end] (end null = open) with every live period overlapping or touching (±1 day) it. */
function unionInto(periods: Period[], start: ISODate, end: ISODate | null, source: Period['source'], o: MergeOpts): Period[] {
  const now = o.now ?? nowISO();
  const avg = o.avgPeriod ?? 5;
  const newReach = end ?? addDays(start, avg + 3);
  const hit = periods.filter((p) => isLive(p) && addDays(p.start, -1) <= newReach && addDays(reach(p, avg), 1) >= start);
  if (hit.length === 0) return [...periods, make(start, end, source, now, o.id)];
  const sorted = [...hit].sort((a, b) => a.start.localeCompare(b.start));
  const keep = sorted[0];
  const s = [start, ...hit.map((p) => p.start)].sort()[0];
  const open = end === null || hit.some((p) => p.end === null);
  const e = open ? null : [end!, ...hit.map((p) => p.end!)].sort().reverse()[0];
  const absorbed = new Set(sorted.slice(1).map((p) => p.id));
  return periods.map((p) => {
    if (p.id === keep.id) return p.start === s && p.end === e ? p : { ...p, start: s, end: e, updated_at: now };
    if (absorbed.has(p.id)) return { ...p, deleted: true, updated_at: now };
    return p;
  });
}

export function startPeriod(periods: Period[], date: ISODate, source: Period['source'] = 'tap', o: MergeOpts = {}): Period[] {
  const now = o.now ?? nowISO();
  const avg = o.avgPeriod ?? 5;
  const live = periods.filter(isLive);

  // Already inside a period: nothing to do.
  if (live.some((p) => p.start <= date && reach(p, avg) >= date)) return periods;
  // Adjacent to one (day before its start, day after its end): merge — extends backwards, or reopens.
  if (live.some((p) => addDays(p.start, -1) === date || (p.end !== null && addDays(p.end, 1) === date))) {
    return unionInto(periods, date, null, source, o);
  }

  // A genuinely new period. First close any open period that began earlier.
  const closed = periods.map((p) => {
    if (!isLive(p) || p.end !== null || p.start >= date) return p;
    const e = addDays(p.start, avg - 1);
    return { ...p, end: e < date ? e : addDays(date, -1), updated_at: now };
  });
  // A start in the past (before a later period) is closed at avg length, never overlapping the next one.
  const next = closed.filter((p) => isLive(p) && p.start > date).sort((a, b) => a.start.localeCompare(b.start))[0];
  let end: ISODate | null = null;
  if (next) {
    const e = addDays(date, avg - 1);
    const cap = addDays(next.start, -1);
    end = e < cap ? e : cap;
  }
  return [...closed, make(date, end, source, now, o.id)];
}

export function endPeriod(periods: Period[], id: string, date: ISODate, now: string = nowISO()): Period[] {
  return periods.map((p) => {
    if (p.id !== id) return p;
    const end = date < p.start ? p.start : date;
    return p.end === end ? p : { ...p, end, updated_at: now };
  });
}

export function addPastPeriod(periods: Period[], start: ISODate, end: ISODate, o: MergeOpts = {}): Period[] {
  const [s, e] = start <= end ? [start, end] : [end, start];
  return unionInto(periods, s, e, o.source ?? 'manual', o);
}

export function deletePeriod(periods: Period[], id: string, now: string = nowISO()): Period[] {
  return periods.map((p) => (p.id === id && !p.deleted ? { ...p, deleted: true, updated_at: now } : p));
}

/** True if `date` falls inside a live period. An open period runs up to todayISO (or just its start day if omitted). */
export function isPeriodDay(periods: Period[], date: ISODate, todayISO?: ISODate): boolean {
  return periods.some((p) => {
    if (p.deleted || p.start > date) return false;
    if (p.end !== null) return date <= p.end;
    return date <= (todayISO ?? p.start);
  });
}

/** "Not a period day": trim, shorten or split the live period holding `date`. One pure step, so one store action / one undo.
 *  An open period runs up to todayISO. A split leaves the tail as a new period (open if the original was open). */
export function removePeriodDay(periods: Period[], date: ISODate, todayISO: ISODate, o: MergeOpts = {}): Period[] {
  const now = o.now ?? nowISO();
  const p = periods.find((x) => isLive(x) && x.start <= date && date <= (x.end ?? (todayISO > x.start ? todayISO : x.start)));
  if (!p) return periods;
  const next = addDays(date, 1);
  const prev = addDays(date, -1);
  const patch = (row: Period): Period[] => periods.map((x) => (x.id === p.id ? row : x));
  const gone = () => patch({ ...p, deleted: true, updated_at: now });
  if (date === p.start) {
    if (p.end === null) return next <= todayISO ? patch({ ...p, start: next, updated_at: now }) : gone();
    return p.end === date ? gone() : patch({ ...p, start: next, updated_at: now });
  }
  if (p.end !== null && date === p.end) return patch({ ...p, end: prev, updated_at: now });
  const head = { ...p, end: prev, updated_at: now };
  const tail = p.end !== null ? make(next, p.end, o.source ?? 'manual', now, o.id) : next <= todayISO ? make(next, null, o.source ?? 'manual', now, o.id) : null;
  return [...patch(head), ...(tail ? [tail] : [])];
}

/** After a pull, two devices that each started "the same" period offline leave two rows a day or two apart.
 *  Merge live periods whose starts are within 2 days of each other and that overlap or adjoin: the earliest start
 *  (ties: smaller id) survives with the union; the other is soft-deleted with a fresh updated_at so it propagates.
 *  Returns the same array reference when nothing needed merging. */
export function dedupePeriods(periods: Period[], now: string = nowISO()): Period[] {
  let cur = periods;
  for (;;) {
    const live = cur.filter(isLive).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    let pair: [Period, Period] | null = null;
    for (let i = 0; i < live.length && !pair; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        if (b.start > addDays(a.start, 2)) break;
        if (a.end === null || b.start <= addDays(a.end, 1)) { pair = [a, b]; break; }
      }
    }
    if (!pair) return cur;
    const [keep, drop] = pair;
    const end = keep.end === null || drop.end === null ? null : keep.end > drop.end ? keep.end : drop.end;
    cur = cur.map((p) => {
      if (p.id === keep.id) return p.end === end ? p : { ...p, end, updated_at: now };
      if (p.id === drop.id) return { ...p, deleted: true, updated_at: now };
      return p;
    });
  }
}
