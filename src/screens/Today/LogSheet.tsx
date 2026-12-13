import { useEffect, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { addDays } from 'src/core/dates';
import { fmtShort } from 'src/core/dates';
import type { ISODate } from 'src/core/types';
import { logEnd, logStart, todayISO } from 'src/data/store';
import { Sheet } from 'src/app/Sheet';
import { haptic, showToast } from 'src/app/toast';
import { pickLine } from 'src/eggs/logic';
import { IconCalendar, IconCheck, IconChevronRight } from 'src/ui/icons';
const T = COPY.today.ui;
let lastDayOne = -1;

export type LogMode = 'start' | 'end';

interface Props { mode: LogMode; open: boolean; onClose: () => void; /** Earliest allowed date (the open period's start) when ending. */ min?: ISODate | null }

export function LogSheet({ mode, open, onClose, min }: Props) {
  const today = todayISO.value;
  const yesterday = addDays(today, -1);
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!open) { setPicking(false); setDate(''); setBusy(false); } }, [open]);

  const confirm = async (d: ISODate) => {
    if (busy) return;
    setBusy(true);
    haptic();
    if (mode === 'start') {
      const t = await logStart(d);
      const sweet = pickLine(COPY.eggs.dayOne, lastDayOne);
      lastDayOne = sweet.index;
      showToast(sweet.line, { undo: t });
    } else {
      const t = await logEnd(d);
      showToast(d === today ? COPY.toast.ended : COPY.toast.endedOn(fmtShort(d)), { undo: t });
    }
    onClose();
  };

  const yesterdayOk = !min || yesterday >= min;
  const dateOk = !!date && date <= today && (!min || date >= min);

  return (
    <Sheet open={open} onClose={onClose} title={mode === 'start' ? COPY.today.startSheetTitle : COPY.today.endSheetTitle}>
      {mode === 'start' && <p class="logsheet__sub">{COPY.today.startSheetSub}</p>}
      <div class="logsheet__opts" role="group">
        <button class="logopt logopt--main" onClick={() => void confirm(today)} disabled={busy}>
          <span class="logopt__t">{COPY.common.today}</span>
          <span class="logopt__d">{fmtShort(today)}</span>
          <IconCheck size={20} />
        </button>
        <button class="logopt" onClick={() => void confirm(yesterday)} disabled={busy || !yesterdayOk}>
          <span class="logopt__t">{COPY.common.yesterday}</span>
          <span class="logopt__d">{fmtShort(yesterday)}</span>
          <IconChevronRight size={20} />
        </button>
        <button class="logopt" aria-expanded={picking} onClick={() => setPicking((v) => !v)} disabled={busy}>
          <span class="logopt__t">{T.pickDate}</span>
          <span class="logopt__d"><IconCalendar size={20} /></span>
          <IconChevronRight size={20} class={picking ? 'logopt__chev--open' : ''} />
        </button>
      </div>
      {picking && (
        <div class="logsheet__pick">
          <label class="logsheet__label" for="log-date">{T.dateLabel}</label>
          <input id="log-date" class="logsheet__date" type="date" max={today} min={min ?? undefined} value={date}
            onInput={(e) => setDate((e.currentTarget as HTMLInputElement).value)} />
          <button class="btn" disabled={!dateOk || busy} onClick={() => void confirm(date)}>{T.logIt}</button>
        </div>
      )}
    </Sheet>
  );
}
