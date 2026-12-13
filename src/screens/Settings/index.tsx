import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { exportCSV, importCSV, periods, days, pending, settings, syncNow, syncState, undo, updateSettings, store } from 'src/data/store';
import { openDB } from 'src/data/db';
import { parseCSV, type ParsedCSV } from 'src/data/csv';
import { today } from 'src/core/dates';
import { COPY, BRAND } from 'src/brand';
import { Icon, IconCheck, IconChevronRight, IconDownload, IconInfo, IconSync, IconTrash, IconUpload } from 'src/ui/icons';
import pkg from '../../../package.json';
import { Sheet } from 'src/app/Sheet';
import { InstallBody, useInstall } from './install';
import './settings.css';

/* TODO(brand.ts): move into COPY.settings (see STATUS Requests). */
const T = { ...COPY.settings.ui, undoLabel: COPY.common.undo, fertileDisclaimer: COPY.today.fertileDisclaimer };

function relTime(iso: string | null, now = Date.now()): string {
  if (!iso) return '';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return T.justNow;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

/* ---------- primitives ---------- */
function Group({ title, children, id }: { title: string; children: ComponentChildren; id: string }) {
  return (
    <section class="set-group" aria-labelledby={id}>
      <h2 id={id} class="set-group-title">{title}</h2>
      <div class="set-card">{children}</div>
    </section>
  );
}

function Switch({ on, onChange, label, disabled, describedBy }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; describedBy?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} aria-describedby={describedBy} disabled={disabled} class={`set-switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}>
      <span class="set-switch-knob" />
    </button>
  );
}

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <div class="set-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={T.dec(label)} disabled={value <= min} onClick={() => onChange(value - 1)}><span aria-hidden="true">−</span></button>
      <output class="display tabular" aria-live="polite">{value}</output>
      <button type="button" aria-label={T.inc(label)} disabled={value >= max} onClick={() => onChange(value + 1)}><span aria-hidden="true">+</span></button>
    </div>
  );
}

function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: { v: V; label: string }[]; onChange: (v: V) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.v === value);
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (idx + step + options.length) % options.length;
    onChange(options[n].v);
    refs.current[n]?.focus();
  };
  return (
    <div class="set-seg" role="radiogroup" aria-label={label} onKeyDown={key} style={{ '--n': options.length, '--i': idx } as never}>
      <span class="set-seg-thumb" aria-hidden="true" />
      {options.map((o, i) => (
        <button key={o.v} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={o.v === value} tabIndex={o.v === value ? 0 : -1} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Row({ icon, title, help, children, id }: { icon?: Parameters<typeof Icon>[0]['name']; title: string; help?: string; children?: ComponentChildren; id?: string }) {
  return (
    <div class="set-row">
      {icon && <span class="set-row-icon"><Icon name={icon} size={22} /></span>}
      <div class="set-row-text">
        <span class="set-row-title">{title}</span>
        {help && <span class="set-row-help" id={id}>{help}</span>}
      </div>
      {children && <div class="set-row-ctl">{children}</div>}
    </div>
  );
}

function ActionRow({ icon, title, help, onClick, danger, trailing }: { icon: ComponentChildren; title: string; help?: string; onClick: () => void; danger?: boolean; trailing?: ComponentChildren }) {
  return (
    <button type="button" class={`set-action ${danger ? 'is-danger' : ''}`} onClick={onClick}>
      <span class="set-row-icon">{icon}</span>
      <span class="set-row-text">
        <span class="set-row-title">{title}</span>
        {help && <span class="set-row-help">{help}</span>}
      </span>
      {trailing ?? <IconChevronRight size={18} class="set-chev" />}
    </button>
  );
}

/* ---------- page ---------- */
const isSyncUrl = (u: string) => /^https:\/\/script\.google(usercontent)?\.com\//.test(u) || /^http:\/\/127\.0\.0\.1[:/]/.test(u);

export default function Settings() {
  const s = settings.value;
  const st = syncState.value;
  const [url, setUrl] = useState(s.syncUrl);
  const [key, setKey] = useState(s.syncKey);
  const [urlErr, setUrlErr] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [sheet, setSheet] = useState<null | 'how' | 'install' | 'erase' | 'import'>(null);
  const [eraseStep, setEraseStep] = useState(1);
  const [note, setNote] = useState<{ text: string; undo?: number } | null>(null);
  const [preview, setPreview] = useState<{ text: string; parsed: ParsedCSV } | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const install = useInstall();

  // keep drafts in step when settings load/change from elsewhere (e.g. after init)
  useEffect(() => { setUrl(s.syncUrl); setKey(s.syncKey); }, [s.syncUrl, s.syncKey]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 8000); return () => clearTimeout(t); }, [note]);

  const configured = !!(s.syncUrl && s.syncKey);
  const dirty = url.trim() !== s.syncUrl || key.trim() !== s.syncKey;

  const connect = async () => {
    const u = url.trim();
    if (!isSyncUrl(u)) { setUrlErr(COPY.errors.syncUrlInvalid); return; }
    setUrlErr('');
    await updateSettings({ syncUrl: u, syncKey: key.trim() });
    await syncNow();
  };
  const disconnect = async () => { await updateSettings({ syncUrl: '', syncKey: '', remindersOn: false }); setUrl(''); setKey(''); };

  const statusText = () => {
    if (!configured) return COPY.sync.notConfigured;
    if (st === 'idle') return s.lastSyncAt ? COPY.settings.lastSynced(relTime(s.lastSyncAt)) : COPY.settings.neverSynced;
    return COPY.sync[st];
  };
  const statusTone = !configured ? 'off' : st === 'idle' ? 'ok' : st === 'syncing' ? 'busy' : 'warn';

  const setTheme = (theme: 'auto' | 'light' | 'dark') => {
    document.documentElement.dataset.theme = theme;
    void updateSettings({ theme });
  };

  const doExport = () => {
    const blob = new Blob([exportCSV()], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ketchup-${today()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    navigator.vibrate?.(10);
    setNote({ text: `${COPY.settings.exportDone}: ${T.exportRows(periods.value.length)}` });
  };

  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = parseCSV(text);
      if (!parsed.periods.length && !parsed.days.length) { setNote({ text: COPY.settings.importNothing }); return; }
      setPreview({ text, parsed });
      setSheet('import');
    } catch {
      setNote({ text: COPY.errors.importFailed });
    }
  };
  const confirmImport = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await importCSV(preview.text);
      navigator.vibrate?.(10);
      setNote({ text: COPY.settings.importDone(r.periods, r.days) + (r.skipped ? `. ${COPY.settings.importSkipped(r.skipped)}` : ''), undo: r.token ?? undefined });
    } catch {
      setNote({ text: COPY.errors.importFailed });
    }
    setBusy(false);
    setSheet(null);
    setPreview(null);
  };

  const erase = async () => {
    setBusy(true);
    try { if (!store.demo) await openDB('ketchup').clear(); localStorage.clear(); } catch { /* reload anyway */ }
    location.reload();
  };

  const closeSheet = () => setSheet(null);

  return (
    <main class="set" aria-labelledby="set-title">
      <h1 id="set-title" class="set-title">{COPY.settings.title}</h1>

      <Group id="g-sync" title={COPY.settings.sync}>
        <div class={`set-status is-${statusTone}`} role="status" aria-label={COPY.a11y.syncStatus}>
          <span class="set-status-dot" aria-hidden="true" />
          <span class="set-status-text">
            {configured && st === 'idle' && s.lastSyncAt ? <><strong>{T.connected}.</strong> {statusText()}</> : statusText()}
            {configured && pending.value > 0 && <span class="set-status-sub">{COPY.sync.pending(pending.value)}</span>}
            {st === 'unauthorized' && <span class="set-status-sub">{COPY.sync.unauthorizedHelp}</span>}
          </span>
        </div>
        <div class="set-field">
          <label for="set-url">{COPY.settings.syncUrl}</label>
          <input id="set-url" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} placeholder={T.urlPh} value={url}
            aria-invalid={urlErr ? 'true' : undefined} aria-describedby="set-url-help"
            onInput={(e) => { setUrl((e.currentTarget as HTMLInputElement).value); setUrlErr(''); }} />
          <p id="set-url-help" class={`set-help ${urlErr ? 'is-err' : ''}`}>{urlErr || COPY.settings.syncUrlHelp}</p>
        </div>
        <div class="set-field">
          <label for="set-key">{COPY.settings.syncKey}</label>
          <div class="set-input-wrap">
            <input id="set-key" type={(showKey ? 'text' : 'password') as 'password'} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} placeholder={T.keyPh} value={key}
              aria-describedby="set-key-help" onInput={(e) => setKey((e.currentTarget as HTMLInputElement).value)} />
            <button type="button" class="set-reveal" onClick={() => setShowKey(!showKey)} aria-pressed={showKey}>{showKey ? 'Hide' : 'Show'}</button>
          </div>
          <p id="set-key-help" class="set-help">{COPY.settings.syncKeyHelp}</p>
        </div>
        <div class="set-btns">
          {configured && !dirty ? (
            <button type="button" class="btn" onClick={() => void syncNow()} disabled={st === 'syncing'}>
              <IconSync size={20} class={st === 'syncing' ? 'is-spin' : ''} /> {COPY.settings.syncNow}
            </button>
          ) : (
            <button type="button" class="btn" onClick={() => void connect()} disabled={!url.trim() || !key.trim() || st === 'syncing'}>
              {configured ? T.saveAndSync : T.connect}
            </button>
          )}
          {configured && <button type="button" class="btn btn--quiet" onClick={() => void disconnect()}>{COPY.settings.syncDisconnect}</button>}
        </div>
        <ActionRow icon={<IconInfo size={22} />} title={T.howTo} help={COPY.settings.syncSetupHint} onClick={() => setSheet('how')} />
      </Group>

      <Group id="g-remind" title={COPY.settings.reminders}>
        <Row icon="bell" title={COPY.settings.remindersOn} help={configured ? COPY.settings.remindersHelp : `${COPY.settings.remindersHelp} ${COPY.settings.remindersNeedSync}`} id="h-remind">
          <Switch on={s.remindersOn && configured} disabled={!configured} onChange={(v) => void updateSettings({ remindersOn: v })} label={COPY.settings.remindersOn} describedBy="h-remind" />
        </Row>
      </Group>

      <Group id="g-cycle" title={COPY.settings.cycleSection}>
        <Row title={COPY.settings.cycleLength} help={COPY.settings.cycleLengthHelp}>
          <Stepper value={s.typicalCycleLength} min={20} max={45} label={COPY.settings.cycleLength} onChange={(n) => void updateSettings({ typicalCycleLength: n })} />
        </Row>
        <Row title={COPY.settings.periodLength} help={COPY.settings.periodLengthHelp}>
          <Stepper value={s.typicalPeriodLength} min={2} max={10} label={COPY.settings.periodLength} onChange={(n) => void updateSettings({ typicalPeriodLength: n })} />
        </Row>
        <Row title={COPY.settings.showFertile} help={`${COPY.settings.showFertileHelp} ${T.fertileDisclaimer}`} id="h-fertile">
          <Switch on={s.showFertile} onChange={(v) => void updateSettings({ showFertile: v })} label={COPY.settings.showFertile} describedBy="h-fertile" />
        </Row>
        <Row title={COPY.lowRisk.setting} help={COPY.lowRisk.settingHelp} id="h-lowrisk">
          <Switch on={s.showLowRisk} onChange={(v) => void updateSettings({ showLowRisk: v })} label={COPY.lowRisk.setting} describedBy="h-lowrisk" />
        </Row>
        {s.showLowRisk && <p class="set-honest">{COPY.lowRisk.honest}</p>}
      </Group>

      <Group id="g-look" title={COPY.settings.appearance}>
        <div class="set-row set-row--stack">
          <span class="set-row-title">{COPY.settings.theme}</span>
          <Segmented label={COPY.settings.theme} value={s.theme} onChange={setTheme}
            options={[{ v: 'auto', label: T.themeShort.auto }, { v: 'light', label: COPY.settings.themeLight }, { v: 'dark', label: COPY.settings.themeDark }]} />
          {s.theme === 'auto' && <span class="set-row-help">{COPY.settings.themeAuto}</span>}
        </div>
      </Group>

      <Group id="g-data" title={COPY.settings.data}>
        <ActionRow icon={<IconDownload size={22} />} title={COPY.settings.exportCsv} help={T.exportRows(periods.value.length) + (days.value.length ? ` · ${days.value.length} ${days.value.length === 1 ? 'day' : 'days'}` : '')} onClick={doExport} />
        <ActionRow icon={<IconUpload size={22} />} title={COPY.settings.importCsv} help={COPY.settings.importHelp} onClick={() => fileRef.current?.click()} />
        <input ref={fileRef} type="file" accept=".csv,text/csv" class="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={onFile} />
        {note && (
          <p class="set-note" role="status">
            <IconCheck size={18} />
            <span>{note.text}</span>
            {note.undo !== undefined && <button type="button" class="set-note-undo" onClick={() => { void undo(note.undo); setNote(null); }}>{T.undoLabel}</button>}
          </p>
        )}
        <ActionRow icon={<IconTrash size={22} />} title={COPY.settings.eraseAll} danger onClick={() => { setEraseStep(1); setSheet('erase'); }} />
      </Group>

      <Group id="g-install" title={COPY.settings.installTitle}>
        {install.kind === 'installed' ? (
          <Row title={T.installed} help={COPY.install.installedNote}><span class="set-ok"><IconCheck size={22} /></span></Row>
        ) : install.kind === 'prompt' ? (
          <Row title={COPY.install.title} help={T.installHelp}>
            <button type="button" class="btn" onClick={() => void install.prompt()}>{COPY.install.promptButton}</button>
          </Row>
        ) : install.kind === 'ios' ? (
          <div class="set-install"><p class="set-install-lead">{COPY.install.title}</p><InstallBody kind="ios" onPrompt={() => undefined} /></div>
        ) : (
          <ActionRow icon={<IconDownload size={22} />} title={COPY.install.title} help={T.installHelp} onClick={() => setSheet('install')} />
        )}
      </Group>

      <Group id="g-about" title={COPY.settings.about}>
        <div class="set-about">
          <p class="set-about-name display">{BRAND.name}</p>
          <p class="set-about-line">{T.madeFor}</p>
          <p class="set-about-meta">{COPY.settings.version(pkg.version)}</p>
          <p class="set-about-priv">{COPY.settings.privacyLine}</p>
        </div>
        <ActionRow icon={<IconInfo size={22} />} title={COPY.settings.replayIntro} onClick={() => void updateSettings({ onboarded: false })} />
      </Group>

      <Sheet open={sheet === 'how'} title={T.howToTitle} onClose={closeSheet}>
          <p class="set-sheet-lead">{T.howToIntro}</p>
          <ol class="set-how" role="list">
            {T.steps.map(([h, b], i) => (
              <li key={h}><span class="set-how-n display" aria-hidden="true">{i + 1}</span><div><strong>{h}</strong><p>{b}</p></div></li>
            ))}
          </ol>
          <p class="set-help">{T.howToFull}</p>
          <button type="button" class="btn set-wide" onClick={closeSheet}>{COPY.common.done}</button>
        </Sheet>

      <Sheet open={sheet === 'install'} title={COPY.install.title} onClose={closeSheet}>
          <InstallBody kind={install.kind} onPrompt={() => void install.prompt()} />
          <button type="button" class="btn set-wide" onClick={closeSheet}>{COPY.common.done}</button>
        </Sheet>

      <Sheet open={sheet === 'import' && !!preview} title={T.importTitle} onClose={closeSheet}>
        {preview && (<>
          <p class="set-sheet-lead"><strong>{T.importFound(preview.parsed.periods.length, preview.parsed.days.length)}</strong></p>
          {preview.parsed.skipped > 0 && <p class="set-help">{COPY.settings.importSkipped(preview.parsed.skipped)}</p>}
          <p class="set-help">{T.importMerge}</p>
          <div class="set-btns set-btns--end">
            <button type="button" class="btn btn--secondary" onClick={closeSheet}>{COPY.common.cancel}</button>
            <button type="button" class="btn" disabled={busy} onClick={() => void confirmImport()}>{T.importGo}</button>
          </div>
        </>)}
      </Sheet>

      <Sheet open={sheet === 'erase'} title={eraseStep === 1 ? COPY.settings.eraseConfirm : T.eraseStep2} onClose={closeSheet}>
          <p class="set-sheet-lead">{eraseStep === 1 ? COPY.settings.eraseConfirmBody : T.eraseStep2Body(periods.value.length, days.value.length)}</p>
          <div class="set-btns set-btns--end">
            <button type="button" class="btn btn--secondary" onClick={closeSheet}>{COPY.common.cancel}</button>
            {eraseStep === 1
              ? <button type="button" class="btn" onClick={() => setEraseStep(2)}>{T.eraseContinue}</button>
              : <button type="button" class="btn btn--danger" disabled={busy} onClick={() => void erase()}>{T.eraseGo}</button>}
          </div>
        </Sheet>
    </main>
  );
}
