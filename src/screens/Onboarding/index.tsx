import { useState } from 'preact/hooks';
import { logEnd, logStart, store, syncNow, updateSettings } from 'src/data/store';
import { addDays, today } from 'src/core/dates';
import { COPY } from 'src/brand';
import { IconChevronLeft } from 'src/ui/icons';
import { Mark } from 'src/ui/Mark';
import { connectCheck, restoreFromSheet } from 'src/data/connect';
import { vault } from 'src/security/instance';
import { PinSetup } from 'src/security/PinSetup';
import './onboarding.css';

/* TODO(brand.ts): move into COPY.onboarding (see STATUS Requests). */
const T = { ...COPY.onboarding.ui, todayChip: COPY.common.today, yesterdayChip: COPY.common.yesterday, progress: COPY.onboarding.stepOf };
const STEPS = 4;
const isSyncUrl = (u: string) => /^https:\/\/script\.google(usercontent)?\.com\//.test(u) || /^http:\/\/127\.0\.0\.1[:/]/.test(u);

export default function Onboarding() {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [date, setDate] = useState('');
  const [unsure, setUnsure] = useState(false);
  const [len, setLen] = useState(5);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [urlErr, setUrlErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState(false);
  const [pinning, setPinning] = useState(false);
  const now = today();

  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n); };

  const finish = async (withSync: boolean) => {
    if (busy) return;
    if (withSync && !isSyncUrl(url.trim())) { setUrlErr(COPY.errors.syncUrlInvalid); return; }
    setBusy(true);
    try {
      if (withSync) {
        const res = await connectCheck({ url: url.trim(), key: key.trim() });
        if (res.code !== 'connected') { setUrlErr(res.message); return; }
      }
      if (date && !unsure && date <= now) {
        await logStart(date);
        const end = addDays(date, len - 1);
        if (end <= now) await logEnd(end);
      }
      await updateSettings({
        typicalPeriodLength: len,
        ...(withSync ? { syncUrl: url.trim(), syncKey: key.trim() } : {}),
      });
      navigator.vibrate?.(10);
      if (withSync) void syncNow();
      go(3); // last step: offer the PIN lock
    } finally { setBusy(false); }
  };
  const enter = async () => { await updateSettings({ onboarded: true }); };
  const skip = enter;
  const doRestore = async () => {
    if (busy) return;
    if (!isSyncUrl(url.trim())) { setUrlErr(COPY.errors.syncUrlInvalid); return; }
    setBusy(true);
    const res = await restoreFromSheet(store, { url: url.trim(), key: key.trim() });
    setBusy(false);
    if (res.code !== 'connected') setUrlErr(res.message);
  };

  const setPreset = (offset: number) => { setUnsure(false); setDate(addDays(now, offset)); };
  const dateOk = unsure || (date !== '' && date <= now);

  if (restore) {
    return (
      <div class="onb">
        <header class="onb-top">
          <button type="button" class="onb-back" onClick={() => { setRestore(false); setUrlErr(''); }} aria-label={COPY.common.back}><IconChevronLeft size={22} /></button>
          <span class="onb-back-spacer" />
        </header>
        <div class="onb-stage fwd">
          <section class="onb-pane" aria-labelledby="onb-h">
            <h1 id="onb-h">{COPY.lock.connect.restoreTitle}</h1>
            <p class="onb-sub">{COPY.lock.connect.restoreBody}</p>
            <div class="onb-field">
              <label for="onb-url">{COPY.settings.syncUrl}</label>
              <input id="onb-url" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} placeholder={T.urlPh} value={url}
                aria-invalid={urlErr ? 'true' : undefined} aria-describedby="onb-url-help"
                onInput={(e) => { setUrl((e.currentTarget as HTMLInputElement).value); setUrlErr(''); }} />
              <p id="onb-url-help" class={`onb-help ${urlErr ? 'is-err' : ''}`} role={urlErr ? 'alert' : undefined}>{urlErr || COPY.settings.syncUrlHelp}</p>
            </div>
            <div class="onb-field">
              <label for="onb-key">{COPY.settings.syncKey}</label>
              <input id="onb-key" type="password" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} placeholder={T.keyPh} value={key}
                onInput={(e) => { setKey((e.currentTarget as HTMLInputElement).value); setUrlErr(''); }} />
            </div>
          </section>
        </div>
        <footer class="onb-foot">
          <button type="button" class="btn onb-cta" disabled={busy || !url.trim() || !key.trim()} onClick={() => void doRestore()}>{busy ? COPY.lock.connect.checking : COPY.lock.connect.restoreGo}</button>
        </footer>
      </div>
    );
  }

  return (
    <div class="onb">
      <header class="onb-top">
        {step > 0 && step < 3 ? (
          <button type="button" class="onb-back" onClick={() => go(step - 1)} aria-label={COPY.common.back}><IconChevronLeft size={22} /></button>
        ) : <span class="onb-back-spacer" />}
        <ol class="onb-dots" role="list" aria-label={T.progress(step + 1, STEPS)}>
          {Array.from({ length: STEPS }, (_, i) => (
            <li key={i} class={i === step ? 'is-now' : i < step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined} />
          ))}
        </ol>
        {step < 3 && <button type="button" class="onb-skip" onClick={() => void skip()}>{COPY.common.skip}</button>}
      </header>

      <div class={`onb-stage ${dir === 1 ? 'fwd' : 'back'}`} key={step}>
        {step === 0 && (
          <section class="onb-pane onb-welcome" aria-labelledby="onb-h">
            <Mark class="onb-mark" />
            <h1 id="onb-h" class="display">{T.hi}</h1>
            <p class="onb-lead">{T.promise}</p>
            <p class="onb-sub">{COPY.onboarding.welcomeBody}</p>
          </section>
        )}

        {step === 1 && (
          <section class="onb-pane" aria-labelledby="onb-h">
            <h1 id="onb-h">{COPY.onboarding.lastTitle}</h1>
            <p class="onb-sub">{COPY.onboarding.lastBody}</p>
            <div class="onb-field">
              <label for="onb-date">{T.dateLabel}</label>
              <input id="onb-date" type="date" max={now} value={unsure ? '' : date} disabled={unsure}
                onInput={(e) => { setDate((e.currentTarget as HTMLInputElement).value); setUnsure(false); }} />
            </div>
            <div class="onb-chips" role="group" aria-label={COPY.common.pickDay}>
              {[[T.todayChip, 0], [T.yesterdayChip, -1], [T.weekAgoChip, -7]].map(([l, o]) => (
                <button key={l} type="button" class={`onb-chip ${!unsure && date === addDays(now, o as number) ? 'is-on' : ''}`} aria-pressed={!unsure && date === addDays(now, o as number)} onClick={() => setPreset(o as number)}>{l}</button>
              ))}
              <button type="button" class={`onb-chip ${unsure ? 'is-on' : ''}`} aria-pressed={unsure} onClick={() => { setUnsure(!unsure); if (!unsure) setDate(''); }}>{COPY.onboarding.lastDontKnow}</button>
            </div>

            <h2 class="onb-q" id="onb-len">How long does it usually last?</h2>
            <div class="onb-chips onb-chips--nums" role="radiogroup" aria-labelledby="onb-len">
              {[3, 4, 5, 6, 7].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={len === n} class={`onb-num display ${len === n ? 'is-on' : ''}`} onClick={() => setLen(n)} aria-label={T.chipDays(n)}>{n}</button>
              ))}
            </div>
            <p class="onb-sub onb-unit">{COPY.onboarding.unitDays}</p>
          </section>
        )}

        {step === 2 && (
          <section class="onb-pane" aria-labelledby="onb-h">
            <h1 id="onb-h">Keep it in sync?</h1>
            <p class="onb-sub">{COPY.onboarding.syncBody}</p>
            <div class="onb-field">
              <label for="onb-url">{COPY.settings.syncUrl}</label>
              <input id="onb-url" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} placeholder={T.urlPh} value={url}
                aria-invalid={urlErr ? 'true' : undefined} aria-describedby="onb-url-help"
                onInput={(e) => { setUrl((e.currentTarget as HTMLInputElement).value); setUrlErr(''); }} />
              <p id="onb-url-help" class={`onb-help ${urlErr ? 'is-err' : ''}`}>{urlErr || COPY.settings.syncUrlHelp}</p>
            </div>
            <div class="onb-field">
              <label for="onb-key">{COPY.settings.syncKey}</label>
              <input id="onb-key" type="password" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} placeholder={T.keyPh} value={key}
                onInput={(e) => setKey((e.currentTarget as HTMLInputElement).value)} />
            </div>
          </section>
        )}

        {step === 3 && (
          <section class="onb-pane" aria-labelledby="onb-h">
            <h1 id="onb-h">{COPY.lock.onboarding.title}</h1>
            {pinning
              ? <PinSetup onDone={(pin) => { void vault.setupPin(pin).then(enter); }} />
              : <p class="onb-sub">{COPY.lock.onboarding.body}</p>}
          </section>
        )}
      </div>

      <footer class="onb-foot">
        {step === 0 && (
          <>
            <button type="button" class="btn onb-cta" onClick={() => go(1)}>{COPY.onboarding.welcomeCta}</button>
            <button type="button" class="btn btn--quiet onb-cta" onClick={() => setRestore(true)}>{COPY.lock.connect.restore}</button>
          </>
        )}
        {step === 1 && <button type="button" class="btn onb-cta" disabled={!dateOk} onClick={() => go(2)}>{COPY.common.next}</button>}
        {step === 3 && !pinning && (
          <>
            <button type="button" class="btn onb-cta" onClick={() => setPinning(true)}>{COPY.lock.onboarding.set}</button>
            <button type="button" class="btn btn--quiet onb-cta" onClick={() => void enter()}>{COPY.lock.onboarding.later}</button>
          </>
        )}
        {step === 2 && (
          <>
            <button type="button" class="btn onb-cta" disabled={busy || !url.trim() || !key.trim()} onClick={() => void finish(true)}>{T.syncConnect}</button>
            <button type="button" class="btn btn--quiet onb-cta" disabled={busy} onClick={() => void finish(false)}>{T.syncLater}</button>
          </>
        )}
      </footer>
    </div>
  );
}
