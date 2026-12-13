import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { heartsRain } from './actions';
import { tapDetector } from './logic';

export function DialEgg({ children }: { children: ComponentChildren }) {
  const tap = useRef(tapDetector(3, 900)).current;
  return <div class="egg-dial" onClick={() => { if (tap(Date.now())) heartsRain(); }}>{children}</div>;
}
