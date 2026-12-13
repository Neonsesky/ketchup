import { COPY } from 'src/brand';
import { addDays, monthMatrix, monthName, parts, weekday } from 'src/core/dates';
import type { ISODate } from 'src/core/types';
import { inRange, periodDayNumber, WEEKDAY_SHORT, WEEK_HEAD, WEEK_HEAD_LONG, type Projection, type Range } from './helpers';
import type { Period } from 'src/core/types';
import { IconWater } from 'src/ui/icons';
const LOC = COPY.calendar.ui;

export interface GridCtx {
  periods: Period[];
  logged: Range[];
  proj: Projection;
  showFertile: boolean;
  lowRisk: Set<ISODate>;
  today: ISODate;
  avgPeriod: number;
  logDates: Set<ISODate>;
  pick: Range | null; // live range in add-past mode
  pickMode: boolean;
  focus: ISODate;
  onTap: (d: ISODate) => void;
  onHover: (d: ISODate | null) => void;
}

type Kind = 'logged' | 'pick' | 'pred' | null;

function kindOf(c: GridCtx, d: ISODate): Kind {
  if (c.pick && c.pick.start <= d && d <= c.pick.end) return 'pick';
  if (inRange(c.logged, d)) return 'logged';
  if (!c.pickMode && inRange(c.proj.period, d)) return 'pred';
  return null;
}

/** Fertile days (when shown), period days and add-past mode take precedence over the water drop. */
function lowRiskShown(c: GridCtx, d: ISODate): boolean {
  if (c.pickMode || !c.lowRisk.has(d)) return false;
  if (c.showFertile && (inRange(c.proj.fertile, d) || c.proj.ovulation.includes(d))) return false;
  return !inRange(c.logged, d) && !inRange(c.proj.period, d);
}

export function dayLabel(c: GridCtx, d: ISODate): string {
  const p = parts(d);
  const extra: string[] = [];
  const n = periodDayNumber(c.periods, d, c.today, c.avgPeriod);
  if (n) extra.push(COPY.calendar.periodDay(n));
  else if (inRange(c.proj.period, d)) extra.push(COPY.calendar.predicted);
  if (c.showFertile && c.proj.ovulation.includes(d)) extra.push(COPY.calendar.ovulation);
  else if (c.showFertile && inRange(c.proj.fertile, d)) extra.push(COPY.calendar.fertile);
  if (lowRiskShown(c, d)) extra.push(COPY.lowRisk.dayLabel);
  if (c.logDates.has(d)) extra.push(COPY.calendar.loggedDay);
  if (d === c.today) extra.push('today');
  return COPY.a11y.dayLabel(WEEKDAY_SHORT[weekday(d)], p.d, monthName(p.m), extra.join(', ') || undefined);
}

interface Props { y: number; m: number; ctx: GridCtx; active: boolean }

export function MonthPane({ y, m, ctx, active }: Props) {
  const weeks = monthMatrix(y, m, 1);
  const inert = active ? {} : { inert: true, 'aria-hidden': true };
  return (
    <div class="cal-pane" role="grid" aria-label={`${monthName(m)} ${y}`} {...inert}>
      <div class="cal-row cal-row--head" role="row">
        {WEEK_HEAD.map((h, i) => (
          <div key={i} class="cal-colhead" role="columnheader" aria-label={WEEK_HEAD_LONG[i]}>{h}</div>
        ))}
      </div>
      {weeks.map((week, wi) => (
        <div class="cal-row" role="row" key={wi}>
          {week.map((d, ci) => {
            const k = kindOf(ctx, d);
            const capL = k !== null && (ci === 0 || kindOf(ctx, addDays(d, -1)) !== k);
            const capR = k !== null && (ci === 6 || kindOf(ctx, addDays(d, 1)) !== k);
            const inMonth = parts(d).m === m;
            const fertile = ctx.showFertile && !ctx.pickMode && inRange(ctx.proj.fertile, d);
            const ovu = ctx.showFertile && !ctx.pickMode && ctx.proj.ovulation.includes(d);
            const future = ctx.pickMode && d > ctx.today;
            const cls = ['cal-cell', !inMonth && 'is-out', d === ctx.today && 'is-today', k && `is-${k}`].filter(Boolean).join(' ');
            return (
              <div role="gridcell" class="cal-gc" key={d} aria-selected={k === 'pick' ? true : undefined}>
                <button
                  type="button"
                  class={cls}
                  data-date={d}
                  tabIndex={active && d === ctx.focus ? 0 : -1}
                  aria-label={dayLabel(ctx, d)}
                  aria-disabled={future || undefined}
                  aria-current={d === ctx.today ? 'date' : undefined}
                  onClick={() => !future && ctx.onTap(d)}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && ctx.onHover(d)}
                >
                  {k && <span class={`cal-band cal-band--${k}${capL ? ' cap-l' : ''}${capR ? ' cap-r' : ''}`} aria-hidden="true" />}
                  {lowRiskShown(ctx, d) && <span class="cal-low" aria-hidden="true"><IconWater size={11} /></span>}
                  <span class="cal-num">{parts(d).d}</span>
                  <span class="cal-dots" aria-hidden="true">
                    {(fertile || ovu) && <i class={`cal-dot cal-dot--fertile${ovu ? ' is-ovu' : ''}`} />}
                    {ctx.logDates.has(d) && <i class="cal-dot cal-dot--log" />}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ))}
      <span class="visually-hidden">{LOC.showing(`${monthName(m)} ${y}`)}</span>
    </div>
  );
}
