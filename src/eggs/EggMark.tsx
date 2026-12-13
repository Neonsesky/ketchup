import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { Mark } from 'src/ui/Mark';
import { blush, openLetter } from './actions';
import { tapDetector } from './logic';
import { useLongPress } from './useLongPress';
import './eggs.css';

/** The Ketchup drop, with two secrets: long-press opens the letter, seven quick taps make it blush. */
export function EggMark({ size = 28, children, class: cls = '' }: { size?: number; children?: ComponentChildren; class?: string }) {
  const [blushing, setBlushing] = useState(false);
  const taps = useRef(tapDetector(7, 3000)).current;
  const box = useRef<HTMLSpanElement>(null);
  const lp = useLongPress(openLetter);

  const onClick = () => {
    if (lp.consumed()) return;
    if (!taps(Date.now())) return;
    const r = box.current?.getBoundingClientRect();
    setBlushing(true);
    blush({ x: r ? r.left + r.width / 2 : innerWidth / 2, y: r ? r.top + r.height / 3 : 80 });
    setTimeout(() => setBlushing(false), 4500);
  };

  return (
    <span class={`egg-brand ${cls}`.trim()} ref={box} onClick={onClick} {...lp.handlers}>
      <span class={`egg-mark${blushing ? ' is-blushing' : ''}`} style={{ width: size, height: size }}>
        <Mark size={size} />
        <svg class="egg-mark__cheeks" viewBox="0 0 64 64" aria-hidden="true">
          <ellipse cx="21.6" cy="46.8" rx="4.6" ry="3.2" />
          <ellipse cx="42.4" cy="46.8" rx="4.6" ry="3.2" />
        </svg>
      </span>
      {children}
    </span>
  );
}
