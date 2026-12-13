/** W5: Ketchup learning her. Editorial blocks: how well it knows her, what it has noticed, her cycle at a glance. */
import { useMemo } from 'preact/hooks';
import { COPY } from 'src/brand';
import { doneCycles } from 'src/core/cycles';
import { backtest, findPatterns, glance, loggingStats, milestone, periodTrend, yearlyAverages, type Insight } from 'src/core/learn';
import { days, periods, settings, todayISO } from 'src/data/store';
import { sector } from 'src/ui/CycleDial';
import { Icon } from 'src/ui/icons';
import './learning.css';
const L = COPY.learn;

const fmt1 = (n: number) => (Math.round(n * 10) / 10).toString();

function useData() {
  const ps = periods.value, ds = days.value, today = todayISO.value, s = settings.value;
  return useMemo(() => ({
    cycles: doneCycles(ps, today),
    bt: backtest(ps, s, today),
    ins: findPatterns(ps, ds, today),
    gl: glance(ps, ds, today),
    years: yearlyAverages(ps, today),
    pt: periodTrend(ps, today),
    log: loggingStats(ds, today),
  }), [ps, ds, today, s.typicalCycleLength, s.typicalPeriodLength]);
}

/* ---------- tiny cycle strip: where in the cycle ---------- */
export function CycleStrip({ len, from, to, label }: { len: number; from: number; to: number; label: string }) {
  const W = 200, H = 10, u = W / len;
  return (
    <svg class="lrn-strip" viewBox={`0 0 ${W} ${H + 12}`} role="img" aria-label={label}>
      <rect x="0" y="0" width={W} height={H} rx="5" class="lrn-strip__track" />
      <rect x={(from - 1) * u} y="0" width={Math.max(u * (to - from + 1), 8)} height={H} rx="5" class="lrn-strip__on" />
      <text x="0" y={H + 10} class="lrn-strip__t">{L.stripStart}</text>
      <text x={W} y={H + 10} text-anchor="end" class="lrn-strip__t">{L.stripEnd}</text>
    </svg>
  );
}

/* ---------- how well it knows her + accuracy ---------- */
function Spark({ vals }: { vals: number[] }) {
  const W = 160, H = 40, pad = 4;
  const max = Math.max(3, ...vals);
  const x = (i: number) => pad + (vals.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (vals.length - 1));
  const y = (v: number) => H - pad - (v / max) * (H - 2 * pad);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg class="lrn-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={L.sparkLabel(vals.map(fmt1).join(', '))}>
      <line x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} class="lrn-spark__base" />
      <polyline points={pts} class="lrn-spark__line" />
      <circle cx={x(vals.length - 1)} cy={y(vals[vals.length - 1])} r="3.5" class="lrn-spark__dot" />
    </svg>
  );
}

export function Learning() {
  const { cycles, bt } = useData();
  const m = milestone(cycles.length);
  const copy = L.milestone[m.key];
  const spark = bt.guesses.slice(-12).map((g) => g.error);
  return (
    <section class="ins-sec lrn" aria-labelledby="lrn-h">
      <div class="ins-sec-head"><h2 id="lrn-h">{L.learningTitle}</h2></div>
      <p class="lrn-stage display">{copy.name}</p>
      <div class="lrn-meter" role="progressbar" aria-valuemin={0} aria-valuemax={12} aria-valuenow={Math.min(12, cycles.length)} aria-label={copy.name}>
        <span style={{ width: `${Math.round(m.progress * 100)}%` }} />
      </div>
      <p class="lrn-body">{copy.body}{m.toNext !== null && m.nextKey && <> {L.toNext(m.toNext, L.milestone[m.nextKey].name)}.</>}</p>

      <h3 class="lrn-h3">{L.accuracyTitle}</h3>
      {bt.recentMean === null ? (
        <p class="ins-none">{L.accuracyLocked}</p>
      ) : (
        <div class="lrn-acc">
          <div>
            <p class="lrn-body">{Math.round(bt.recentMean * 10) === 0 ? L.accuracyZero(bt.recent.length) : L.accuracyLine(bt.recent.length, fmt1(bt.recentMean))}</p>
            {bt.trend && <p class="lrn-note">{bt.trend === 'better' ? L.accuracyTrendBetter : bt.trend === 'worse' ? L.accuracyTrendWorse : L.accuracyTrendSteady}</p>}
          </div>
          {spark.length >= 2 && <Spark vals={spark} />}
        </div>
      )}
    </section>
  );
}

/* ---------- patterns ---------- */
function PatternCard({ i }: { i: Insight }) {
  return (
    <li class="lrn-card">
      <span class="lrn-card__icon">{i.kind === 'symptom' ? <Icon name={i.symptom!} size={22} /> : <Icon name={i.mood === 'high' ? 'great' : 'low'} size={22} />}</span>
      <div class="lrn-card__text">
        <p class="lrn-card__line">{i.text}</p>
        <p class="lrn-note">{L.seenIn(i.cycles, i.of)}</p>
        <CycleStrip {...i.strip} label={L.stripLabel(i.text)} />
      </div>
    </li>
  );
}

export function Patterns() {
  const { cycles, ins } = useData();
  const need = Math.max(0, 3 - cycles.length);
  return (
    <section class="ins-sec" aria-labelledby="lrn-pat">
      <div class="ins-sec-head">
        <h2 id="lrn-pat">{L.patternsTitle}</h2>
        {ins.length > 0 && <p class="ins-range">{L.patternsSub(Math.min(12, cycles.length))}</p>}
      </div>
      {ins.length > 0 ? (
        <ul class="lrn-cards">{ins.map((i) => <PatternCard key={i.id} i={i} />)}</ul>
      ) : need > 0 ? (
        <p class="ins-none">{L.patternsLocked(need)}</p>
      ) : (
        <p class="ins-none">{days.value.length === 0 ? L.patternsNeedLogs : L.patternsNone}</p>
      )}
    </section>
  );
}

/* ---------- cycle at a glance (radial) ---------- */
export function Glance() {
  const { gl } = useData();
  const s = settings.value;
  void s;
  if (!gl) {
    return (
      <section class="ins-sec" aria-labelledby="lrn-gl">
        <div class="ins-sec-head"><h2 id="lrn-gl">{L.glanceTitle}</h2></div>
        <p class="ins-none">{L.glanceLocked}</p>
      </section>
    );
  }
  const step = 360 / gl.len, gap = Math.min(2.4, step * 0.22);
  const topText = gl.top.length ? `${L.glanceBusy}: ${gl.top.map((t) => `${COPY.learn.verb[t.symptom]} ${t.from === t.to ? 'on day ' + t.from : 'around days ' + t.from + '\u2013' + t.to}`).join('; ')}.` : '';
  return (
    <section class="ins-sec" aria-labelledby="lrn-gl">
      <div class="ins-sec-head">
        <h2 id="lrn-gl">{L.glanceTitle}</h2>
        <p class="ins-range">{L.glanceSub}</p>
      </div>
      <div class="lrn-glance">
        <svg class="lrn-ring" viewBox="0 0 300 300" role="img" aria-label={L.glanceLabel(gl.len, topText)}>
          {Array.from({ length: gl.len }, (_, i) => {
            const a0 = i * step + gap / 2, a1 = (i + 1) * step - gap / 2;
            const isP = gl.periodLen !== null && i < gl.periodLen;
            const hot = gl.intensity[i];
            return (
              <g key={i}>
                <path d={sector(a0, a1, 1.5)} class={isP ? 'lrn-ring__p' : 'lrn-ring__d'} />
                {hot > 0 && <path d={sector(a0, a1, 1.5)} class="lrn-ring__hot" style={{ opacity: Math.min(1, 0.25 + hot) }} />}
              </g>
            );
          })}
        </svg>
        <div class="lrn-glance__c"><span class="display lrn-glance__n">{gl.len}</span><span class="lrn-note">{L.glanceCentre(gl.len).replace(/^\d+-/, '')}</span></div>
      </div>
      <ul class="lrn-key">
        {gl.periodLen !== null && <li><i class="lrn-sw lrn-sw--p" />{COPY.calendar.legendPeriod}</li>}
        <li><i class="lrn-sw lrn-sw--hot" />{L.glanceBusy}</li>
      </ul>
      {gl.top.length > 0 && (
        <ul class="lrn-hot">
          {gl.top.map((t) => (
            <li key={t.symptom}><Icon name={t.symptom} size={18} /><span>{COPY.symptom[t.symptom]}</span><span class="lrn-note">{t.from === t.to ? `day ${t.from}` : `days ${t.from}\u2013${t.to}`}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- long view: years, extremes, period length, showing up ---------- */
function YearLine({ rows }: { rows: { year: number; avg: number }[] }) {
  const W = 320, H = 110, pl = 30, pr = 14, pt = 14, pb = 24;
  const lo = Math.min(...rows.map((r) => r.avg)) - 1, hi = Math.max(...rows.map((r) => r.avg)) + 1;
  const x = (i: number) => pl + (i * (W - pl - pr)) / (rows.length - 1);
  const y = (v: number) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  return (
    <svg class="lrn-years" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={L.trendLabel(rows.map((r) => `${r.year} ${fmt1(r.avg)}`).join(', '))}>
      <polyline points={rows.map((r, i) => `${x(i).toFixed(1)},${y(r.avg).toFixed(1)}`).join(' ')} class="lrn-spark__line" />
      {rows.map((r, i) => (
        <g key={r.year}>
          <circle cx={x(i)} cy={y(r.avg)} r="4" class="lrn-spark__dot" />
          <text x={x(i)} y={y(r.avg) - 9} text-anchor="middle" class="lrn-svg-t lrn-svg-t--n">{fmt1(r.avg)}</text>
          <text x={x(i)} y={H - 6} text-anchor="middle" class="lrn-svg-t">{r.year}</text>
        </g>
      ))}
    </svg>
  );
}

export function LongView() {
  const { cycles, years, pt, log } = useData();
  const lens = cycles.map((c) => c.length);
  const rows = years.filter((y) => y.n >= 2);
  const d = rows.length >= 2 ? rows[rows.length - 1].avg - rows[0].avg : 0;
  return (
    <>
      <section class="ins-sec" aria-labelledby="lrn-yr">
        <div class="ins-sec-head">
          <h2 id="lrn-yr">{L.trendTitle}</h2>
          {rows.length >= 2 && <p class="ins-range">{L.trendSub}</p>}
        </div>
        {rows.length >= 2 ? (
          <>
            <YearLine rows={rows} />
            <p class="lrn-body">{Math.abs(d) < 1 ? L.trendSame : d > 0 ? L.trendUp(fmt1(Math.abs(d))) : L.trendDown(fmt1(Math.abs(d)))}{lens.length ? ` ${L.extremes(Math.min(...lens), Math.max(...lens))}` : ''}</p>
          </>
        ) : (
          <p class="ins-none">{L.trendLocked}</p>
        )}
        {pt && (
          <p class="lrn-body"><strong>{L.periodTrendTitle}.</strong> {Math.abs(pt.delta) < 0.5 ? L.periodTrendSame : pt.delta > 0 ? L.periodTrendLonger(fmt1(pt.delta)) : L.periodTrendShorter(fmt1(Math.abs(pt.delta)))}</p>
        )}
      </section>
      <section class="ins-sec" aria-labelledby="lrn-log">
        <div class="ins-sec-head"><h2 id="lrn-log">{L.loggingTitle}</h2></div>
        <p class="lrn-body">{log.last30 === 0 ? L.loggingNone : L.loggingLine(log.last30)}{log.streak >= 3 ? ` ${L.loggingStreak(log.streak)}` : ''}</p>
        <p class="lrn-note">{L.loggingKind}</p>
      </section>
    </>
  );
}
