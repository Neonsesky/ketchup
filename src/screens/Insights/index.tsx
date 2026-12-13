import { useEffect, useRef, useState } from 'preact/hooks';
import { days, periods, prediction, todayISO } from 'src/data/store';
import { addDays, diffDays, fmtShort, monthName, parts } from 'src/core/dates';
import type { CycleStat, DayLog, Mood, Symptom } from 'src/core/types';
import { COPY } from 'src/brand';
import { Icon } from 'src/ui/icons';
import './insights.css';

/* TODO(brand.ts): move these strings into COPY.insights (see STATUS Requests). */
const T = {
  headline: (avg: number, word: string) => `Your cycles average ${avg} days and are ${word}.`,
  headlineEarly: 'Your first cycle is underway.',
  headlinePeriodOnly: (n: number) => `Your periods last about ${n} ${n === 1 ? 'day' : 'days'}.`,
  daysUnit: 'days',
  avgCycleSub: 'between periods',
  avgPeriodSub: 'of bleeding',
  swing: (sd: number) => `Give or take ${sd} ${sd === 1 ? 'day' : 'days'} from cycle to cycle.`,
  avgLine: (n: number) => `Avg ${n}`,
  moodTitle: 'How you have been feeling',
  moodNone: 'Log how you feel on Today and the mix shows up here.',
  windowNote: (n: number) => `Across the last ${n} ${n === 1 ? 'cycle' : 'cycles'}`,
  periodLenSub: 'Each dot is a day of bleeding.',
  inProgress: 'In progress',
  showAll: 'Show all',
  showLess: 'Show fewer',
  periodDays: (n: number) => `${n} d period`,
  emptyHint: 'Tap the big button on Today when your next one starts.',
  longest: 'Longest',
  shortest: 'Shortest',
  barsLabel: 'Cycle lengths in days',
};

const regWord = (sd: number) => (sd <= 1.5 ? 'very regular' : sd <= 3 ? 'fairly regular' : 'quite variable');

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const monthShort = (iso: string) => monthName(parts(iso).m).slice(0, 3);

/* ---------- cycle length bars ---------- */
function CycleBars({ cycles, avg }: { cycles: CycleStat[]; avg: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const H = 176, padT = 10, padB = 26, padL = 4, padR = 4;
  const vals = cycles.map((c) => c.length as number);
  const hi = Math.max(...vals, avg), lo = Math.min(...vals, avg);
  const top = Math.max(hi + 3, 32);
  const floor = Math.max(0, Math.min(lo - 8, 15));
  const ih = H - padT - padB;
  const y = (v: number) => padT + ih - ((v - floor) / (top - floor)) * ih;
  const n = cycles.length;
  const slot = w > 0 ? (w - padL - padR) / n : 0;
  const bw = Math.min(34, slot * 0.62);
  return (
    <div ref={ref} class="ins-chart">
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`${T.barsLabel}: ${vals.join(', ')}. Average ${avg}.`}>
          <line x1={padL} x2={w - padR} y1={H - padB} y2={H - padB} class="ins-axis" />
          {cycles.map((c, i) => {
            const v = c.length as number;
            const cx = padL + slot * i + slot / 2;
            const yy = y(v);
            const last = i === n - 1;
            return (
              <g key={c.start} class="ins-bar" style={{ '--i': i } as never}>
                <rect x={cx - bw / 2} y={yy} width={bw} height={H - padB - yy} rx={Math.min(8, bw / 3)} class={last ? 'ins-bar-fill is-last' : 'ins-bar-fill'} />
                <text x={cx} y={H - padB - 10} text-anchor="middle" class={last ? 'ins-val is-last' : 'ins-val'}>{v}</text>
                {(n <= 8 || (n - 1 - i) % 2 === 0) && <text x={cx} y={H - 8} text-anchor="middle" class="ins-tick">{monthShort(c.start)}</text>}
              </g>
            );
          })}
          <line x1={padL} x2={w - padR} y1={y(avg)} y2={y(avg)} class="ins-avg" />
        </svg>
      )}
    </div>
  );
}

/* ---------- period length dot ladder ---------- */
function PeriodDots({ rows, typical }: { rows: CycleStat[]; typical: number }) {
  const max = Math.max(7, ...rows.map((r) => r.periodLength ?? 0));
  return (
    <ul class="ins-dots" role="list">
      {rows.map((r) => {
        const len = r.periodLength as number;
        return (
          <li key={r.start} aria-label={`${fmtShort(r.start)}: ${COPY.insights.periodOf(len)}`}>
            <span class="ins-dots-date">{fmtShort(r.start)}</span>
            <span class="ins-dots-row" aria-hidden="true" style={{ '--max': max } as never}>
              {Array.from({ length: max }, (_, k) => (
                <i key={k} class={k < len ? 'on' : k < typical ? 'ghost' : ''} />
              ))}
            </span>
            <span class="ins-dots-n tabular">{len}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- symptoms + mood ---------- */
const SYMPTOMS: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];
const MOODS: Mood[] = ['great', 'good', 'meh', 'low', 'awful'];

function windowStart(allCycles: CycleStat[]): string | null {
  if (!allCycles.length) return null;
  return allCycles[Math.max(0, allCycles.length - 3)].start;
}

function SymptomBars({ counts }: { counts: [Symptom, number][] }) {
  const top = counts[0]?.[1] ?? 1;
  return (
    <ol class="ins-rank" role="list">
      {counts.map(([s, n], i) => (
        <li key={s}>
          <span class="ins-rank-icon"><Icon name={s} size={22} /></span>
          <span class="ins-rank-name">{COPY.symptom[s]}</span>
          <span class="ins-rank-n tabular">{n}<span class="visually-hidden"> days</span></span>
          <span class="ins-rank-track" aria-hidden="true">
            <span class={i === 0 ? 'ins-rank-fill is-top' : 'ins-rank-fill'} style={{ '--w': `${Math.max(6, (n / top) * 100)}%`, '--i': i } as never} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function MoodMix({ counts, total }: { counts: Record<Mood, number>; total: number }) {
  return (
    <div class="ins-mood">
      <div class="ins-mood-bar" role="img" aria-label={MOODS.map((m) => `${COPY.mood[m]} ${counts[m]}`).join(', ')}>
        {MOODS.filter((m) => counts[m] > 0).map((m) => (
          <span key={m} class={`ins-mood-seg m-${m}`} style={{ flexGrow: counts[m] }} />
        ))}
      </div>
      <ul class="ins-mood-legend" role="list">
        {MOODS.map((m) => (
          <li key={m} class={counts[m] === 0 ? 'is-zero' : ''}>
            <span class={`ins-mood-ico m-${m}`}><Icon name={m} size={22} /></span>
            <span class="ins-mood-name">{COPY.mood[m]}</span>
            <span class="ins-mood-pct tabular">{Math.round((counts[m] / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- history ---------- */
function History({ rows, today }: { rows: CycleStat[]; today: string }) {
  const [all, setAll] = useState(false);
  const rev = [...rows].reverse();
  const shown = all ? rev : rev.slice(0, 6);
  const maxLen = Math.max(35, ...rows.map((r) => r.length ?? 0));
  return (
    <>
      <ul class="ins-hist" role="list">
        {shown.map((r) => (
          <li key={r.start}>
            <div class="ins-hist-date">
              <span class="ins-hist-day">{fmtShort(r.start)}</span>
              <span class="ins-hist-year tabular">{parts(r.start).y}</span>
            </div>
            <div class="ins-hist-mid">
              {r.length !== null ? (
                <span class="ins-hist-track" aria-hidden="true"><span style={{ width: `${(r.length / maxLen) * 100}%` }} /></span>
              ) : (
                <span class="ins-hist-live">{T.inProgress} · {COPY.today.cycleDayN(diffDays(r.start, today) + 1)}</span>
              )}
              {r.periodLength !== null && <span class="ins-hist-sub">{COPY.insights.periodOf(r.periodLength)}</span>}
            </div>
            <div class="ins-hist-len">
              {r.length !== null ? (<><span class="display tabular">{r.length}</span><span class="ins-hist-unit">{T.daysUnit}</span></>) : <span class="ins-hist-unit">—</span>}
            </div>
          </li>
        ))}
      </ul>
      {rev.length > 6 && (
        <button type="button" class="btn btn--quiet ins-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? T.showLess : `${T.showAll} (${rev.length})`}
        </button>
      )}
    </>
  );
}

export default function Insights() {
  const p = prediction.value;
  const today = todayISO.value;
  const live = periods.value;
  const dayRows = days.value;
  const cycles = p.cycles;
  const completed = cycles.filter((c) => c.length !== null);

  if (live.length === 0) {
    return (
      <main class="ins ins--empty" aria-labelledby="ins-title">
        <h1 id="ins-title" class="ins-title">{COPY.insights.title}</h1>
        <div class="ins-empty">
          <svg class="ins-empty-art" viewBox="0 0 220 120" aria-hidden="true">
            <line x1="10" x2="210" y1="104" y2="104" class="ins-axis" />
            {[44, 62, 54, 72, 58].map((h, i) => (
              <rect key={i} x={22 + i * 38} y={104 - h} width="24" height={h} rx="8" class="ins-ghost-bar" style={{ '--i': i } as never} />
            ))}
            <line x1="10" x2="210" y1="56" y2="56" class="ins-avg" />
          </svg>
          <h2>{COPY.insights.emptyTitle}</h2>
          <p>{COPY.insights.emptyBody}</p>
          <p class="ins-empty-hint">{T.emptyHint}</p>
        </div>
      </main>
    );
  }

  const sd = p.variability;
  const hasCycles = completed.length > 0 && p.avgCycle !== null;
  const headline = hasCycles
    ? T.headline(p.avgCycle as number, sd === null ? 'taking shape' : regWord(sd))
    : p.avgPeriod
      ? T.headlinePeriodOnly(p.avgPeriod)
      : T.headlineEarly;

  const barCycles = completed.slice(-12);
  const periodRows = cycles.filter((c) => c.periodLength !== null).slice(-6);
  const lens = completed.map((c) => c.length as number);

  // symptoms + mood: from the start of the 3rd-latest cycle to today
  const from = windowStart(cycles) ?? addDays(today, -90);
  const inWin: DayLog[] = dayRows.filter((d) => d.date >= from && d.date <= today);
  const sc = new Map<Symptom, number>();
  const mc: Record<Mood, number> = { great: 0, good: 0, meh: 0, low: 0, awful: 0 };
  let moodTotal = 0;
  for (const d of inWin) {
    for (const s of d.symptoms) sc.set(s, (sc.get(s) ?? 0) + 1);
    if (d.mood) { mc[d.mood]++; moodTotal++; }
  }
  const symptomRank = SYMPTOMS.map((s) => [s, sc.get(s) ?? 0] as [Symptom, number]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const winCycles = Math.min(3, cycles.length);

  return (
    <main class="ins" aria-labelledby="ins-title">
      <h1 id="ins-title" class="ins-title">{COPY.insights.title}</h1>

      <section class="ins-hero" aria-label="Summary">
        <p class="ins-headline display">{headline}</p>
        {hasCycles && (
          <div class="ins-nums">
            <div class="ins-num">
              <span class="ins-big display tabular">{p.avgCycle}</span>
              <span class="ins-num-label">{T.daysUnit} {T.avgCycleSub}</span>
            </div>
            {p.avgPeriod !== null && (
              <div class="ins-num">
                <span class="ins-big display tabular">{p.avgPeriod}</span>
                <span class="ins-num-label">{T.daysUnit} {T.avgPeriodSub}</span>
              </div>
            )}
          </div>
        )}
        {hasCycles && sd !== null && (
          <p class="ins-swing"><strong>{COPY.insights.regularityValue(sd)}.</strong> {T.swing(Math.round(sd))}</p>
        )}
        <p class={`ins-conf ${p.confidence === 'low' ? 'is-low' : ''}`}>
          <Icon name="info" size={18} />
          <span>{p.confidence === 'ok' ? COPY.insights.confidenceOk : COPY.insights.confidenceLow}</span>
        </p>
      </section>

      {barCycles.length >= 2 && p.avgCycle !== null && (
        <section class="ins-sec" aria-labelledby="ins-h-cycles">
          <div class="ins-sec-head">
            <h2 id="ins-h-cycles">{COPY.insights.lastCycles(barCycles.length)}</h2>
            <p class="ins-range">{T.shortest} {Math.min(...lens)} · {T.longest} {Math.max(...lens)}</p>
            <p class="ins-legend"><svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" class="ins-avg" /></svg>{T.avgLine(p.avgCycle)} days</p>
          </div>
          <CycleBars cycles={barCycles} avg={p.avgCycle} />
        </section>
      )}

      {periodRows.length >= 1 && (
        <section class="ins-sec" aria-labelledby="ins-h-period">
          <div class="ins-sec-head">
            <h2 id="ins-h-period">{COPY.insights.periodLengths}</h2>
            <p class="ins-range">{T.periodLenSub}</p>
          </div>
          <PeriodDots rows={periodRows} typical={p.avgPeriod ?? 5} />
        </section>
      )}

      <section class="ins-sec" aria-labelledby="ins-h-sym">
        <div class="ins-sec-head">
          <h2 id="ins-h-sym">{COPY.insights.symptomsTitle}</h2>
          <p class="ins-range">{T.windowNote(winCycles)}</p>
        </div>
        {symptomRank.length ? <SymptomBars counts={symptomRank} /> : <p class="ins-none">{COPY.insights.noSymptoms}</p>}
      </section>

      <section class="ins-sec" aria-labelledby="ins-h-mood">
        <div class="ins-sec-head">
          <h2 id="ins-h-mood">{T.moodTitle}</h2>
          <p class="ins-range">{T.windowNote(winCycles)}</p>
        </div>
        {moodTotal >= 3 ? <MoodMix counts={mc} total={moodTotal} /> : <p class="ins-none">{T.moodNone}</p>}
      </section>

      <section class="ins-sec" aria-labelledby="ins-h-hist">
        <div class="ins-sec-head">
          <h2 id="ins-h-hist">{COPY.insights.cycleHistory}</h2>
          <p class="ins-range">{COPY.insights.periodsLogged}: {live.length}</p>
        </div>
        <History rows={cycles} today={today} />
      </section>
    </main>
  );
}
