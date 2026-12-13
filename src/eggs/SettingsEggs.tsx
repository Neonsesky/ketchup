import { useRef, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { IconCheck } from 'src/ui/icons';
import { openCredits } from './actions';
import { EGG_IDS, found } from './state';
import { tapDetector } from './logic';
import { requestShake, shakeGranted, shakeNeedsPermission } from './shake';
import './eggs.css';

/** The version line. Five quick taps open the credits. */
export function VersionTap({ text }: { text: string }) {
  const tap = useRef(tapDetector(5, 3000)).current;
  return (
    <button type="button" class="set-about-meta egg-version" onClick={() => { if (tap(Date.now())) openCredits(); }}>{text}</button>
  );
}

/** Only exists once she has found her first secret. Holds the lazy iOS shake permission button. */
export function SecretsRow() {
  const n = found.value.length;
  const [on, setOn] = useState(shakeGranted());
  if (n === 0) return null;
  const S = COPY.eggs.secrets;
  const needs = shakeNeedsPermission();
  return (
    <div class="set-row egg-secrets">
      <div class="set-row-text">
        <span class="set-row-title">{S.found(n, EGG_IDS.length)}</span>
        <span class="set-row-help">{S.help}</span>
      </div>
      {needs && (
        <div class="set-row-ctl">
          {on
            ? <span class="set-ok" role="img" aria-label={S.shakeOn}><IconCheck size={22} /></span>
            : <button type="button" class="btn btn--secondary" onClick={() => void requestShake().then(setOn)}>{S.allowShake}</button>}
        </div>
      )}
    </div>
  );
}
