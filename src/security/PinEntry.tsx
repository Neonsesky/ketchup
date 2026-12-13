import { useEffect, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import type { CheckResult } from './vault';
import { PinPad } from './PinPad';

const L = COPY.lock;

/** Type a known-length PIN: submits by itself on the last digit, shakes when wrong, counts down the enforced wait. */
export function PinEntry({ len, check, onOk, extra, initialWait = 0 }: {
  len: number;
  check: (pin: string) => Promise<CheckResult>;
  onOk: (pin: string) => void;
  extra?: preact.ComponentChildren;
  initialWait?: number;
}) {
  const [value, setValue] = useState('');
  const [shake, setShake] = useState(0);
  const [msg, setMsg] = useState('');
  const [until, setUntil] = useState(initialWait ? Date.now() + initialWait : 0);
  const [left, setLeft] = useState(Math.ceil(initialWait / 1000));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!until) return;
    const tick = () => {
      const s = Math.ceil((until - Date.now()) / 1000);
      if (s <= 0) { setUntil(0); setLeft(0); setMsg(''); } else setLeft(s);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);

  const change = async (v: string) => {
    setValue(v);
    if (v.length < len) return;
    setBusy(true);
    const r = await check(v);
    setBusy(false);
    if (r.ok) { onOk(v); return; }
    setValue('');
    setShake((n) => n + 1);
    navigator.vibrate?.([30, 40, 30]);
    if (r.wait > 0) { setUntil(Date.now() + r.wait); setLeft(Math.ceil(r.wait / 1000)); setMsg(''); } else setMsg(L.wrong);
  };

  const waiting = until > 0 && left > 0;
  return (
    <div class="pin-entry">
      <p class={`pin-msg ${msg || waiting ? 'is-err' : ''}`} role="status" aria-live="polite">{waiting ? L.wait(left) : msg || ' '}</p>
      <PinPad value={value} onChange={(v) => void change(v)} slots={len} max={len} shake={shake} disabled={busy || waiting} extra={extra} />
    </div>
  );
}
