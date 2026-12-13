import { useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import type { DayLog, Flow, ISODate, Mood, Symptom } from 'src/core/types';
import { Icon } from 'src/ui/icons';

const FLOWS: Flow[] = ['spotting', 'light', 'medium', 'heavy'];
const MOODS: Mood[] = ['great', 'good', 'meh', 'low', 'awful'];
const SYMPTOMS: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];

export const blankDay = (date: ISODate): DayLog => ({ date, flow: null, symptoms: [], mood: null, note: '', updated_at: '', deleted: false });

export const sameDay = (a: DayLog, b: DayLog) =>
  a.flow === b.flow && a.mood === b.mood && a.note === b.note && a.symptoms.join() === b.symptoms.join();

interface Props { value: DayLog; onChange: (d: DayLog) => void }

/** Calendar's own chip editor. TODO(W3a): unify with the Today screen's chips. */
export function DayEditor({ value, onChange }: Props) {
  const [id] = useState(() => Math.random().toString(36).slice(2, 8));
  const toggleSym = (s: Symptom) =>
    onChange({ ...value, symptoms: value.symptoms.includes(s) ? value.symptoms.filter((x) => x !== s) : [...value.symptoms, s] });
  return (
    <div class="cal-editor">
      <fieldset class="cal-fs">
        <legend>{COPY.today.flowLabel}</legend>
        <div class="cal-chips">
          {FLOWS.map((f) => (
            <button type="button" key={f} class="cal-chip" aria-pressed={value.flow === f} onClick={() => onChange({ ...value, flow: value.flow === f ? null : f })}>
              <Icon name={f} size={20} />{COPY.flow[f]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset class="cal-fs">
        <legend>{COPY.today.symptomsLabel}</legend>
        <div class="cal-chips">
          {SYMPTOMS.map((s) => (
            <button type="button" key={s} class="cal-chip" aria-pressed={value.symptoms.includes(s)} onClick={() => toggleSym(s)}>
              <Icon name={s} size={20} />{COPY.symptom[s]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset class="cal-fs">
        <legend>{COPY.today.moodLabel}</legend>
        <div class="cal-chips">
          {MOODS.map((m) => (
            <button type="button" key={m} class="cal-chip" aria-pressed={value.mood === m} onClick={() => onChange({ ...value, mood: value.mood === m ? null : m })}>
              <Icon name={m} size={20} />{COPY.mood[m]}
            </button>
          ))}
        </div>
      </fieldset>
      <div class="cal-fs">
        <label class="cal-legend" for={`n-${id}`}>{COPY.today.noteLabel}</label>
        <textarea id={`n-${id}`} class="cal-note" rows={2} value={value.note} placeholder={COPY.today.notePlaceholder} onInput={(e) => onChange({ ...value, note: (e.target as HTMLTextAreaElement).value })} />
      </div>
    </div>
  );
}
