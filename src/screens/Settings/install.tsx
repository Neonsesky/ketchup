import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { COPY } from 'src/brand';
import { IconCheck, IconDownload } from 'src/ui/icons';

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; listeners.forEach((l) => l()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((l) => l()); });
}

export type InstallKind = 'installed' | 'prompt' | 'ios' | 'android' | 'desktop';

export function detectInstall(): InstallKind {
  if (typeof window === 'undefined') return 'desktop';
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone || window.matchMedia?.('(display-mode: standalone)').matches) return 'installed';
  if (deferred) return 'prompt';
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (iOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function useInstall() {
  const [kind, setKind] = useState<InstallKind>(detectInstall);
  useEffect(() => {
    const l = () => setKind(detectInstall());
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const prompt = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    deferred = null;
    setKind(detectInstall());
  };
  return { kind, prompt };
}

/* ---------- mini illustrations (iPhone Safari steps) ---------- */
const Tile = ({ children, label }: { children: ComponentChildren; label: string }) => (
  <svg class="set-ill" viewBox="0 0 96 64" role="img" aria-label={label}>
    <rect x="1" y="1" width="94" height="62" rx="10" class="ill-bg" />
    {children}
  </svg>
);

export function IosIllustration({ step }: { step: number }) {
  if (step === 0)
    return (
      <Tile label="Safari address bar">
        <rect x="12" y="24" width="72" height="16" rx="8" class="ill-fill" />
        <circle cx="22" cy="32" r="3" class="ill-line-dot" />
        <rect x="30" y="30" width="38" height="4" rx="2" class="ill-muted" />
      </Tile>
    );
  if (step === 1)
    return (
      <Tile label="Share button in the Safari toolbar">
        <rect x="8" y="10" width="80" height="30" rx="6" class="ill-fill" />
        <line x1="1" x2="95" y1="46" y2="46" class="ill-rule" />
        <g class="ill-hot" transform="translate(40 47)">
          <rect x="0" y="0" width="16" height="14" rx="3" class="ill-ring" />
          <path d="M8 10V2M5 4.6 8 1.8l3 2.8" class="ill-stroke" />
        </g>
        <path d="M16 54l-4-4 4-4M28 54l4-4-4-4M72 50h8M76 46v8" class="ill-stroke-muted" />
      </Tile>
    );
  if (step === 2)
    return (
      <Tile label="Add to Home Screen menu row">
        <rect x="10" y="8" width="76" height="14" rx="5" class="ill-fill" />
        <rect x="10" y="26" width="76" height="14" rx="5" class="ill-hot-row" />
        <rect x="14" y="30" width="6" height="6" rx="1.6" class="ill-plain-stroke" />
        <path d="M17 31.6v2.8M15.6 33h2.8" class="ill-stroke" />
        <rect x="26" y="31.5" width="40" height="3.5" rx="1.75" class="ill-on-hot" />
        <rect x="10" y="44" width="76" height="12" rx="5" class="ill-fill" />
      </Tile>
    );
  return (
    <Tile label="Ketchup on the home screen">
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={12 + i * 20} y="12" width="14" height="14" rx="4" class="ill-muted" />
      ))}
      {[0, 1, 2].map((i) => (
        <rect key={i} x={12 + i * 20} y="34" width="14" height="14" rx="4" class="ill-muted" />
      ))}
      <rect x="72" y="34" width="14" height="14" rx="4" class="ill-app" />
      <path d="M79 37.5c.9 2 3.6 3.2 3.6 5.6a3.6 3.6 0 0 1-7.2 0c0-2.4 2.7-3.6 3.6-5.6z" class="ill-drop" />
    </Tile>
  );
}

export function InstallBody({ kind, onPrompt }: { kind: InstallKind; onPrompt: () => void }) {
  if (kind === 'installed')
    return (
      <p class="set-installed"><IconCheck size={20} /> {COPY.install.installedNote}</p>
    );
  if (kind === 'prompt')
    return (
      <button type="button" class="btn" onClick={onPrompt}><IconDownload size={20} /> {COPY.install.promptButton}</button>
    );
  const guide = kind === 'ios' ? COPY.install.ios : kind === 'android' ? COPY.install.android : COPY.install.desktop;
  return (
    <ol class="set-steps" role="list">
      {guide.steps.map((s, i) => (
        <li key={i}>
          {kind === 'ios' ? <IosIllustration step={i} /> : <span class="set-step-n display">{i + 1}</span>}
          <span class="set-step-t">{s}</span>
        </li>
      ))}
    </ol>
  );
}
