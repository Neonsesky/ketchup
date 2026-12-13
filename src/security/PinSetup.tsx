import { useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { PinPad } from './PinPad';

const L = COPY.lock;

/** Choose a 4–6 digit PIN, then type it again. Calls onDone(pin) only when both match. */
export function PinSetup({ onDone, body = L.setupBody }: { onDone: (pin: string) => void; body?: string }) {
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [shake, setShake] = useState(0);
  const [msg, setMsg] = useState('');

  const change = (v: string) => {
    setValue(v);
    setMsg('');
    if (first !== null && v.length === first.length) {
      if (v === first) onDone(v);
      else { setFirst(null); setValue(''); setShake((n) => n + 1); setMsg(L.mismatch); navigator.vibrate?.([30, 40, 30]); }
    }
  };
  const next = () => { setFirst(value); setValue(''); };

  return (
    <div class="pin-entry">
      <p class="pin-lead">{first === null ? body : L.confirmTitle}</p>
      <p class={`pin-msg ${msg ? 'is-err' : ''}`} role="status" aria-live="polite">{msg || ' '}</p>
      <PinPad value={value} onChange={change} slots={first?.length ?? 6} max={first?.length ?? 6} shake={shake} />
      {first === null && <button type="button" class="btn pin-next" disabled={value.length < 4} onClick={next}>{L.next}</button>}
    </div>
  );
}
