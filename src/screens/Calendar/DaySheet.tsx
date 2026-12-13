import { useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { diffDays, fmtLong, fmtShort } from 'src/core/dates';
import type { DayLog, ISODate, Period } from 'src/core/types';
import { addPast, days, logStart, removePeriod, saveDay, todayISO, updatePeriod } from 'src/data/store';
import { blankDay, DayEditor, sameDay } from './DayEditor';
import { inRange, periodOn, planRemoveDay, type Projection } from './helpers';
import { LOC } from './strings';
import { showToast } from './Toast';

interface Props { date: ISODate; periods: Period[]; proj: Projection; showFertile: boolean; onDone: () => void }

export function DaySheetBody({ date, periods, proj, showFertile, onDone }: Props) {
  const today = todayISO.value;
  const existing = days.value.find((d) => d.date === date) ?? blankDay(date);
  const [draft, setDraft] = useState<DayLog>(existing);
  const dirty = !sameDay(draft, existing);
  const future = date > today;
  const p = periodOn(periods, date, today);
  const label = p
    ? LOC.periodDayN(diffDays(p.start, date) + 1)
    : inRange(proj.period, date) ? LOC.expected
    : showFertile && proj.ovulation.includes(date) ? LOC.ovulation
    : showFertile && inRange(proj.fertile, date) ? LOC.fertileWindow
    : date === today ? LOC.today : null;

  /** Run store actions, then close with one toast whose Undo rewinds every step. */
  async function run(message: string, actions: Array<() => Promise<unknown>>, withDay = true) {
    let steps = 0;
    for (const a of actions) { await a(); steps++; }
    if (withDay && dirty) { await saveDay(draft); steps++; }
    navigator.vibrate?.(10);
    onDone();
    showToast(message, steps);
  }

  const canStart = !future && !p;
  const canEnd = !future && !!p && p.end !== date;
  const steps = p ? planRemoveDay(periods, date, today) : [];

  return (
    <div class="cal-daysheet">
      <h2 class="cal-sheet__title">{fmtLong(date)}</h2>
      {label && <p class="cal-sheet__sub">{label}</p>}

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
              onClick={() =>
                run(LOC.dayCleared, steps.map((s) => () =>
                  s.kind === 'update' ? updatePeriod(s.period)
                  : s.kind === 'remove' ? removePeriod(s.id)
                  : s.kind === 'addPast' ? addPast(s.start, s.end)
                  : logStart(s.date)))
              }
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
          <DayEditor value={draft} onChange={setDraft} />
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
