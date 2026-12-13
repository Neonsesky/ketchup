import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { exportCSV, importCSV, periods, days, pending, settings, syncMessage, syncNow, syncState, undo, updateSettings, sendTestReminder, store } from 'src/data/store';
import { openDB } from 'src/data/db';
import { parseCSV, type ParsedCSV } from 'src/data/csv';
import { today } from 'src/core/dates';
import { COPY, BRAND } from 'src/brand';
import { Icon, IconBell, IconCheck, IconChevronRight, IconDownload, IconInfo, IconLock, IconSync, IconTrash, IconUpload } from 'src/ui/icons';
import pkg from '../../../package.json';
import { Sheet } from 'src/app/Sheet';
import { connectCheck } from 'src/data/connect';
import { vault } from 'src/security/instance';
import { PinSetup } from 'src/security/PinSetup';
import { PinPrompt } from 'src/security/PinPrompt';
import { biometricAvailable, enrollBiometric } from 'src/security/biometric';
import type { LockAfter } from 'src/security/vault';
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

const REMINDER_KINDS = ['due', 'late', 'checkin', 'end', 'lowrisk', 'comfort'] as const;
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'am' : 'pm'}`;

/* ---------- page ---------- */
const isSyncUrl = (u: string) => /^https:\/\/script\.google(usercontent)?\.com\//.test(u) || /^http:\/\/127\.0\.0\.1[:/]/.test(u);

export default function Settings() {
  const s = settings.value;
  const st = syncState.value;
  const [url, setUrl] = useState(s.syncUrl);
  const [key, setKey] = useState(s.syncKey);
  const [phone, setPhone] = useState(s.partnerPhone ?? '');
  const [urlErr, setUrlErr] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [sheet, setSheet] = useState<null | 'how' | 'install' | 'erase' | 'import' | 'pin-new' | 'pin-off' | 'pin-old' | 'pin-change' | 'pin-reveal'>(null);
  const [oldPin, setOldPin] = useState('');
  const [bioAvail, setBioAvail] = useState(false);
  const [verdict, setVerdict] = useState<{ text: string; ok: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const lock = vault.cfg.value;
  const [eraseStep, setEraseStep] = useState(1);
  const [note, setNote] = useState<{ text: string; undo?: number } | null>(null);
  const [preview, setPreview] = useState<{ text: string; parsed: ParsedCSV } | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const install = useInstall();
  useEffect(() => { void biometricAvailable().then(setBioAvail); }, []);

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
    setChecking(true);
    setVerdict(null);
    const res = await connectCheck({ url: u, key: key.trim() });
    setChecking(false);
    setVerdict({ text: res.message, ok: res.code === 'connected' });
    if (res.code !== 'connected') return;
    await updateSettings({ syncUrl: u, syncKey: key.trim() });
    await syncNow();
  };
  const disconnect = async () => { await updateSettings({ syncUrl: '', syncKey: '', remindersOn: false }); setUrl(''); setKey(''); setVerdict(null); setShowKey(false); };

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
            {configured && (st === 'error' || st === 'locked' || st === 'unauthorized') && syncMessage.value && <span class="set-status-sub">{COPY.sync.reasonLabel}: {syncMessage.value}</span>}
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
            <button type="button" class="set-reveal" onClick={() => { if (showKey) setShowKey(false); else if (lock) setSheet('pin-reveal'); else setShowKey(true); }} aria-pressed={showKey}>{showKey ? 'Hide' : 'Show'}</button>
          </div>
          <p id="set-key-help" class="set-help">{COPY.settings.syncKeyHelp}</p>
        </div>
        {(verdict || checking) && <p class={`set-help set-verdict ${verdict && !verdict.ok ? 'is-err' : ''}`} role="status">{checking ? COPY.lock.connect.checking : verdict?.text}</p>}
        <div class="set-btns">
          {configured && !dirty ? (
            <button type="button" class="btn" onClick={() => void syncNow()} disabled={st === 'syncing'}>
              <IconSync size={20} class={st === 'syncing' ? 'is-spin' : ''} /> {COPY.settings.syncNow}
            </button>
          ) : (
            <button type="button" class="btn" onClick={() => void connect()} disabled={!url.trim() || !key.trim() || st === 'syncing' || checking}>
              {configured ? T.saveAndSync : T.connect}
            </button>
          )}
          {configured && <button type="button" class="btn btn--quiet" onClick={() => void disconnect()}>{COPY.settings.syncDisconnect}</button>}
        </div>
        <ActionRow icon={<IconInfo size={22} />} title={T.howTo} help={COPY.settings.syncSetupHint} onClick={() => setSheet('how')} />
      </Group>

      <Group id="g-lock" title={COPY.lock.settings.group}>
        <Row icon="lock" title={COPY.lock.settings.toggle} help={store.demo ? COPY.lock.settings.demoNote : COPY.lock.settings.toggleHelp} id="h-lock">
          <Switch on={!!lock} disabled={store.demo} onChange={(v) => setSheet(v ? 'pin-new' : 'pin-off')} label={COPY.lock.settings.toggle} describedBy="h-lock" />
        </Row>
        {lock && (<>
          <ActionRow icon={<IconLock size={22} />} title={COPY.lock.settings.change} onClick={() => setSheet('pin-old')} />
          <div class="set-row set-row--stack">
            <span class="set-row-title" id="lock-after-l">{COPY.lock.settings.after}</span>
            <Segmented label={COPY.lock.settings.after} value={String(lock.after)} onChange={(v) => vault.setAfter(Number(v) as LockAfter)}
              options={[0, 60, 300].map((n) => ({ v: String(n), label: COPY.lock.settings.afterOptions[n as 0 | 60 | 300] }))} />
          </div>
          {bioAvail && (
            <Row title={COPY.lock.settings.bio} help={COPY.lock.settings.bioHelp} id="h-bio">
              <Switch on={!!lock.bio} label={COPY.lock.settings.bio} describedBy="h-bio" onChange={async (v) => {
                if (!v) { vault.setBio(null); return; }
                const id = await enrollBiometric();
                if (id) vault.setBio(id); else setNote({ text: COPY.lock.settings.bioFail });
              }} />
            </Row>
          )}
          <ActionRow icon={<IconLock size={22} />} title={COPY.lock.settings.lockNow} onClick={() => vault.lock()} />
        </>)}
      </Group>

      <Group id="g-remind" title={COPY.settings.reminders}>
        <Row icon="bell" title={COPY.settings.remindersOn} help={configured ? COPY.settings.remindersHelp : `${COPY.settings.remindersHelp} ${COPY.settings.remindersNeedSync}`} id="h-remind">
          <Switch on={s.remindersOn && configured} disabled={!configured} onChange={(v) => void updateSettings({ remindersOn: v })} label={COPY.settings.remindersOn} describedBy="h-remind" />
        </Row>
        {s.remindersOn && configured && (<>
          <Row title={COPY.settings.remindersTime} help={COPY.settings.remindersTimeHelp} id="h-remind-time">
            <select class="set-select" aria-label={COPY.settings.remindersTime} aria-describedby="h-remind-time" value={s.reminderHour}
              onChange={(e) => void updateSettings({ reminderHour: Number((e.currentTarget as HTMLSelectElement).value) })}>
              {Array.from({ length: 24 }, (_, h) => <option value={h}>{hourLabel(h)}</option>)}
            </select>
          </Row>
          {REMINDER_KINDS.map((k) => {
            const [title, example, extra] = COPY.settings.remindersKinds[k];
            return (
              <Row title={title} help={[example ? COPY.settings.remindersExample(example) : '', extra].filter(Boolean).join(' ')} id={`h-rk-${k}`}>
                <Switch on={s.reminderKinds[k]} label={title} describedBy={`h-rk-${k}`}
                  onChange={(v) => void updateSettings({ reminderKinds: { ...s.reminderKinds, [k]: v } })} />
              </Row>
            );
          })}
          {s.reminderKinds.comfort && (
            <Row title={COPY.settings.partnerPhone} help={COPY.settings.partnerPhoneHelp} id="h-partner-phone">
              <input class="set-select" type="tel" inputMode="tel" autoComplete="off" aria-label={COPY.settings.partnerPhone} aria-describedby="h-partner-phone"
                placeholder={COPY.settings.partnerPhonePh} value={phone} maxLength={25}
                onInput={(e) => setPhone((e.currentTarget as HTMLInputElement).value)}
                onBlur={() => { const v = phone.trim(); if (v !== s.partnerPhone) void updateSettings({ partnerPhone: v }); }} />
            </Row>
          )}
          <ActionRow icon={<IconBell size={22} />} title={COPY.settings.remindersTest} help={COPY.settings.remindersTestHelp} trailing={<span />}
            onClick={async () => {
              const r = await sendTestReminder();
              setNote({ text: r.ok ? COPY.settings.remindersTestSent : r.message });
            }} />
          <div class="set-honest">
            <strong>{COPY.settings.remindersSetupTitle}</strong>
            <p>{COPY.settings.remindersSetupPhone}</p>
            <p>{COPY.settings.remindersSetupAndroid}</p>
          </div>
        </>)}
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

      <Sheet open={sheet === 'pin-new' || sheet === 'pin-change'} title={COPY.lock.setupTitle} onClose={closeSheet}>
        {(sheet === 'pin-new' || sheet === 'pin-change') && (
          <PinSetup onDone={(pin) => {
            const done = sheet === 'pin-new'
              ? vault.setupPin(pin).then(() => COPY.lock.settings.on)
              : vault.changePin(oldPin, pin).then(() => COPY.lock.settings.changed);
            void done.then((text) => { setNote({ text }); setOldPin(''); closeSheet(); });
          }} />
        )}
      </Sheet>
      <PinPrompt open={sheet === 'pin-off'} title={COPY.lock.settings.offTitle} onClose={closeSheet}
        check={(p) => vault.removePin(p)} onOk={() => { setNote({ text: COPY.lock.settings.off }); closeSheet(); }} />
      <PinPrompt open={sheet === 'pin-old'} title={COPY.lock.settings.oldTitle} onClose={closeSheet}
        onOk={(p) => { setOldPin(p); setSheet('pin-change'); }} />
      <PinPrompt open={sheet === 'pin-reveal'} title={COPY.lock.settings.revealTitle} onClose={closeSheet}
        onOk={() => { setShowKey(true); closeSheet(); }} />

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
