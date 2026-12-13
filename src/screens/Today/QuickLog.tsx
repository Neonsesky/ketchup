import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import type { DayLog } from 'src/core/types';
import { days, saveDay, todayISO } from 'src/data/store';
import { DayEditor, blankDay } from 'src/ui/DayEditor';
import { IconCheck } from 'src/ui/icons';
const T = COPY.today.ui;

/** "How's today?" card. Every tap autosaves through saveDay; there is no save button. */
export function QuickLog() {
  const date = todayISO.value;
  const cur = () => days.value.find((d) => d.date === date) ?? blankDay(date);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const commit = (patch: Partial<DayLog>) => {
    void saveDay({ ...cur(), ...patch });
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 1800);
  };

  return (
    <section class="card quick" aria-labelledby="quick-h">
      <header class="quick__head">
        <h2 id="quick-h">{T.quickTitle}</h2>
        <span class={`quick__saved${saved ? ' quick__saved--on' : ''}`} role="status" aria-live="polite">
          <IconCheck size={14} />{saved ? T.saved : ''}
        </span>
      </header>
      <DayEditor value={cur()} onChange={commit} noteDelay={700} />
    </section>
  );
}
