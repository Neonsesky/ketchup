/** Ketchup learning her: accuracy backtests, personal patterns, phases, "for you" card. Pure. */
import { COPY } from 'src/brand';
import { addDays, diffDays } from './dates';
import { doneCycles, type DoneCycle } from './cycles';
import { predict } from './predict';
import type { DayLog, ISODate, Mood, Period, Settings, Symptom } from './types';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const SYMPTOMS: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];
const L = COPY.learn;

/* ---------- milestones ---------- */
export type MilestoneKey = 'start' | 'learning' | 'knows' | 'heart';
export interface Milestone { key: MilestoneKey; level: number; cycles: number; toNext: number | null; nextKey: MilestoneKey | null; progress: number }
const LEVELS: [MilestoneKey, number][] = [['start', 0], ['learning', 3], ['knows', 6], ['heart', 12]];

export function milestone(cycles: number): Milestone {
  let level = 0;
  LEVELS.forEach(([, min], i) => { if (cycles >= min) level = i; });
  const next = LEVELS[level + 1];
  return {
    key: LEVELS[level][0], level, cycles,
    toNext: next ? next[1] - cycles : null,
    nextKey: next ? next[0] : null,
    progress: Math.min(1, cycles / 12),
  };
}

/* ---------- backtest ---------- */
export interface Guess { start: ISODate; predicted: number; actual: number; error: number }
export interface Backtest {
  guesses: Guess[];
  /** the last (up to) 6 guesses */
  recent: Guess[];
  recentMean: number | null;
  trend: 'better' | 'steady' | 'worse' | null;
}

/** For every completed cycle: what would the model have said using only periods up to that cycle's start? */
export function backtest(periods: Period[], settings: Settings, todayISO: ISODate): Backtest {
  const live = periods.filter((p) => !p.deleted && p.start <= todayISO);
  const guesses: Guess[] = [];
  for (const c of doneCycles(live, todayISO)) {
    const before = live.filter((p) => p.start <= c.start);
    if (doneCycles(before, c.start).length < 2) continue; // nothing learned yet, nothing to grade
    const predicted = predict(before, settings, c.start).avgCycle ?? settings.typicalCycleLength;
    guesses.push({ start: c.start, predicted, actual: c.length, error: Math.abs(predicted - c.length) });
  }
  const recent = guesses.slice(-6);
  const recentMean = recent.length ? mean(recent.map((g) => g.error)) : null;
  const prior = guesses.slice(-12, -6);
  let trend: Backtest['trend'] = null;
  if (recentMean !== null && prior.length >= 2) {
    const d = recentMean - mean(prior.map((g) => g.error));
    trend = d <= -0.3 ? 'better' : d >= 0.3 ? 'worse' : 'steady';
  }
  return { guesses, recent, recentMean, trend };
}

/* ---------- phases ---------- */
export type Phase = 'menstrual' | 'follicular' | 'ovulation' | 'luteal';

export function phaseOf(cycleDay: number, avgCycle: number, avgPeriod: number, luteal = 14): Phase {
  if (cycleDay <= avgPeriod) return 'menstrual';
  const ov = Math.max(avgPeriod + 2, avgCycle - luteal);
  if (Math.abs(cycleDay - ov) <= 1) return 'ovulation';
  return cycleDay < ov ? 'follicular' : 'luteal';
}

/* ---------- patterns ---------- */
export interface Insight {
  id: string;
  kind: 'symptom' | 'mood';
  symptom?: Symptom;
  mood?: 'high' | 'low';
  /** 'start' = cycle days counted from day 1, 'end' = days before the next period (1 = the day before) */
  anchor: 'start' | 'end';
  from: number;
  to: number;
  /** cycles where it showed up / cycles tracked */
  cycles: number;
  of: number;
  score: number;
  text: string;
  /** the same window as cycle days 1..len, for the strip */
  strip: { len: number; from: number; to: number };
}

interface Rec { len: number; sym: Map<Symptom, number[]>; mood: number[][] /* per cycle day [scores] */; hasAny: boolean; hasMood: boolean }

const MOOD_SCORE: Record<Mood, number> = { great: 4, good: 3, meh: 2, low: 1, awful: 0 };
const WIDTHS = [1, 2, 3, 4, 7];
const MIN_CYCLES = 3;
const MIN_SUPPORT = 0.5;
const MAX_CARDS = 5;

function records(cycles: DoneCycle[], days: DayLog[]): Rec[] {
  const byDate = new Map<ISODate, DayLog>();
  for (const d of days) if (!d.deleted) byDate.set(d.date, d);
  return cycles.map((c) => {
    const rec: Rec = { len: c.length, sym: new Map(), mood: Array.from({ length: c.length }, () => []), hasAny: false, hasMood: false };
    for (let i = 0; i < c.length; i++) {
      const d = byDate.get(addDays(c.start, i));
      if (!d) continue;
      for (const s of d.symptoms) { rec.sym.set(s, [...(rec.sym.get(s) ?? []), i + 1]); rec.hasAny = true; }
      if (d.mood) { rec.mood[i].push(MOOD_SCORE[d.mood]); rec.hasAny = true; rec.hasMood = true; }
    }
    return rec;
  });
}

const posOf = (anchor: 'start' | 'end', day: number, len: number) => (anchor === 'start' ? day : len - day + 1);
const maxPos = (anchor: 'start' | 'end') => (anchor === 'start' ? 16 : 14);

function whereText(anchor: 'start' | 'end', a: number, b: number) {
  return anchor === 'start' ? L.whereStart(a, b) : L.whereEnd(a, b);
}
function stripOf(anchor: 'start' | 'end', a: number, b: number, len: number) {
  const f = anchor === 'start' ? a : len - b + 1;
  const t = anchor === 'start' ? b : len - a + 1;
  return { len, from: Math.max(1, f), to: Math.min(len, t) };
}

export function findPatterns(periods: Period[], days: DayLog[], todayISO: ISODate): Insight[] {
  const cycles = doneCycles(periods, todayISO).slice(-12);
  const recs = records(cycles, days);
  const tracked = recs.filter((r) => r.hasAny);
  if (tracked.length < MIN_CYCLES) return [];
  const avgLen = Math.round(mean(cycles.map((c) => c.length)));
  const out: Insight[] = [];

  // symptoms
  for (const sym of SYMPTOMS) {
    const total = tracked.reduce((a, r) => a + (r.sym.get(sym)?.length ?? 0), 0);
    if (total === 0) continue;
    let best: { anchor: 'start' | 'end'; a: number; b: number; n: number; score: number } | null = null;
    for (const anchor of ['start', 'end'] as const) {
      for (const w of WIDTHS) {
        for (let a = 1; a + w - 1 <= maxPos(anchor); a++) {
          const b = a + w - 1;
          let n = 0, hits = 0;
          for (const r of tracked) {
            const inWin = (r.sym.get(sym) ?? []).filter((d) => { const p = posOf(anchor, d, r.len); return p >= a && p <= b; }).length;
            if (inWin) n++;
            hits += inWin;
          }
          if (n < MIN_CYCLES || n / tracked.length < MIN_SUPPORT) continue;
          const score = (n / tracked.length + hits / total) / 2 - (2 * w) / avgLen;
          if (!best || score > best.score + 1e-9) best = { anchor, a, b, n, score };
        }
      }
    }
    if (!best) continue;
    out.push({
      id: `symptom:${sym}:${best.anchor}`, kind: 'symptom', symptom: sym, anchor: best.anchor, from: best.a, to: best.b,
      cycles: best.n, of: tracked.length, score: best.score,
      text: `${L.subject[sym]} ${whereText(best.anchor, best.a, best.b)}.`,
      strip: stripOf(best.anchor, best.a, best.b, avgLen),
    });
  }

  // mood
  const moodRecs = recs.filter((r) => r.hasMood);
  const all = moodRecs.flatMap((r) => r.mood.flat());
  if (moodRecs.length >= MIN_CYCLES && all.length) {
    const overall = mean(all);
    const W = 5;
    /** mean score over cycles for position range, plus how many cycles had a mood in it */
    const win = (anchor: 'start' | 'end', a: number, b: number) => {
      const per: number[] = [];
      for (const r of moodRecs) {
        const v: number[] = [];
        for (let d = 1; d <= r.len; d++) { const p = posOf(anchor, d, r.len); if (p >= a && p <= b) v.push(...r.mood[d - 1]); }
        if (v.length) per.push(mean(v));
      }
      return { n: per.length, m: per.length ? mean(per) : NaN };
    };
    for (const dir of ['high', 'low'] as const) {
      let best: { anchor: 'start' | 'end'; a: number; delta: number; n: number } | null = null;
      for (const anchor of ['start', 'end'] as const) {
        for (let a = 1; a + W - 1 <= maxPos(anchor); a++) {
          const r = win(anchor, a, a + W - 1);
          if (r.n < MIN_CYCLES || r.n / moodRecs.length < MIN_SUPPORT) continue;
          const delta = r.m - overall;
          if (dir === 'high' ? delta < 0.6 : delta > -0.6) continue;
          if (!best || (dir === 'high' ? delta > best.delta : delta < best.delta) && Math.abs(delta - best.delta) > 1e-9) best = { anchor, a, delta, n: r.n };
        }
      }
      if (!best) continue;
      // grow the window while the neighbouring day is nearly as strong
      let a = best.a, b = best.a + W - 1;
      const has = (p: number) => win(best!.anchor, p, p).n >= MIN_CYCLES;
      while (a < b && !has(a)) a++; // only claim days where enough cycles actually logged a mood
      while (b > a && !has(b)) b--;
      if (b - a + 1 < 3) continue;
      const strong = (p: number) => { const r = win(best!.anchor, p, p); return r.n >= MIN_CYCLES && (dir === 'high' ? r.m - overall : overall - r.m) >= 0.75 * Math.abs(best!.delta); };
      while (b - a + 1 < 8 && b + 1 <= maxPos(best.anchor) && strong(b + 1)) b++;
      while (b - a + 1 < 8 && a - 1 >= 1 && strong(a - 1)) a--;
      const where = whereText(best.anchor, a, b);
      out.push({
        id: `mood:${dir}:${best.anchor}`, kind: 'mood', mood: dir, anchor: best.anchor, from: a, to: b,
        cycles: best.n, of: moodRecs.length, score: Math.min(1, Math.abs(best.delta) / 1.4) - (2 * (b - a + 1)) / avgLen / 2,
        text: dir === 'high' ? L.moodHigh(where) : L.moodLow(where),
        strip: stripOf(best.anchor, a, b, avgLen),
      });
    }
  }
  return out.sort((x, y) => y.score - x.score).slice(0, MAX_CARDS);
}

/* ---------- "For you" card ---------- */
export interface ForYouCtx {
  today: ISODate;
  cycleDay: number | null;
  /** days until the predicted next start (1 = tomorrow) */
  daysToNext: number | null;
  avgCycle: number;
  avgPeriod: number;
  inPeriod: boolean;
}
export interface ForYou { phase: Phase; title: string; body: string; active: boolean; insight: Insight }

const dayNo = (iso: ISODate) => diffDays('2000-01-01', iso);

export function forYou(insights: Insight[], ctx: ForYouCtx): ForYou | null {
  if (!insights.length || ctx.cycleDay === null) return null;
  const phase: Phase = ctx.inPeriod ? 'menstrual' : phaseOf(ctx.cycleDay, ctx.avgCycle, ctx.avgPeriod);
  const isActive = (i: Insight) => {
    const v = i.anchor === 'start' ? ctx.cycleDay : ctx.daysToNext;
    return v !== null && v >= i.from && v <= i.to;
  };
  const actives = insights.filter(isActive);
  const pool = actives.length ? actives : insights;
  const insight = pool[((dayNo(ctx.today) % pool.length) + pool.length) % pool.length];
  const active = actives.includes(insight);
  let body = insight.text;
  if (active) {
    if (insight.kind === 'symptom') body = `${L.nowSymptom(ctx.cycleDay, L.verb[insight.symptom!])} ${L.tip[insight.symptom!]}`;
    else body = insight.mood === 'high' ? `${L.nowHigh(ctx.cycleDay)} ${L.moodHighTip}` : `${L.nowLow(ctx.cycleDay)} ${L.moodLowTip}`;
  }
  return { phase, title: L.phaseDay(ctx.cycleDay, L.phase[phase].name), body, active, insight };
}

/* ---------- cycle at a glance ---------- */
export interface Glance { len: number; periodLen: number | null; intensity: number[]; top: { symptom: Symptom; from: number; to: number }[]; tracked: number }

export function glance(periods: Period[], days: DayLog[], todayISO: ISODate): Glance | null {
  const cycles = doneCycles(periods, todayISO).slice(-12);
  if (cycles.length < 3) return null;
  const len = Math.round(mean(cycles.map((c) => c.length)));
  const pls = cycles.map((c) => c.periodLength).filter((n): n is number => n !== null);
  const recs = records(cycles, days).filter((r) => r.hasAny);
  const intensity = Array.from({ length: len }, (_, i) => {
    if (!recs.length) return 0;
    const n = recs.filter((r) => [...r.sym.values()].some((ds) => ds.includes(i + 1))).length;
    return n / recs.length;
  });
  const top = findPatterns(periods, days, todayISO)
    .filter((i) => i.kind === 'symptom')
    .slice(0, 3)
    .map((i) => ({ symptom: i.symptom!, from: i.strip.from, to: i.strip.to }));
  return { len, periodLen: pls.length ? Math.round(mean(pls)) : null, intensity, top, tracked: recs.length };
}

/* ---------- stats ---------- */
export function yearlyAverages(periods: Period[], todayISO: ISODate): { year: number; avg: number; n: number }[] {
  const by = new Map<number, number[]>();
  for (const c of doneCycles(periods, todayISO)) {
    const y = Number(c.start.slice(0, 4));
    by.set(y, [...(by.get(y) ?? []), c.length]);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([year, v]) => ({ year, avg: Math.round(mean(v) * 10) / 10, n: v.length }));
}

export function periodTrend(periods: Period[], todayISO: ISODate): { recent: number; before: number; delta: number } | null {
  const lens = periods
    .filter((p) => !p.deleted && p.start <= todayISO && p.end !== null)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((p) => diffDays(p.start, p.end!) + 1)
    .filter((n) => n >= 1 && n <= 15)
    .slice(-12);
  const recent = lens.slice(-6), before = lens.slice(0, -6).slice(-6);
  if (recent.length < 3 || before.length < 2) return null;
  const r = mean(recent), b = mean(before);
  return { recent: r, before: b, delta: Math.round((r - b) * 10) / 10 };
}

export function loggingStats(days: DayLog[], todayISO: ISODate): { last30: number; streak: number } {
  const set = new Set(days.filter((d) => !d.deleted && (d.flow || d.symptoms.length || d.mood || d.note)).map((d) => d.date));
  let last30 = 0;
  for (let i = 0; i < 30; i++) if (set.has(addDays(todayISO, -i))) last30++;
  let streak = 0;
  let cur = set.has(todayISO) ? todayISO : addDays(todayISO, -1);
  while (set.has(cur)) { streak++; cur = addDays(cur, -1); }
  return { last30, streak };
}
