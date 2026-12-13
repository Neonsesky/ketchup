import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './calendar.css';
import { COPY } from 'src/brand';
import { addDays, fmtLong, fmtShort, monthName, parts, fmtISO, diffDays } from 'src/core/dates';
import type { ISODate, Period } from 'src/core/types';
import { addPast, days, periods, prediction, settings, todayISO } from 'src/data/store';
import { IconChevronLeft, IconChevronRight, IconInfo, IconPlus } from 'src/ui/icons';
import { Aubergine } from 'src/ui/Aubergine';
import { lowRisk as calcLowRisk } from 'src/core/lowrisk';
import { DaySheetBody } from './DaySheet';
import { loggedRanges, projections, type Range } from './helpers';
import { MonthPane, type GridCtx } from './MonthGrid';
import { AllPeriodsBody, EditPeriodBody, PeriodsList } from './PeriodsList';
import { Sheet } from 'src/app/Sheet';
import { dismissToast, showToast } from 'src/app/toast';
const LOC = COPY.calendar.ui;

type SheetState = { kind: 'day'; date: ISODate } | { kind: 'key' } | { kind: 'all' } | { kind: 'edit'; period: Period } | { kind: 'confirm'; start: ISODate; end: ISODate };

const shiftMonth = (y: number, m: number, d: number) => {
  const t = y * 12 + m + d;
  return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 };
};
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Calendar() {
  const today = todayISO.value;
  const t = parts(today);
  const [view, setView] = useState({ y: t.y, m: t.m });
  const [focus, setFocus] = useState<ISODate>(today);
  const [pickA, setPickA] = useState<ISODate | null>(null);
  const [hover, setHover] = useState<ISODate | null>(null);
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const [anim, setAnim] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const wantFocus = useRef(false);

  const ps = periods.value;
  const sets = settings.value;
  const avgPeriod = prediction.value.avgPeriod ?? sets.typicalPeriodLength;
  const logged = useMemo(() => loggedRanges(ps, today, avgPeriod), [ps, today, avgPeriod]);
  const proj = useMemo(() => projections(prediction.value, sets, today), [prediction.value, sets, today]);
  const low = useMemo(() => calcLowRisk(ps, sets, prediction.value, today), [ps, sets, prediction.value, today]);
  const lowSet = useMemo(() => new Set(low.days), [low]);
  const logDates = useMemo(() => new Set(days.value.map((d) => d.date)), [days.value]);

  const pick: Range | null = picking && pickA ? (() => {
    const b = hover && hover <= today ? hover : pickA;
    return pickA <= b ? { start: pickA, end: b } : { start: b, end: pickA };
  })() : null;

  const ctx: GridCtx = {
    periods: ps, logged, proj, showFertile: sets.showFertile, lowRisk: lowSet, today, avgPeriod, logDates, pick, pickMode: picking, focus,
    onHover: (d) => picking && pickA && setHover(d),
    onTap: (d) => {
      setFocus(d);
      if (!picking) { openSheet({ kind: 'day', date: d }); return; }
      if (!pickA) { setPickA(d); setHover(null); return; }
      const [s, e] = pickA <= d ? [pickA, d] : [d, pickA];
      openSheet({ kind: 'confirm', start: s, end: e });
    },
  };

  function openSheet(s: SheetState) { dismissToast(); setSheet(s); setSheetOpen(true); }
  function closeSheet() { setSheetOpen(false); }
  function stopPicking() { setPicking(false); setPickA(null); setHover(null); }

  // ---- month navigation (animated: the track slides, then the month swaps with no transition)
  function go(delta: number) {
    const next = shiftMonth(view.y, view.m, delta);
    if (reduced() || !track.current) { setView(next); return; }
    setAnim(true);
    setDx(-delta * track.current.offsetWidth);
    window.setTimeout(() => {
      setAnim(false);
      setDx(0);
      setView(next);
    }, 280);
  }
  function jumpToday() {
    const delta = (t.y * 12 + t.m) - (view.y * 12 + view.m);
    if (delta === 0) return;
    if (Math.abs(delta) === 1) return go(delta);
    setView({ y: t.y, m: t.m });
  }

  const swipe = useRef<{ x0: number; y0: number; t0: number; id: number; on: boolean } | null>(null);
  const onDown = (e: PointerEvent) => {
    if (anim || e.pointerType === 'mouse') return;
    swipe.current = { x0: e.clientX, y0: e.clientY, t0: e.timeStamp, id: e.pointerId, on: false };
  };
  const onMove = (e: PointerEvent) => {
    const s = swipe.current;
    if (!s || e.pointerId !== s.id) return;
    const mx = e.clientX - s.x0, my = e.clientY - s.y0;
    if (!s.on) {
      if (Math.abs(mx) < 10 || Math.abs(mx) < Math.abs(my) * 1.4) return;
      s.on = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (!reduced()) setDx(mx);
  };
  const onUp = (e: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !s.on) return;
    const w = track.current?.offsetWidth ?? 320;
    const mx = e.clientX - s.x0;
    const v = Math.abs(mx) / Math.max(1, e.timeStamp - s.t0);
    if (Math.abs(mx) > w * 0.25 || (v > 0.4 && Math.abs(mx) > 30)) {
      go(mx < 0 ? 1 : -1);
    } else {
      setAnim(true);
      setDx(0);
      window.setTimeout(() => setAnim(false), 280);
    }
  };

  // ---- keyboard: arrows move focus between days, crossing month edges
  const onKey = (e: KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-date]');
    if (!el) return;
    const d = el.dataset.date!;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let nd: ISODate | null = null;
    if (e.key in step) nd = addDays(d, step[e.key]);
    else if (e.key === 'PageUp' || e.key === 'PageDown') {
      const n = shiftMonth(parts(d).y, parts(d).m, e.key === 'PageUp' ? -1 : 1);
      nd = fmtISO(n.y, n.m, 1);
    } else if (e.key === 'Home') nd = addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
    else if (e.key === 'End') nd = addDays(d, 6 - ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
    if (!nd) return;
    e.preventDefault();
    const p = parts(nd);
    wantFocus.current = true;
    setFocus(nd);
    if (p.y !== view.y || p.m !== view.m) setView({ y: p.y, m: p.m });
  };
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    track.current?.querySelector<HTMLElement>(`.cal-pane:not([inert]) [data-date="${focus}"]`)?.focus();
  }, [focus, view]);

  // keep the roving tab stop inside the visible month
  useEffect(() => {
    const p = parts(focus);
    if (p.y !== view.y || p.m !== view.m) {
      setFocus(view.y === t.y && view.m === t.m ? today : fmtISO(view.y, view.m, 1));
    }
  }, [view]);

  const prev = shiftMonth(view.y, view.m, -1);
  const next = shiftMonth(view.y, view.m, 1);
  const isCurrent = view.y === t.y && view.m === t.m;
  const pickTitle = !pickA ? LOC.pickFirst : LOC.pickLast;

  return (
    <main class="cal" aria-labelledby="cal-h">
      <header class="cal-head">
        <h1 id="cal-h" class="cal-title" aria-live="polite">
          <span class="cal-title__m">{monthName(view.m)}</span>
          <span class="cal-title__sub">
            <span class="cal-title__y">{view.y}</span>
            {!isCurrent && <button type="button" class="cal-today" onClick={jumpToday}>{COPY.calendar.goToday}</button>}
          </span>
        </h1>
        <div class="cal-nav">
          <button type="button" class="cal-icon-btn cal-icon-btn--round" aria-label={COPY.calendar.prevMonth} onClick={() => go(-1)}><IconChevronLeft size={22} /></button>
          <button type="button" class="cal-icon-btn cal-icon-btn--round" aria-label={COPY.calendar.nextMonth} onClick={() => go(1)}><IconChevronRight size={22} /></button>
        </div>
      </header>

      {picking && (
        <div class="cal-pickbar" role="status">
          <div>
            <strong>{LOC.pickBanner}</strong>
            <span>{pickTitle}</span>
          </div>
          <button type="button" class="btn btn--quiet" onClick={stopPicking}>{LOC.pickCancel}</button>
        </div>
      )}

      <section class="cal-month" aria-label={`${monthName(view.m)} ${view.y}`}>
        <div
          class="cal-viewport"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        >
          <div ref={track} class={`cal-track${anim ? ' is-anim' : ''}`} style={{ transform: `translate3d(${dx}px,0,0)` }}>
            <div class="cal-slot cal-slot--prev"><MonthPane y={prev.y} m={prev.m} ctx={ctx} active={false} /></div>
            <div class="cal-slot"><MonthPane y={view.y} m={view.m} ctx={ctx} active /></div>
            <div class="cal-slot cal-slot--next"><MonthPane y={next.y} m={next.m} ctx={ctx} active={false} /></div>
          </div>
        </div>
        <button type="button" class="cal-key" onClick={() => openSheet({ kind: 'key' })}>
          <IconInfo size={18} />{COPY.calendar.keyButton}
        </button>
      </section>

      {!picking && (
        <button type="button" class="btn btn--secondary cal-add" onClick={() => { setPicking(true); setPickA(null); }}>
          <IconPlus size={20} />{COPY.calendar.addPeriod}
        </button>
      )}

      <PeriodsList periods={ps} onEdit={(p) => openSheet({ kind: 'edit', period: p })} onAll={() => openSheet({ kind: 'all' })} />
      <div class="cal-spacer" />

      <Sheet open={sheetOpen} onClose={closeSheet} title={sheet?.kind === 'day' ? fmtLong(sheet.date) : sheet?.kind === 'key' ? COPY.calendar.keyTitle : sheet?.kind === 'all' ? COPY.calendar.allPeriods : sheet?.kind === 'edit' ? COPY.calendar.editPeriod : LOC.confirmTitle}>
        {sheet?.kind === 'day' && <DaySheetBody key={sheet.date} date={sheet.date} periods={ps} proj={proj} showFertile={sets.showFertile} lowRisk={lowSet.has(sheet.date) && !picking} onDone={closeSheet} />}
        {sheet?.kind === 'key' && (
          <div class="cal-daysheet">
            <ul class="cal-legend" aria-label={COPY.calendar.keyTitle}>
              <li><span class="cal-sw-cell"><i class="cal-sw cal-sw--period" /></span>{COPY.calendar.legendPeriod}</li>
              <li><span class="cal-sw-cell"><i class="cal-sw cal-sw--pred" /></span>{COPY.calendar.legendPredicted}</li>
              {sets.showFertile && <li><span class="cal-sw-cell"><i class="cal-sw cal-sw--fertile" /></span>{COPY.calendar.legendFertile}</li>}
              {low.status === 'ready' && <li><span class="cal-sw-cell"><Aubergine /></span>{COPY.lowRisk.legend}</li>}
              <li><span class="cal-sw-cell"><i class="cal-sw cal-sw--log" /></span>{COPY.calendar.legendLogged}</li>
              <li><span class="cal-sw-cell"><i class="cal-sw cal-sw--today" /></span>{COPY.calendar.legendToday}</li>
            </ul>
            {low.status === 'ready' && <p class="cal-honest cal-honest--sheet">{COPY.lowRisk.honest}</p>}
            {low.status === 'locked' && <p class="cal-honest cal-honest--sheet">{COPY.lowRisk.unlock(low.have, low.need)}</p>}
            {low.status === 'variable' && <p class="cal-honest cal-honest--sheet">{COPY.lowRisk.variable}</p>}
          </div>
        )}
        {sheet?.kind === 'all' && <AllPeriodsBody periods={ps} onEdit={(p) => openSheet({ kind: 'edit', period: p })} />}
        {sheet?.kind === 'edit' && <EditPeriodBody key={sheet.period.id} period={sheet.period} periods={ps} onDone={closeSheet} />}
        {sheet?.kind === 'confirm' && (
          <div class="cal-daysheet">
            <p class="cal-sheet__sub">{COPY.common.days(diffDays(sheet.start, sheet.end) + 1)}</p>
            <div class="cal-actions">
              <button
                type="button"
                class="btn"
                onClick={async () => {
                  const { start, end } = sheet;
                  const t = await addPast(start, end);
                  navigator.vibrate?.(10);
                  closeSheet();
                  stopPicking();
                  setView({ y: parts(start).y, m: parts(start).m });
                  showToast(COPY.toast.periodAdded, { undo: t });
                }}
              >
                {LOC.savePeriod(sheet.start === sheet.end ? fmtShort(sheet.start) : `${fmtShort(sheet.start)} – ${fmtShort(sheet.end)}`)}
              </button>
              <button type="button" class="btn btn--quiet" onClick={() => { closeSheet(); setPickA(null); }}>{COPY.common.cancel}</button>
            </div>
          </div>
        )}
      </Sheet>
    </main>
  );
}
