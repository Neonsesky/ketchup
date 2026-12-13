import { COPY } from 'src/brand';
import { fx, reducedMotion } from './state';

/** Deterministic pseudo-random so a burst looks the same on re-render. */
const rnd = (seed: number) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };

const Heart = () => <span class="fx-heart">♥</span>;
const Drop = () => (
  <svg class="fx-drop" viewBox="0 0 16 20" aria-hidden="true"><path d="M8 1C9.6 5 14 8.4 14 12.4A6 6 0 0 1 2 12.4C2 8.4 6.4 5 8 1Z" /></svg>
);

/** Decorative overlay: a rain of ketchup drops that turn into hearts, a burst, or hearts from the mascot.
 *  Reduced motion gets a calm, still row of hearts instead. */
export function Fx() {
  const f = fx.value;
  if (!f) return null;
  if (reducedMotion()) {
    return <div class="fx fx--calm" aria-hidden="true" key={f.id}><span>♥</span><span>♥</span><span>♥</span></div>;
  }
  if (f.kind === 'rain') {
    return (
      <div class="fx" aria-hidden="true" key={f.id} data-fx="rain">
        {Array.from({ length: 24 }, (_, i) => {
          const s = f.id * 31 + i;
          return (
            <span class="fx-fall" key={i} style={{ left: `${3 + rnd(s) * 94}%`, '--delay': `${(rnd(s + 7) * 1.1).toFixed(2)}s`, '--dur': `${(1.9 + rnd(s + 3) * 0.9).toFixed(2)}s`, '--sz': `${14 + Math.round(rnd(s + 5) * 8)}px` } as never}>
              <Drop /><Heart />
            </span>
          );
        })}
      </div>
    );
  }
  const burst = f.kind === 'burst';
  const n = burst ? 14 : 7;
  const x0 = burst ? innerWidth / 2 : f.x ?? innerWidth / 2;
  const y0 = burst ? innerHeight * 0.62 : (f.y ?? 80) + 8;
  return (
    <div class="fx" aria-hidden="true" key={f.id} data-fx={f.kind} aria-label={COPY.eggs.a11y.hearts}>
      {Array.from({ length: n }, (_, i) => {
        const s = f.id * 17 + i;
        return (
          <span class="fx-rise" key={i} style={{ left: `${x0}px`, top: `${y0}px`, '--dx': `${Math.round((rnd(s) - 0.5) * (burst ? 220 : 120))}px`, '--rise': `${burst ? 150 + Math.round(rnd(s + 2) * 150) : 40 + Math.round(rnd(s + 2) * 40)}px`, '--delay': `${(rnd(s + 4) * (burst ? 0.7 : 0.5)).toFixed(2)}s`, '--sz': `${14 + Math.round(rnd(s + 6) * 10)}px` } as never}>
            <Heart />
          </span>
        );
      })}
    </div>
  );
}
