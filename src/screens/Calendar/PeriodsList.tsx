import { useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { diffDays } from 'src/core/dates';
import type { Period } from 'src/core/types';
import { removePeriod, todayISO, updatePeriod } from 'src/data/store';
import { IconEdit, IconTrash } from 'src/ui/icons';
import { fmtRange, overlapsOther } from './helpers';
import { LOC } from './strings';
import { showToast } from './Toast';

export function PeriodsList({ periods, onEdit }: { periods: Period[]; onEdit: (p: Period) => void }) {
  const today = todayISO.value;
  const rows = [...periods].sort((a, b) => b.start.localeCompare(a.start)).slice(0, 12);
  return (
    <section class="cal-list" aria-labelledby="cal-periods-h">
      <h2 id="cal-periods-h" class="cal-list__title">{LOC.periodsTitle}</h2>
      {rows.length === 0 ? (
        <p class="cal-hint">{LOC.noPeriods}</p>
      ) : (
        <ul class="cal-list__ul">
          {rows.map((p) => {
            const range = fmtRange(p.start, p.end, today);
            const len = diffDays(p.start, p.end ?? (today > p.start ? today : p.start)) + 1;
            return (
              <li key={p.id} class="cal-prow">
                <div class="cal-prow__main">
                  <span class="cal-prow__range">{range}</span>
                  <span class="cal-prow__len">{p.end === null ? `${LOC.dayN(len)} · ${LOC.nowGoing}` : LOC.periodLength(len)}</span>
                </div>
                <button type="button" class="cal-icon-btn" aria-label={`${COPY.calendar.editPeriod}, ${range}`} onClick={() => onEdit(p)}><IconEdit size={20} /></button>
                <button
                  type="button"
                  class="cal-icon-btn"
                  aria-label={`${COPY.common.delete}, ${range}`}
                  onClick={async () => { await removePeriod(p.id); navigator.vibrate?.(10); showToast(COPY.toast.periodDeleted, 1); }}
                >
                  <IconTrash size={20} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function EditPeriodBody({ period, periods, onDone }: { period: Period; periods: Period[]; onDone: () => void }) {
  const today = todayISO.value;
  const [start, setStart] = useState(period.start);
  const [end, setEnd] = useState(period.end ?? '');
  const [going, setGoing] = useState(period.end === null);
  const [err, setErr] = useState('');

  async function save() {
    const e = going ? null : end;
    if (!start || (!going && !e)) return setErr(COPY.errors.badDate);
    if (start > today || (e && e > today)) return setErr(LOC.futureDate);
    if (e && e < start) return setErr(COPY.calendar.endBeforeStart);
    if (overlapsOther(periods, period.id, start, e, today)) return setErr(LOC.overlap);
    await updatePeriod({ ...period, start, end: e });
    navigator.vibrate?.(10);
    onDone();
    showToast(COPY.toast.periodUpdated, 1);
  }

  return (
    <div class="cal-daysheet">
      <h2 class="cal-sheet__title">{COPY.calendar.editPeriod}</h2>
      <div class="cal-fields">
        <label class="cal-field">
          <span>{LOC.firstDay}</span>
          <input type="date" value={start} max={today} onInput={(e) => { setStart((e.target as HTMLInputElement).value); setErr(''); }} />
        </label>
        <label class="cal-field">
          <span>{LOC.lastDay}</span>
          <input type="date" value={going ? '' : end} min={start} max={today} disabled={going} onInput={(e) => { setEnd((e.target as HTMLInputElement).value); setErr(''); }} />
        </label>
        <label class="cal-check">
          <input type="checkbox" checked={going} onChange={(e) => { setGoing((e.target as HTMLInputElement).checked); setErr(''); }} />
          <span>{LOC.stillGoing}</span>
        </label>
      </div>
      {err && <p class="cal-error" role="alert">{err}</p>}
      <div class="cal-actions cal-actions--end">
        <button
          type="button"
          class="btn btn--quiet cal-danger"
          onClick={async () => { await removePeriod(period.id); onDone(); showToast(COPY.toast.periodDeleted, 1); }}
        >
          {COPY.calendar.deletePeriod}
        </button>
        <button type="button" class="btn" onClick={save}>{COPY.common.save}</button>
      </div>
    </div>
  );
}
