import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  typicalPeriodLength: 5,
  typicalCycleLength: 28,
  showFertile: false,
  showLowRisk: true,
  theme: 'auto',
  remindersOn: false,
  reminderHour: 9,
  reminderKinds: { due: true, late: true, checkin: false, end: true, lowrisk: true, comfort: true },
  partnerPhone: '',
  onboarded: false,
  syncUrl: '',
  syncKey: '',
  lastSyncAt: null,
};

/** Settings that sync through the Sheet (the rest is per-device). */
export const SYNCED_SETTINGS = ['typicalPeriodLength', 'typicalCycleLength', 'showFertile', 'remindersOn', 'onboarded', 'partnerPhone'] as const;
