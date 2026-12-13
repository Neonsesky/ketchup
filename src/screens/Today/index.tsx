import type { JSX } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { BRAND, COPY } from 'src/brand';
import { staleOpenPeriod } from 'src/core/predict';
import { addDays, diffDays, fmtLong, fmtShort, parts } from 'src/core/dates';
import type { ISODate } from 'src/core/types';
import { days, logEnd, periods, pending, prediction, settings, syncNow, syncState, todayISO } from 'src/data/store';
import { go } from 'src/app/router';
import { haptic, showToast } from 'src/app/toast';
import { CycleDial } from 'src/ui/CycleDial';
import { IconCheck, IconDrop } from 'src/ui/icons';
import { Aubergine } from 'src/ui/Aubergine';
import { lowRisk as calcLowRisk } from 'src/core/lowrisk';
import { findPatterns, forYou as calcForYou } from 'src/core/learn';
import { Greeting } from 'src/eggs/Greeting';
import { EggMark } from 'src/eggs/EggMark';
import { DialEgg } from 'src/eggs/DialEgg';
import { LogSheet, type LogMode } from './LogSheet';
import { QuickLog } from './QuickLog';
import './Today.css';
const T = COPY.today.ui;

let dialDrawn = false; // the draw-on plays once per page load, not on every tab switch

const range = (a: ISODate, b: ISODate) => {
  if (a === b) return fmtShort(a);
  const pa = parts(a), pb = parts(b);
  return pa.m === pb.m ? `${fmtShort(a)}–${pb.d}` : `${fmtShort(a)} – ${fmtShort(b)}`;
};

function SyncChip() {
  const url = settings.value.syncUrl;
  const st = syncState.value;
  const key = !url ? 'off' : st;
  const long = !url ? COPY.sync.notConfigured : st === 'idle' && pending.value > 0 ? COPY.sync.pending(pending.value) : COPY.sync[st];
  return (
    <button class={`sync sync--${key}`} aria-label={`${COPY.a11y.syncStatus}: ${long}`} title={long}
      onClick={() => (url ? void syncNow() : go('settings'))}>
      <span class="sync__pill"><span class="sync__dot" />{T.syncShort[key]}</span>
    </button>
  );
}

export default function Today() {
  const p = prediction.value;
  const s = settings.value;
  const today = todayISO.value;
  const list = periods.value;
  const last = list[list.length - 1] ?? null;
  const open = p.currentPeriod;

  const animate = useRef(!dialDrawn).current;
  dialDrawn = true;
  const [sheet, setSheet] = useState<LogMode | null>(null);
  const [lastMode, setLastMode] = useState<LogMode>('start');
  const show = (m: LogMode) => { haptic(); setLastMode(m); setSheet(m); };

  const empty = !last || p.cycleDay === null;
  const cycleLen = Math.round(p.avgCycle ?? s.typicalCycleLength);
  const periodLen = Math.round(p.avgPeriod ?? s.typicalPeriodLength);
  const hour = new Date().getHours();
  const stale = staleOpenPeriod(list, periodLen, today);
  const staleEnd = stale ? addDays(stale.start, periodLen - 1) : null;
  const endStale = async () => {
    if (!stale || !staleEnd) return;
    haptic();
    const t = await logEnd(staleEnd);
    showToast(COPY.toast.endedOn(fmtShort(staleEnd)), { undo: t });
  };

  // centre copy
  const daysToNext = p.nextStart ? diffDays(today, p.nextStart) : null;
  let big: number | null = null, line = '', sub = '';
  if (!empty) {
    if (open && p.periodDay) { big = p.periodDay; line = T.ofYourPeriod; sub = T.periodLasts(periodLen); }
    else {
      big = p.cycleDay;
      if (p.lateBy > 0) line = COPY.late.title(p.lateBy);
      else if (daysToNext !== null) {
        line = last?.end === today ? T.lastDay : COPY.today.nextIn(daysToNext);
        if (last?.end === today) sub = COPY.today.nextIn(daysToNext);
        else if (p.windowStart && p.windowEnd) sub = range(p.windowStart, p.windowEnd);
      }
    }
  }
  const fertileLine = (() => {
    if (!s.showFertile || empty || open || !p.fertileStart || !p.fertileEnd) return null;
    if (today >= p.fertileStart && today <= p.fertileEnd) return COPY.today.fertileNow;
    const n = diffDays(today, p.fertileStart);
    return n > 0 && n <= 10 ? COPY.today.fertileSoon(n) : null;
  })();

  const low = calcLowRisk(list, s, p, today);
  const lowLine = (() => {
    if (empty || open) return null;
    if (low.status === 'locked') return <>{COPY.lowRisk.unlock(low.have, low.need)}</>;
    if (low.status !== 'ready') return null;
    const egg = <><span class="visually-hidden">{COPY.lowRisk.spoken}</span><Aubergine /></>;
    if (low.today) return <>{COPY.lowRisk.todayLead}{egg}{COPY.lowRisk.todayTail}</>;
    return low.nextDay ? <>{egg}{COPY.lowRisk.nextTail(fmtShort(low.nextDay))}</> : null;
  })();
  const [moreCards, setMoreCards] = useState(false);
  const dayRows = days.value;
  const card = useMemo(() => {
    if (empty || p.cycleDay === null) return null;
    const ins = findPatterns(list, dayRows, today);
    return calcForYou(ins, { today, cycleDay: p.cycleDay, daysToNext, avgCycle: cycleLen, avgPeriod: periodLen, inPeriod: !!open });
  }, [list, dayRows, today, empty, p.cycleDay, daysToNext, cycleLen, periodLen, open]);

  const cards: { key: string; node: JSX.Element }[] = [];
  if (stale && staleEnd) cards.push({ key: 'stale', node: (
    <section key="stale" class="scard scard--late late" aria-live="polite">
      <h2 class="scard__title">{COPY.stale.title}</h2>
      <p class="scard__body">{COPY.stale.body(fmtShort(stale.start))}</p>
      <div class="scard__actions">
        <button class="btn btn--secondary" onClick={() => void endStale()}>{COPY.stale.endedAround(fmtShort(staleEnd))}</button>
        <button class="btn btn--quiet" onClick={() => show('end')}>{COPY.stale.pickEnd}</button>
      </div>
    </section>) });
  if (!open && !stale && p.lateBy > 0 && !empty) cards.push({ key: 'late', node: (
    <section key="late" class="scard scard--late late" aria-live="polite">
      <h2 class="scard__title">{COPY.late.title(p.lateBy)}</h2>
      <p class="scard__body">{p.lateBy >= 14 ? COPY.late.bodyLong : COPY.late.body}</p>
      <div class="scard__actions"><button class="btn btn--secondary" onClick={() => show('start')}>{COPY.late.started}</button></div>
    </section>) });
  if (fertileLine) cards.push({ key: 'fertile', node: (
    <section key="fertile" class="scard">
      <p class="scard__title">{fertileLine}</p>
      <p class="scard__body">{COPY.today.fertileDisclaimer}</p>
    </section>) });
  if (lowLine) cards.push({ key: 'low', node: (
    <section key="low" class="scard">
      <p class="scard__title">{lowLine}</p>
      {low.status === 'ready' && <p class="scard__body">{COPY.lowRisk.honest}</p>}
    </section>) });
  if (card) cards.push({ key: 'foryou', node: (
    <section key="foryou" class="scard foryou" aria-labelledby="foryou-h">
      <p class="foryou__eyebrow">{COPY.learn.forYou}</p>
      <h2 id="foryou-h" class="foryou__title">{card.title}</h2>
      <p class="foryou__body">{card.body}</p>
      <p class="scard__body">{COPY.learn.phase[card.phase].line}</p>
    </section>) });

  const ariaDial = COPY.a11y.cycleDial(empty ? null : p.cycleDay, p.nextStart ? fmtShort(p.nextStart) : null);

  return (
    <div class="today">
      <header class="today__head">
        <div class="today__meta">
          <div class="today__lead"><EggMark size={28} /><p class="today__date">{fmtLong(today)}</p></div>
          <SyncChip />
        </div>
        <Greeting today={today} text={T.hi(T.greeting(hour), BRAND.nickname)} />
      </header>

      <section class="today__hero" aria-label={COPY.nav.today}>
        <DialEgg>
        <CycleDial
          today={today}
          cycleDay={empty ? null : p.cycleDay}
          cycleLength={cycleLen}
          periodStart={open?.start ?? last?.start ?? null}
          periodEnd={open ? null : last ? (last.end ?? addDays(last.start, periodLen - 1)) : null}
          periodLength={periodLen}
          windowStart={p.windowStart}
          windowEnd={p.windowEnd}
          fertileStart={p.fertileStart}
          fertileEnd={p.fertileEnd}
          showFertile={s.showFertile}
          animate={animate}
          label={ariaDial}
        >
          {empty ? (
            <>
              <span class="dial-c__drop"><IconDrop size={36} /></span>
              <span class="dial-c__line dial-c__line--strong">{T.emptyTitle}</span>
              <span class="dial-c__sub">{T.emptyLine}</span>
            </>
          ) : (
            <>
              <span class="dial-c__day">{T.dayWord}</span>
              <span class="dial-c__num display" aria-hidden="true">{big}</span>
              <span class="visually-hidden">{T.dayWord} {big}</span>
              <span class={`dial-c__line${p.lateBy > 0 && !open ? ' dial-c__line--late' : ''}`}>{line}</span>
              {sub && <span class="dial-c__sub">{sub}</span>}
            </>
          )}
        </CycleDial>
        </DialEgg>

        {empty && <p class="today__hint">{COPY.today.noData}</p>}
        {!empty && !open && p.confidence !== 'ok' && <p class="today__hint">{p.confidence === 'none' ? COPY.today.firstGuess : COPY.today.lowConfidence}</p>}
      </section>

      {cards.length > 0 && (
        <div class="today__cards">
          {(moreCards ? cards : cards.slice(0, 2)).map((c) => c.node)}
          {cards.length > 2 && (
            <button type="button" class="btn btn--quiet today__more" aria-expanded={moreCards} onClick={() => setMoreCards(!moreCards)}>
              {moreCards ? COPY.today.lessCards : COPY.today.moreCards(cards.length - 2)}
            </button>
          )}
        </div>
      )}

      <button class="hero-btn" onClick={() => show(open ? 'end' : 'start')}>
        <span class="hero-btn__icon">{open ? <IconCheck size={28} /> : <IconDrop size={28} />}</span>
        <span class="hero-btn__text">
          <span class="hero-btn__main">{open ? COPY.today.endButton : COPY.today.startButton}</span>
          <span class="hero-btn__sub">{open ? COPY.today.endSub : COPY.today.startSub}</span>
        </span>
      </button>

      <QuickLog />

      <LogSheet mode={lastMode} open={sheet !== null} onClose={() => setSheet(null)} min={lastMode === 'end' ? (open ?? stale)?.start : null} />
    </div>
  );
}
