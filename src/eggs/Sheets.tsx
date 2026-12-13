import { useEffect, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { Sheet } from 'src/app/Sheet';
import { settings } from 'src/data/store';
import { Mark } from 'src/ui/Mark';
import { phoneDigits, togetherFor } from './logic';
import { eggSheet, reducedMotion } from './state';
import './eggs.css';

const E = COPY.eggs;
const close = () => { eggSheet.value = null; };

/** The letter: an envelope that unfolds, then the paper. Reduced motion skips straight to the paper. */
function Letter({ open }: { open: boolean }) {
  const [phase, setPhase] = useState(0); // 0 closed, 1 flap open, 2 paper out
  useEffect(() => {
    if (!open) { setPhase(0); return; }
    if (reducedMotion()) { setPhase(2); return; }
    const a = setTimeout(() => setPhase(1), 260);
    const b = setTimeout(() => setPhase(2), 900);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [open]);
  const L = E.letter;
  return (
    <div class={`letter letter--p${phase}`}>
      <div class="letter__stage">
        <div class="letter__env" role="img" aria-label={L.envelopeLabel} aria-hidden={phase === 2 || undefined}>
          <span class="letter__flap" />
          <span class="letter__front" />
          <span class="letter__seal">♥</span>
        </div>
        <article class="letter__paper" aria-hidden={phase < 2 || undefined}>
          {L.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          <p class="letter__sign">{L.signoff}</p>
        </article>
      </div>
    </div>
  );
}

function useNow(open: boolean, ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [open, ms]);
  return now;
}

function TogetherBody({ open }: { open: boolean }) {
  const t = togetherFor(useNow(open, 1000));
  const T = E.together;
  return (
    <div class="together">
      <p class="together__lead">{T.lead}</p>
      <p class="together__big display">{T.days(t.days)}, {T.hours(t.hours)}</p>
      <p class="together__small" aria-hidden="true">{T.minutes(t.minutes)}, {T.seconds(t.seconds)}</p>
      <p class="together__since">{T.since}</p>
      <p class="together__line">{T.line}</p>
    </div>
  );
}

function CreditsBody({ open }: { open: boolean }) {
  const t = togetherFor(useNow(open, 1000));
  const T = E.together, C = E.credits;
  const digits = phoneDigits(settings.value.partnerPhone ?? '');
  return (
    <div class="credits">
      <Mark class="credits__mark" size={64} />
      <p class="credits__head display">{C.headline}</p>
      <p class="credits__line">{C.line}</p>
      <p class="credits__clock">{T.lead} {T.days(t.days)}, {T.hours(t.hours)}, {T.minutes(t.minutes)}, {T.seconds(t.seconds)}</p>
      <p class="together__since">{T.since}</p>
      {digits && (
        <div class="credits__actions">
          <a class="btn" href={`sms:+${digits}`}>{C.text}</a>
          <a class="btn btn--secondary" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">{C.whatsapp}</a>
        </div>
      )}
    </div>
  );
}

export function EggSheets() {
  const s = eggSheet.value;
  return (
    <>
      <Sheet open={s === 'letter'} onClose={close} title={E.letter.title}><Letter open={s === 'letter'} /></Sheet>
      <Sheet open={s === 'together'} onClose={close} title={E.together.title}><TogetherBody open={s === 'together'} /></Sheet>
      <Sheet open={s === 'credits'} onClose={close} title={E.credits.title}><CreditsBody open={s === 'credits'} /></Sheet>
    </>
  );
}
