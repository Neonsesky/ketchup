import type { DayLog, ISODate, Period, Prediction, ReminderKinds, Settings } from 'src/core/types';
import { DEFAULT_SETTINGS } from 'src/core/defaults';
import type { LowRiskResult } from 'src/core/lowrisk';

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
  };
}
