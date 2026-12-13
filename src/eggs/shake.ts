import { heartsRain } from './actions';
import { shakeDetector } from './logic';

type MotionCtor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
const ctor = (): MotionCtor | undefined => (typeof DeviceMotionEvent === 'undefined' ? undefined : (DeviceMotionEvent as MotionCtor));

/** iOS asks for permission, and only from a user gesture. Everything else just works. */
export const shakeNeedsPermission = () => typeof ctor()?.requestPermission === 'function';

const GRANTED = 'ketchup.eggs.shake';
export const shakeGranted = () => { try { return localStorage.getItem(GRANTED) === '1'; } catch { return false; } };

/** Call from a tap handler only. */
export async function requestShake(): Promise<boolean> {
  try {
    const res = await ctor()?.requestPermission?.();
    const ok = res === 'granted';
    if (ok) { try { localStorage.setItem(GRANTED, '1'); } catch { /* ignore */ } }
    return ok;
  } catch { return false; }
}

/** Listens for a shake (passive, no permission prompt). On iOS the event simply never fires until granted. */
export function listenForShake(): () => void {
  if (typeof window === 'undefined' || !ctor()) return () => undefined;
  const detect = shakeDetector();
  const on = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (a && detect(a.x ?? 0, a.y ?? 0, a.z ?? 0, Date.now())) heartsRain();
  };
  window.addEventListener('devicemotion', on);
  return () => window.removeEventListener('devicemotion', on);
}
