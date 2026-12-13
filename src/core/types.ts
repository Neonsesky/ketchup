export type ISODate = string; // 'YYYY-MM-DD', local calendar date, never a Date object in storage
export type Flow = 'spotting' | 'light' | 'medium' | 'heavy';
export type Mood = 'great' | 'good' | 'meh' | 'low' | 'awful';
export type Symptom = 'cramps' | 'headache' | 'bloating' | 'tender' | 'acne' | 'tired' | 'cravings' | 'backache';
export interface Period {
  id: string;
  start: ISODate;
  end: ISODate | null;
  source: 'tap' | 'manual' | 'import';
  note: string;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}
export interface DayLog {
  date: ISODate;
  flow: Flow | null;
  symptoms: Symptom[];
  mood: Mood | null;
  note: string;
  updated_at: string;
  deleted: boolean;
}
/** Which reminder kinds are on. `due` also covers the "has it arrived?" nudge on the predicted day. */
export interface ReminderKinds { due: boolean; late: boolean; checkin: boolean; end: boolean; lowrisk: boolean; comfort: boolean }
export interface Settings {
  typicalPeriodLength: number;
  typicalCycleLength: number;
  showFertile: boolean;
  /** Calendar-method water drops on lower-risk days. On by default; per-device (not synced). */
  showLowRisk: boolean;
  theme: 'auto' | 'light' | 'dark';
  remindersOn: boolean;
  /** Hour of day (0-23) the reminder notification fires. Per-device; sent to the script with each calendar sync. */
  reminderHour: number;
  reminderKinds: ReminderKinds;
  /** Optional: Nirsh's phone number. Adds a tap-to-text link to the little notes. Synced as a setting. */
  partnerPhone: string;
  onboarded: boolean;
  syncUrl: string;
  syncKey: string;
  lastSyncAt: string | null;
}
export interface Prediction {
  cycleDay: number | null;
  currentPeriod: Period | null;
  periodDay: number | null;
  nextStart: ISODate | null;
  windowStart: ISODate | null;
  windowEnd: ISODate | null;
  lateBy: number;
  avgCycle: number | null;
  avgPeriod: number | null;
  variability: number | null;
  confidence: 'none' | 'low' | 'ok';
  fertileStart: ISODate | null;
  fertileEnd: ISODate | null;
  ovulation: ISODate | null;
  cycles: CycleStat[];
}
export interface CycleStat {
  start: ISODate;
  length: number | null;
  periodLength: number | null;
}
