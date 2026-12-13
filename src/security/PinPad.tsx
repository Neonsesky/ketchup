import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { COPY } from 'src/brand';
import { IconChevronLeft } from 'src/ui/icons';
import './pin.css';

const L = COPY.lock;
export const haptic = () => navigator.vibrate?.(8);

export interface PinPadProps {
  value: string;
  onChange: (v: string) => void;
  /** Dots drawn (fixed PIN length, or the 6-digit maximum while choosing). */
  slots: number;
  max: number;
  /** Bumped by the parent to play the wrong-PIN shake. */
  shake?: number;
  disabled?: boolean;
  /** Bottom-left key (e.g. the Face ID button). */
  extra?: ComponentChildren;
}

/** Number pad: 64px keys, a haptic tick per digit, physical keyboard works too. Purely controlled. */
export function PinPad({ value, onChange, slots, max, shake = 0, disabled, extra }: PinPadProps) {
  const live = useRef({ value, disabled, max, onChange });
  live.current = { value, disabled, max, onChange };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = live.current;
      if (c.disabled || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key) && c.value.length < c.max) { haptic(); c.onChange(c.value + e.key); }
      else if (e.key === 'Backspace') c.onChange(c.value.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const press = (d: string) => { if (disabled || value.length >= max) return; haptic(); onChange(value + d); };
  return (
    <div class="pin">
      <div class={`pin-dots ${shake ? 'is-shake' : ''}`} key={shake} role="img" aria-label={L.entered(value.length)}>
        {Array.from({ length: slots }, (_, i) => <span key={i} class={i < value.length ? 'is-on' : ''} />)}
      </div>
      <div class="pin-keys" role="group" aria-label={L.enter}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" class="pin-key display" disabled={disabled} aria-label={L.keyLabel(d)} onClick={() => press(d)}>{d}</button>
        ))}
        <span class="pin-key-slot">{extra}</span>
        <button type="button" class="pin-key display" disabled={disabled} aria-label={L.keyLabel('0')} onClick={() => press('0')}>0</button>
        <button type="button" class="pin-key pin-key--del" disabled={disabled || value.length === 0} aria-label={L.delete} onClick={() => onChange(value.slice(0, -1))}><IconChevronLeft size={26} /></button>
      </div>
    </div>
  );
}
