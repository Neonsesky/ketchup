import type { Period, Settings } from 'src/core/types';

let n = 0;
export function mk(start: string, end: string | null = null, extra: Partial<Period> = {}): Period {
  n++;
  return {
    id: `p${n}`, start, end, source: 'manual', note: '',
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted: false, ...extra,
  };
}
export const settings: Settings = {
  typicalPeriodLength: 5, typicalCycleLength: 28, showFertile: true, showLowRisk: true, theme: 'auto', remindersOn: false,
  reminderHour: 9, reminderKinds: { due: true, late: true, checkin: false, end: true, lowrisk: true, comfort: true },
  partnerPhone: '',
  onboarded: true, syncUrl: '', syncKey: '', lastSyncAt: null,
};
