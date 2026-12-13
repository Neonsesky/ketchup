import { useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { diffDays } from 'src/core/dates';
import type { Period } from 'src/core/types';
import { removePeriod, todayISO, updatePeriod } from 'src/data/store';
import { IconChevronRight } from 'src/ui/icons';
import { fmtRange, overlapsOther } from './helpers';
import { showToast } from 'src/app/toast';
const LOC = COPY.calendar.ui;

const sorted = (periods: Period[]) => [...periods].sort((a, b) => b.start.localeCompare(a.start));

/** Tappable rows: one tap opens the edit sheet (dates + delete live there). */
export function PeriodRows({ rows, onEdit, sheet = false }: { rows: Period[]; onEdit: (p: Period) => void; sheet?: boolean }) {
  const today = todayISO.value;
  return (
    <ul class={`cal-list__ul${sheet ? ' cal-list__ul--sheet' : ''}`}>
      {rows.map((p) => {
        const range = fmtRange(p.start, p.end, today);
        const len = diffDays(p.start, p.end ?? (today > p.start ? today : p.start)) + 1;
        return (
          <li key={p.id}>
            <button type="button" class="cal-prow" aria-label={`${COPY.calendar.editPeriod}, ${range}`} onClick={() => onEdit(p)}>
              <span class="cal-prow__main">
                <span class="cal-prow__range">{range}</span>
                <span class="cal-prow__len">{p.end === null ? `${LOC.dayN(len)} · ${LOC.nowGoing}` : LOC.periodLength(len)}</span>
              </span>
              <IconChevronRight size={20} class="cal-prow__chev" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PeriodsList({ periods, onEdit, onAll }: { periods: Period[]; onEdit: (p: Period) => void; onAll: () => void }) {
  const all = sorted(periods);
  return (
    <section class="cal-list" aria-labelledby="cal-periods-h">
      <h2 id="cal-periods-h" class="cal-list__title">{LOC.periodsTitle}</h2>
      {all.length === 0 ? (
        <p class="cal-hint">{LOC.noPeriods}</p>
      ) : (
        <>
          <PeriodRows rows={all.slice(0, 3)} onEdit={onEdit} />
          {all.length > 3 && <button type="button" class="btn btn--quiet cal-more" onClick={onAll}>{COPY.calendar.seeAll(all.length)}</button>}
        </>
      )}
    </section>
  );
}

export function AllPeriodsBody({ periods, onEdit }: { periods: Period[]; onEdit: (p: Period) => void }) {
  return <PeriodRows rows={sorted(periods)} onEdit={onEdit} sheet />;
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
    const t = await updatePeriod({ ...period, start, end: e });
    navigator.vibrate?.(10);
    onDone();
    showToast(COPY.toast.periodUpdated, { undo: t });
  }

  return (
    <div class="cal-daysheet">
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
          onClick={async () => { const t = await removePeriod(period.id); onDone(); showToast(COPY.toast.periodDeleted, { undo: t }); }}
        >
          {COPY.calendar.deletePeriod}
        </button>
        <button type="button" class="btn" onClick={save}>{COPY.common.save}</button>
      </div>
    </div>
  );
}
