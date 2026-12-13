import type { DayLog, ISODate, Period, Prediction, ReminderKinds, Settings } from 'src/core/types';
import { DEFAULT_SETTINGS } from 'src/core/defaults';
import type { LowRiskResult } from 'src/core/lowrisk';
import { findPatterns } from 'src/core/learn';

/** At most this many learned pain days per cycle go to the script. */
export const PAIN_DAYS_CAP = 4;

/** Cycle-day numbers (1 = first day of the period) where her own log says cramps tend to hit; capped, ascending. */
export function painDays(periods: Period[], days: DayLog[], todayISO: ISODate): number[] {
  const set = new Set<number>();
  for (const i of findPatterns(periods, days, todayISO)) {
    if (i.kind !== 'symptom' || i.symptom !== 'cramps') continue;
    for (let d = i.strip.from; d <= i.strip.to; d++) set.add(d);
  }
  return [...set].sort((a, b) => a - b).slice(0, PAIN_DAYS_CAP);
}

export type ReminderPayload = {
  nextStart: ISODate | null;
  windowStart: ISODate | null;
  windowEnd: ISODate | null;
  lateBy: number;
  remindersOn: boolean;
  periodOngoing: boolean;
  periodDay: number | null;
  openPeriodStart: ISODate | null;
  avgPeriod: number;
  /** Newest date she logged anything (day log, period start or end). */
  lastLogDate: ISODate | null;
  /** Start of the next run of 🍆 days; null when the setting is off or the calc isn't ready. */
  lowRiskStart: ISODate | null;
  reminderHour: number;
  reminderKinds: ReminderKinds;
  /** Start of her latest period (the cycle she is in); null with no periods. */
  cycleStart: ISODate | null;
  /** Cycle days (1 = period day 1) where her own log shows cramps; at most 4. The script adds period days 1 and 2 itself. */
  painDays: number[];
  /** Nirsh's number for the tap-to-text link; '' when not set. */
  partnerPhone: string;
}

/** What `calendar.sync` sends. The script keeps the latest copy so its 8am trigger can schedule without the app. */
export function buildReminderPayload(i: {
  periods: Period[]; days: DayLog[]; settings: Settings; prediction: Prediction; lowRisk: LowRiskResult; today: ISODate;
}): ReminderPayload {
  const { prediction: p, settings: s } = i;
  const logged: ISODate[] = [];
  for (const d of i.days) if (!d.deleted) logged.push(d.date);
  for (const pr of i.periods) {
    if (pr.deleted) continue;
    logged.push(pr.start);
    if (pr.end) logged.push(pr.end);
  }
  const latestStart = i.periods.filter((pr) => !pr.deleted && pr.start <= i.today).reduce<ISODate | null>((a, pr) => (a === null || pr.start > a ? pr.start : a), null);
  const hour = Number.isInteger(s.reminderHour) && s.reminderHour >= 0 && s.reminderHour <= 23 ? s.reminderHour : DEFAULT_SETTINGS.reminderHour;
  return {
    nextStart: p.nextStart, windowStart: p.windowStart, windowEnd: p.windowEnd, lateBy: p.lateBy, remindersOn: s.remindersOn,
    periodOngoing: !!p.currentPeriod,
    periodDay: p.periodDay,
    openPeriodStart: p.currentPeriod ? p.currentPeriod.start : null,
    avgPeriod: p.avgPeriod ?? s.typicalPeriodLength,
    lastLogDate: logged.length ? logged.reduce((a, b) => (b > a ? b : a)) : null,
    lowRiskStart: s.showLowRisk && i.lowRisk.status === 'ready' ? i.lowRisk.nextRunStart : null,
    reminderHour: hour,
    reminderKinds: { ...DEFAULT_SETTINGS.reminderKinds, ...(s.reminderKinds ?? {}) },
    cycleStart: latestStart,
    painDays: painDays(i.periods, i.days, i.today),
    partnerPhone: (s.partnerPhone ?? '').trim(),
  };
}
