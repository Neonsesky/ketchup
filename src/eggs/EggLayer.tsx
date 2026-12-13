import { useEffect } from 'preact/hooks';
import { wish } from './actions';
import { Fx } from './Fx';
import { isElevenEleven, wishKey } from './logic';
import { listenForShake } from './shake';
import { EggSheets } from './Sheets';

let lastWish = '';

/** Mounted once, only inside the unlocked shell, so none of this runs behind the PIN lock. */
export function EggLayer() {
  useEffect(() => {
    const check = () => {
      const d = new Date();
      if (document.visibilityState !== 'visible' || !isElevenEleven(d)) return;
      const k = wishKey(d);
      if (k === lastWish) return;
      lastWish = k;
      wish();
    };
    check();
    const t = setInterval(check, 10_000);
    const stopShake = listenForShake();
    return () => { clearInterval(t); stopShake(); };
  }, []);
  return <><Fx /><EggSheets /></>;
}
