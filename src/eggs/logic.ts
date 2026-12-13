/** Pure date/gesture logic for the easter eggs. No DOM, no Preact: everything here is unit tested. */

/** Their love clock starts 19 June 2026, 23:46 in Dubai (UTC+4, no DST) = 19:46 UTC. */
export const LOVE_START_MS = Date.UTC(2026, 5, 19, 19, 46, 0);
/** Calendar date of the first 19th that counts as a month anniversary baseline. */
export const OUR_DAY = 19;
export const OUR_START = { y: 2026, m: 5 }; // June (0-based)

export interface Together { days: number; hours: number; minutes: number; seconds: number; totalMs: number }

/** How long they have been together at `nowMs`. Before the start it is all zeros. */
export function togetherFor(nowMs: number): Together {
  const totalMs = Math.max(0, nowMs - LOVE_START_MS);
  const s = Math.floor(totalMs / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, totalMs };
}

export type Anniversary = { kind: 'months'; n: number } | { kind: 'years'; n: number };

/** On the 19th of a month after June 2026, how many months it has been. Whole years come back as years.
 *  Takes a local ISO date (YYYY-MM-DD), returns null on any other day. */
export function anniversaryFor(iso: string): Anniversary | null {
  const [y, m, d] = iso.split('-').map(Number);
  if (d !== OUR_DAY) return null;
  const months = (y - OUR_START.y) * 12 + (m - 1 - OUR_START.m);
  if (months < 1) return null;
  return months % 12 === 0 ? { kind: 'years', n: months / 12 } : { kind: 'months', n: months };
}

/** True during the minute 11:11, am or pm. */
export function isElevenEleven(d: Date): boolean {
  return d.getHours() % 12 === 11 && d.getMinutes() === 11;
}

/** Key for "already shown this 11:11" so a wish fires once per occurrence (date + am/pm). */
export const wishKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours() >= 12 ? 'pm' : 'am'}`;

/** Fires true when `count` taps land within `spanMs` of each other (first to last). Resets after it fires. */
export function tapDetector(count: number, spanMs: number): (now: number) => boolean {
  let taps: number[] = [];
  return (now) => {
    taps.push(now);
    taps = taps.filter((t) => now - t <= spanMs).slice(-count);
    if (taps.length >= count) { taps = []; return true; }
    return false;
  };
}

/** Shake: `jolts` strong acceleration spikes (magnitude delta above `threshold`) within `spanMs`. */
export function shakeDetector(opts: { threshold?: number; jolts?: number; spanMs?: number; cooldownMs?: number } = {}) {
  const { threshold = 16, jolts = 3, spanMs = 1100, cooldownMs = 6000 } = opts;
  let last: number | null = null;
  let hits: number[] = [];
  let quietUntil = 0;
  return (x: number, y: number, z: number, now: number): boolean => {
    const mag = Math.hypot(x, y, z);
    const delta = last === null ? 0 : Math.abs(mag - last);
    last = mag;
    if (now < quietUntil || delta < threshold) return false;
    hits = hits.filter((t) => now - t <= spanMs);
    hits.push(now);
    if (hits.length < jolts) return false;
    hits = [];
    quietUntil = now + cooldownMs;
    return true;
  };
}

/** Pick one line, never the same index twice in a row (when there is a choice). */
export function pickLine<T>(lines: readonly T[], prev: number, rng: () => number = Math.random): { line: T; index: number } {
  let i = Math.floor(rng() * lines.length);
  if (lines.length > 1 && i === prev) i = (i + 1) % lines.length;
  return { line: lines[i], index: i };
}

/** Digits-only phone for sms:/wa.me links. Returns null when it does not look like a number. */
export function phoneDigits(raw: string): string | null {
  let d = (raw ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  d = d.replace(/\D/g, '');
  return d.length >= 7 && d.length <= 15 ? d : null;
}
