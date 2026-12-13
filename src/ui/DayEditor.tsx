import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import type { DayLog, Flow, ISODate, Mood, Symptom } from 'src/core/types';
import { Icon, IconEdit } from 'src/ui/icons';
import './DayEditor.css';

const FLOWS: Flow[] = ['spotting', 'light', 'medium', 'heavy'];
const SYMPTOMS: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];
const MOODS: Mood[] = ['great', 'good', 'meh', 'low', 'awful'];

export const blankDay = (date: ISODate): DayLog => ({ date, flow: null, symptoms: [], mood: null, note: '', updated_at: '', deleted: false });

export const sameDay = (a: DayLog, b: DayLog) =>
  a.flow === b.flow && a.mood === b.mood && a.note === b.note && a.symptoms.join() === b.symptoms.join();

interface Props {
  value: DayLog;
  /** Called with just what changed. */
  onChange: (patch: Partial<DayLog>) => void;
  /** Debounce note typing (ms) for autosaving callers; flushes on blur/unmount. Omit for immediate. */
  noteDelay?: number;
}

/** The one flow / symptoms / mood / note editor, used by the Today card and the Calendar day sheet. */
export function DayEditor({ value, onChange, noteDelay }: Props) {
  const T = COPY.today;
  const [noteOpen, setNoteOpen] = useState(!!value.note);
  const [note, setNote] = useState(value.note);
  const SYM_SHOWN = 4;
  const hiddenSelected = SYMPTOMS.slice(SYM_SHOWN).some((x) => value.symptoms.includes(x));
  const [symOpen, setSymOpen] = useState(hiddenSelected);
  const symList = symOpen || hiddenSelected ? SYMPTOMS : SYMPTOMS.slice(0, SYM_SHOWN);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<string | null>(null);
  const emit = useRef(onChange);
  emit.current = onChange;

  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current !== null) { const v = pending.current; pending.current = null; emit.current({ note: v.trim() }); }
  };
  useEffect(() => flush, []);
  // adopt note changes that arrive from sync / undo while the user isn't typing
  useEffect(() => { if (pending.current === null) { setNote(value.note); if (value.note) setNoteOpen(true); } }, [value.note]);

  const toggleSymptom = (s: Symptom) =>
    onChange({ symptoms: value.symptoms.includes(s) ? value.symptoms.filter((x) => x !== s) : [...value.symptoms, s] });

  return (
    <div class="dayed">
      <div class="dayed__group" role="group" aria-labelledby="de-flow">
        <p class="dayed__label" id="de-flow">{T.flowLabel}</p>
        <div class="dayed__grid dayed__grid--4">
          {FLOWS.map((f) => (
            <button type="button" key={f} class="chip chip--tile" aria-pressed={value.flow === f} onClick={() => onChange({ flow: value.flow === f ? null : f })}>
              <Icon name={f} size={28} />
              <span>{COPY.flow[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <div class="dayed__group" role="group" aria-labelledby="de-sym">
        <p class="dayed__label" id="de-sym">{T.symptomsLabel}</p>
        <div class="dayed__wrap">
          {symList.map((s) => (
            <button type="button" key={s} class="chip chip--pill" aria-pressed={value.symptoms.includes(s)} onClick={() => toggleSymptom(s)}>
              <Icon name={s} size={20} />
              <span>{COPY.symptom[s]}</span>
            </button>
          ))}
          {!hiddenSelected && (
            <button type="button" class="chip chip--pill chip--more" aria-expanded={symOpen} onClick={() => setSymOpen(!symOpen)}>
              {symOpen ? T.fewerSymptoms : T.moreSymptoms}
            </button>
          )}
        </div>
      </div>

      <div class="dayed__group" role="group" aria-labelledby="de-mood">
        <p class="dayed__label" id="de-mood">{T.moodLabel}</p>
        <div class="dayed__grid dayed__grid--5">
          {MOODS.map((m) => (
            <button type="button" key={m} class="chip chip--tile" aria-pressed={value.mood === m} onClick={() => onChange({ mood: value.mood === m ? null : m })}>
              <Icon name={m} size={30} />
              <span>{COPY.mood[m]}</span>
            </button>
          ))}
        </div>
      </div>

      <div class="dayed__group">
        {noteOpen ? (
          <>
            <label class="dayed__label" for="de-note">{T.noteLabel}</label>
            <textarea id="de-note" class="dayed__note" rows={3} maxLength={500} placeholder={T.notePlaceholder} value={note} autofocus={!value.note}
              onInput={(e) => {
                const v = (e.currentTarget as HTMLTextAreaElement).value;
                setNote(v);
                if (noteDelay === undefined) { emit.current({ note: v }); return; }
                pending.current = v;
                clearTimeout(timer.current);
                timer.current = setTimeout(flush, noteDelay);
              }}
              onBlur={flush} />
          </>
        ) : (
          <button type="button" class="btn btn--quiet dayed__addnote" onClick={() => setNoteOpen(true)}>
            <IconEdit size={20} />{COPY.today.ui.addNote}
          </button>
        )}
      </div>
    </div>
  );
}
