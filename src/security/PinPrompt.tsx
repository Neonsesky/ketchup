import { Sheet } from 'src/app/Sheet';
import { COPY } from 'src/brand';
import { PinEntry } from './PinEntry';
import { vault } from './instance';
import type { CheckResult } from './vault';

/** Sheet that asks for the current PIN before a sensitive action (show passphrase, change/turn off PIN). */
export function PinPrompt({ open, title, onClose, check, onOk }: {
  open: boolean; title: string; onClose: () => void;
  check?: (pin: string) => Promise<CheckResult>; onOk: (pin: string) => void;
}) {
  const len = vault.cfg.value?.len ?? 4;
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      {open && <PinEntry len={len} initialWait={vault.waitMs()} check={check ?? ((p) => vault.verify(p))} onOk={onOk} />}
      <p class="pin-btns"><button type="button" class="btn btn--secondary" onClick={onClose}>{COPY.common.cancel}</button></p>
    </Sheet>
  );
}
