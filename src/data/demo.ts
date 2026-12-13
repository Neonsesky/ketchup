import { addDays } from 'src/core/dates';
import type { DayLog, Flow, ISODate, Mood, Period, Symptom } from 'src/core/types';

/** Deterministic PRNG (mulberry32): the same seed always gives the same demo history. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FLOW_BY_DAY: Flow[] = ['medium', 'heavy', 'medium', 'light', 'spotting', 'spotting'];
const PERIOD_SYMPTOMS: Symptom[] = ['cramps', 'backache', 'tired', 'headache', 'bloating'];
const PMS_SYMPTOMS: Symptom[] = ['tender', 'cravings', 'bloating', 'acne', 'tired'];
const MOODS: Mood[] = ['great', 'good', 'good', 'meh', 'meh', 'low', 'awful'];

/** ~4 years of cycles (27–31 days, periods 4–6 days) ending with the latest period 11 days ago. Never persisted. */
export function demoData(todayISO: ISODate, seed = 7): { periods: Period[]; days: DayLog[] } {
  const rand = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = <T,>(xs: T[]) => xs[int(0, xs.length - 1)];

  const starts: ISODate[] = [];
  let s = addDays(todayISO, -11);
  for (;;) {
    starts.unshift(s);
    if (addDays(s, 1450) <= todayISO) break;
    s = addDays(s, -int(27, 31));
  }

  const stamp = (d: ISODate) => `${d}T08:00:00.000Z`;
  const periods: Period[] = [];
  const days: DayLog[] = [];
  starts.forEach((start, i) => {
    const len = int(4, 6);
    const end = addDays(start, len - 1);
    periods.push({ id: `demo-p${i}`, start, end, source: 'tap', note: '', created_at: stamp(start), updated_at: stamp(end), deleted: false });
    for (let k = 0; k < len; k++) {
      const date = addDays(start, k);
      const symptoms = k < 3 && rand() < 0.6 ? [pick(PERIOD_SYMPTOMS)] : [];
      days.push({ date, flow: FLOW_BY_DAY[k], symptoms, mood: rand() < 0.5 ? pick(MOODS) : null, note: '', updated_at: stamp(date), deleted: false });
    }
    for (let k = 1; k <= 3 && i > 0; k++) {
      if (rand() < 0.5) {
        const date = addDays(start, -k);
        days.push({ date, flow: null, symptoms: [pick(PMS_SYMPTOMS)], mood: rand() < 0.5 ? pick(['meh', 'low'] as Mood[]) : null, note: '', updated_at: stamp(date), deleted: false });
      }
    }
  });
  return { periods, days };
}
