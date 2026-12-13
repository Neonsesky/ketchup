import { describe, it, expect } from 'vitest';
import { buildReminderPayload } from 'src/data/reminders';
import { predict } from 'src/core/predict';
import { lowRisk } from 'src/core/lowrisk';
import { addDays } from 'src/core/dates';
import { mk, settings } from './helpers';
import type { DayLog } from 'src/core/types';

const today = '2026-06-15';
const on = { ...settings, remindersOn: true };
const day = (date: string): DayLog => ({ date, flow: 'light', symptoms: [], mood: null, note: '', updated_at: '', deleted: false });

/** Seven periods 28 days apart; the last starts `ago` days before today. */
function world(ago: number, over = {}, days: DayLog[] = [], len = 5) {
  const last = addDays(today, -ago);
  const starts = Array.from({ length: 7 }, (_, i) => addDays(last, -28 * (6 - i)));
  const periods = starts.map((s, i) => mk(s, i === 6 && ago < len ? null : addDays(s, len - 1)));
  const st = { ...on, ...over };
  const pred = predict(periods, st, today);
  const lr = lowRisk(periods, st, pred, today);
  return { payload: buildReminderPayload({ periods, days, settings: st, prediction: pred, lowRisk: lr, today }), pred, lr, last };
}

describe('buildReminderPayload', () => {
  it('keeps the original prediction fields', () => {
    const { payload, pred } = world(3);
    expect(payload).toMatchObject({ nextStart: pred.nextStart, windowStart: pred.windowStart, windowEnd: pred.windowEnd, lateBy: 0, remindersOn: true });
  });
  it('reports an ongoing period with its day, start and average length', () => {
    const { payload, last } = world(2); // started 2 days ago, still open (day 3)
    expect(payload).toMatchObject({ periodOngoing: true, periodDay: 3, openPeriodStart: last, avgPeriod: 5 });
  });
  it('reports no open period when the last one ended', () => {
    const { payload } = world(10);
    expect(payload).toMatchObject({ periodOngoing: false, periodDay: null, openPeriodStart: null });
  });
  it('lastLogDate is the newest day log or period start/end, ignoring deleted ones', () => {
    const logs = [day('2026-06-10'), { ...day('2026-06-14'), deleted: true }];
    expect(world(10, {}, logs).payload.lastLogDate).toBe('2026-06-10');
    expect(world(10).payload.lastLogDate).toBe(addDays(today, -10 + 4)); // the last period's end
    expect(world(2).payload.lastLogDate).toBe(addDays(today, -2)); // open: its start
    expect(buildReminderPayload({ periods: [], days: [], settings: on, prediction: predict([], on, today), lowRisk: lowRisk([], on, predict([], on, today), today), today }).lastLogDate).toBeNull();
  });
  it('lowRiskStart is the next run start when the setting is on and the calc is ready', () => {
    const { payload, lr } = world(3);
    expect(lr.status).toBe('ready');
    expect(payload.lowRiskStart).toBe(lr.nextRunStart);
    expect(payload.lowRiskStart).toBeTruthy();
  });
  it('lowRiskStart is null when 🍆 days are off, or locked', () => {
    expect(world(3, { showLowRisk: false }).payload.lowRiskStart).toBeNull();
  });
  it('sends the reminder hour and kinds, defaulting checkin off', () => {
    const { payload } = world(3);
    expect(payload.reminderHour).toBe(9);
    expect(payload.reminderKinds).toEqual({ due: true, late: true, checkin: false, end: true, lowrisk: true, comfort: true });
    const custom = world(3, { reminderHour: 20, reminderKinds: { due: false, late: true, checkin: true, end: false, lowrisk: false, comfort: false } }).payload;
    expect(custom.reminderHour).toBe(20);
    expect(custom.reminderKinds.checkin).toBe(true);
  });
});

describe('buildReminderPayload: comfort notes', () => {
  const cramp = (date: string): DayLog => ({ ...day(date), flow: null, symptoms: ['cramps'] });
  /** cramps on cycle days `cd` in each of the past cycles */
  const crampsOn = (cd: number[], ago: number) => {
    const last = addDays(today, -ago);
    const out: DayLog[] = [];
    for (let k = 0; k < 7; k++) for (const n of cd) out.push(cramp(addDays(last, -28 * k + n - 1)));
    return out;
  };

  it('sends cycleStart (latest period start) and no painDays without a pattern', () => {
    const { payload, last } = world(10);
    expect(payload.cycleStart).toBe(last);
    expect(payload.painDays).toEqual([]);
  });
  it('painDays are the cycle days where her own log shows cramps', () => {
    expect(world(10, {}, crampsOn([11, 12], 10)).payload.painDays).toEqual([11, 12]);
  });
  it('painDays also covers cramps on period days 1-2, as cycle-day numbers', () => {
    expect(world(10, {}, crampsOn([1, 2], 10)).payload.painDays).toEqual([1, 2]);
  });
  it('painDays are capped at 4 per cycle and sorted', () => {
    const p = world(10, {}, crampsOn([9, 10, 11, 12, 13, 14], 10)).payload;
    expect(p.painDays.length).toBeLessThanOrEqual(4);
    expect(p.painDays).toEqual([...p.painDays].sort((a, b) => a - b));
  });
  it('other symptoms do not count', () => {
    const logs = crampsOn([11], 10).map((d) => ({ ...d, symptoms: ['headache' as const] }));
    expect(world(10, {}, logs).payload.painDays).toEqual([]);
  });
  it('sends partnerPhone, trimmed, and comfort defaults to on', () => {
    expect(world(3, { partnerPhone: ' +971 50 123 4567 ' }).payload.partnerPhone).toBe('+971 50 123 4567');
    expect(world(3).payload.partnerPhone).toBe('');
    expect(world(3, { reminderKinds: { due: true, late: true, checkin: false, end: true, lowrisk: true } }).payload.reminderKinds.comfort).toBe(true);
  });
});
