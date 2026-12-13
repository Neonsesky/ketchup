import { useEffect } from 'preact/hooks';
import { COPY } from 'src/brand';
import { openTogether } from './actions';
import { anniversaryFor } from './logic';
import { once, playFx } from './state';
import { useLongPress } from './useLongPress';
import './eggs.css';

/** Today's greeting. On the 19th it turns into the anniversary line (with one soft heart burst a day);
 *  long-press on any day shows how long they have been together. */
export function Greeting({ today, text }: { today: string; text: string }) {
  const ann = anniversaryFor(today);
  const lp = useLongPress(openTogether);
  const line = ann ? (ann.kind === 'years' ? COPY.eggs.anniversary.years(ann.n) : COPY.eggs.anniversary.months(ann.n)) : text;

  useEffect(() => {
    if (!ann || !once('ketchup.eggs.burst', today)) return;
    const t = setTimeout(() => playFx('burst'), 700);
    return () => clearTimeout(t);
  }, [today, !!ann]);

  return <h1 class="today__hi egg-greeting" {...lp.handlers}>{line}</h1>;
}
