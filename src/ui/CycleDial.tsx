import type { ComponentChildren } from 'preact';
import type { ISODate } from 'src/core/types';
import { addDays, diffDays } from 'src/core/dates';
import './CycleDial.css';

export interface CycleDialProps {
  today: ISODate;
  /** 1-based day of the current cycle; null = nothing logged yet (ghost ring). */
  cycleDay: number | null;
  /** Expected cycle length in days (ring length; grows if the cycle runs long). */
  cycleLength: number;
  /** Start / end of the period that opened this cycle (end null = still going). */
  periodStart: ISODate | null;
  periodEnd: ISODate | null;
  /** Typical period length, used to soft-fill the days still to come while a period is on. */
  periodLength: number;
  windowStart: ISODate | null;
  windowEnd: ISODate | null;
  fertileStart: ISODate | null;
  fertileEnd: ISODate | null;
  showFertile: boolean;
  /** Lower-risk dates (today onwards). Drawn as a thin aqua arc inside the ring; fertile days win. */
  lowRisk?: ISODate[];
  /** Play the one-time draw-on. */
  animate: boolean;
  label: string;
  children?: ComponentChildren;
}

export type SegKind = 'period' | 'period-soon' | 'past' | 'future' | 'window' | 'ghost';

const VB = 300, C = VB / 2, R_OUT = 140, R_IN = 118; // ring band 22 units thick
const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
const pt = (r: number, deg: number) => `${(C + r * Math.cos(rad(deg))).toFixed(2)} ${(C + r * Math.sin(rad(deg))).toFixed(2)}`;

/** Annular sector, shrunk by `inset` on every side (units), for rounded-join strokes. */
export function sector(a0: number, a1: number, inset: number): string {
  const ro = R_OUT - inset, ri = R_IN + inset;
  const ao = (inset / ro) * (180 / Math.PI), ai = (inset / ri) * (180 / Math.PI);
  const large = a1 - a0 - 2 * ao > 180 ? 1 : 0;
  return `M${pt(ro, a0 + ao)} A${ro} ${ro} 0 ${large} 1 ${pt(ro, a1 - ao)} L${pt(ri, a1 - ai)} A${ri} ${ri} 0 ${large} 0 ${pt(ri, a0 + ai)}Z`;
}

/** Classify each ring segment. Index 0 = first day of this cycle. Exported for tests. */
export function classify(p: CycleDialProps): { n: number; kinds: SegKind[]; fertile: Set<number>; todayIdx: number } {
  const n = Math.max(p.cycleLength, p.cycleDay ?? 0);
  if (p.cycleDay === null) return { n, kinds: Array(n).fill('ghost'), fertile: new Set(), todayIdx: -1 };
  const todayIdx = p.cycleDay - 1;
  const start = addDays(p.today, -todayIdx);
  const idx = (d: ISODate | null) => (d ? diffDays(start, d) : null);
  const kinds: SegKind[] = [];
  const ps = idx(p.periodStart), pe = p.periodEnd ? idx(p.periodEnd) : null;
  const ongoing = p.periodStart !== null && p.periodEnd === null;
  const ws = idx(p.windowStart), we = idx(p.windowEnd);
  for (let i = 0; i < n; i++) {
    let k: SegKind = i <= todayIdx ? 'past' : 'future';
    if (ps !== null && i >= ps) {
      if (pe !== null ? i <= pe : i <= todayIdx) k = 'period';
      else if (ongoing && i < ps + p.periodLength) k = 'period-soon';
    }
    if (k === 'future' && ws !== null && we !== null && i >= ws && i <= we) k = 'window';
    kinds.push(k);
  }
  const fertile = new Set<number>();
  if (p.showFertile && p.fertileStart && p.fertileEnd) {
    const a = idx(p.fertileStart)!, b = idx(p.fertileEnd)!;
    for (let i = Math.max(a, 0); i <= Math.min(b, n - 1); i++) fertile.add(i);
  }
  return { n, kinds, fertile, todayIdx };
}

/** Ring indices (0 = first day of this cycle) of lower-risk days that fit this ring and are not fertile days. */
export function lowRiskIdx(p: CycleDialProps, n: number, fertile: Set<number>): number[] {
  if (!p.lowRisk?.length || p.cycleDay === null) return [];
  const start = addDays(p.today, -(p.cycleDay - 1));
  return p.lowRisk.map((d) => diffDays(start, d)).filter((i) => i >= 0 && i < n && !fertile.has(i));
}

export function CycleDial(p: CycleDialProps) {
  const { n, kinds, fertile, todayIdx } = classify(p);
  const low = lowRiskIdx(p, n, fertile);
  const step = 360 / n;
  const gap = Math.min(3, step * 0.22);
  const seg = (i: number) => [i * step + gap / 2, (i + 1) * step - gap / 2] as const;
  const mid = (i: number) => (i + 0.5) * step;
  const delay = (i: number) => (p.animate ? `${120 + i * 26}ms` : '0ms');

  return (
    <div class={`dial${p.animate ? ' dial--draw' : ''}${p.cycleDay === null ? ' dial--ghost' : ''}`}>
      <svg class="dial__svg" viewBox={`0 0 ${VB} ${VB}`} role="img" aria-label={p.label}>
        {kinds.map((k, i) => {
          const [a0, a1] = seg(i);
          const filled = k === 'period' ? 'var(--period)' : k === 'period-soon' ? 'var(--period-soft)' : k === 'past' ? 'var(--line)' : null;
          return (
            <path
              key={i}
              class={`dial__seg dial__seg--${k}`}
              style={{ '--d': delay(i) }}
              d={filled ? sector(a0, a1, 2) : sector(a0, a1, 1)}
              fill={filled ?? 'none'}
              stroke={filled ?? (k === 'window' ? 'var(--predicted)' : 'var(--line)')}
              stroke-width={filled ? 4 : k === 'window' ? 2.25 : 1.75}
              stroke-linejoin="round"
            />
          );
        })}
        {[...fertile].map((i) => {
          const [x, y] = pt(R_IN - 11, mid(i)).split(' ');
          return <circle key={`f${i}`} class="dial__fertile" cx={x} cy={y} r="2.6" style={{ '--d': delay(i) }} />;
        })}
        {low.map((i) => {
          const [a0, a1] = seg(i);
          const r = R_IN - 5, x0 = pt(r, a0), x1 = pt(r, a1);
          return <path key={`l${i}`} class="dial__low" style={{ '--d': delay(i) }} d={`M${x0} A${r} ${r} 0 0 1 ${x1}`} />;
        })}
        {todayIdx >= 0 && (() => {
          const [x, y] = pt((R_OUT + R_IN) / 2, mid(todayIdx)).split(' ');
          return (
            <g class="dial__today" style={{ '--d': `${160 + n * 26}ms` }}>
              <circle class="dial__pulse" cx={x} cy={y} r="13" />
              <circle cx={x} cy={y} r="11" fill="var(--accent)" stroke="var(--ink)" stroke-width="3" />
            </g>
          );
        })()}
      </svg>
      <div class="dial__center">{p.children}</div>
    </div>
  );
}
