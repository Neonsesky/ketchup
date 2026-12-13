import { useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { diffDays, fmtShort } from 'src/core/dates';
import type { DayLog, ISODate, Period } from 'src/core/types';
import { batch, days, logStart, prediction, removeDay, saveDay, settings, todayISO, updatePeriod } from 'src/data/store';
import { showToast } from 'src/app/toast';
import { blankDay, DayEditor, sameDay } from 'src/ui/DayEditor';
import { inRange, periodOn, type Projection } from './helpers';
const LOC = COPY.calendar.ui;

interface Props { date: ISODate; periods: Period[]; proj: Projection; showFertile: boolean; lowRisk?: boolean; onDone: () => void }

export function DaySheetBody({ date, periods, proj, showFertile, lowRisk = false, onDone }: Props) {
  const today = todayISO.value;
  const existing = days.value.find((d) => d.date === date) ?? blankDay(date);
  const [draft, setDraft] = useState<DayLog>(existing);
  const dirty = !sameDay(draft, existing);
  const future = date > today;
  const p = periodOn(periods, date, today, prediction.value.avgPeriod ?? settings.value.typicalPeriodLength);
  const label = p
    ? LOC.periodDayN(diffDays(p.start, date) + 1)
    : inRange(proj.period, date) ? LOC.expected
    : showFertile && proj.ovulation.includes(date) ? LOC.ovulation
    : showFertile && inRange(proj.fertile, date) ? LOC.fertileWindow
    : lowRisk ? COPY.lowRisk.legend
    : date === today ? LOC.today : null;

  /** Run store actions (and the day edits) as ONE undoable step; the toast's Undo reverts exactly that step. */
  async function run(message: string, actions: Array<() => Promise<unknown>>, withDay = true) {
    const token = await batch(async () => {
      for (const a of actions) await a();
      if (withDay && dirty) await saveDay(draft);
    });
    navigator.vibrate?.(10);
    onDone();
    showToast(message, { undo: token });
  }

  const canStart = !future && !p;
  const canEnd = !future && !!p && p.end !== date;

  return (
    <div class="cal-daysheet">
      {label && <p class="cal-sheet__sub">{label}</p>}
      {lowRisk && label === COPY.lowRisk.legend && <p class="cal-honest cal-honest--sheet">{COPY.lowRisk.honest}</p>}

      {(canStart || canEnd || p) && (
        <div class="cal-actions">
          {canStart && (
            <button type="button" class="btn" onClick={() => run(COPY.toast.startedOn(fmtShort(date)), [() => logStart(date)])}>{LOC.startHere}</button>
          )}
          {canEnd && p && (
            <button type="button" class="btn" onClick={() => run(COPY.toast.endedOn(fmtShort(date)), [() => updatePeriod({ ...p, end: date })])}>{LOC.endHere}</button>
          )}
          {p && (
            <button
              type="button"
              class="btn btn--secondary"
              onClick={() => run(LOC.dayCleared, [() => removeDay(date)])}
            >
              {LOC.notPeriod}
            </button>
          )}
        </div>
      )}

      {future ? (
        <p class="cal-hint">{LOC.futureDay}</p>
      ) : (
        <>
          <DayEditor value={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
          <div class="cal-actions cal-actions--end">
            <button type="button" class="btn btn--quiet" onClick={onDone}>{COPY.common.cancel}</button>
            <button
              type="button"
              class="btn"
              disabled={!dirty}
              onClick={() => run(COPY.toast.daySaved, [() => saveDay(draft)], false)}
            >
              {LOC.saveDay}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
