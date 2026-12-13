import { useEffect, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { Mark } from 'src/ui/Mark';
import { IconLock } from 'src/ui/icons';
import { Sheet } from 'src/app/Sheet';
import { biometricAvailable } from './biometric';
import { PinEntry } from './PinEntry';
import { vault } from './instance';
import './pin.css';

const L = COPY.lock;

/** Covers the whole app until the PIN (or Face ID, when the key is still in memory) opens it. */
export function LockScreen() {
  const cfg = vault.cfg.value;
  const [bioOk, setBioOk] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bioMsg, setBioMsg] = useState('');

  useEffect(() => { void biometricAvailable().then(setBioOk); }, []);
  if (!cfg) return null;

  const canBio = bioOk && !!cfg.bio && vault.hasKeyInMemory();
  const tryBio = async () => { setBioMsg(''); if (!(await vault.unlockWithBiometric())) setBioMsg(L.settings.bioFail); };
  const erase = async () => { setBusy(true); try { await vault.wipe(); localStorage.clear(); } catch { /* reload anyway */ } location.reload(); };

  return (
    <div class="lock" role="dialog" aria-modal="true" aria-labelledby="lock-h">
      <Mark class="lock-mark" size={72} />
      <h1 id="lock-h" class="display lock-title">{L.title}</h1>
      <PinEntry len={cfg.len} initialWait={vault.waitMs()} check={(p) => vault.unlock(p)} onOk={() => undefined}
        extra={canBio ? <button type="button" class="pin-key pin-key--bio" aria-label={L.bio} onClick={() => void tryBio()}><IconLock size={26} /></button> : undefined} />
      {bioMsg && <p class="pin-msg is-err" role="status">{bioMsg}</p>}
      <button type="button" class="btn btn--quiet lock-forgot" onClick={() => setForgot(true)}>{L.forgot}</button>
      <Sheet open={forgot} title={L.forgotTitle} onClose={() => setForgot(false)}>
        <p class="pin-lead">{L.forgotBody}</p>
        <div class="pin-btns">
          <button type="button" class="btn btn--secondary" onClick={() => setForgot(false)}>{COPY.common.cancel}</button>
          <button type="button" class="btn btn--danger" disabled={busy} onClick={() => void erase()}>{L.forgotGo}</button>
        </div>
      </Sheet>
    </div>
  );
}
