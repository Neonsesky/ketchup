import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import type { DayLog, Flow, Mood, Symptom } from 'src/core/types';
import { days, saveDay, todayISO } from 'src/data/store';
import { Icon, IconCheck, IconEdit } from 'src/ui/icons';
import { T } from './strings';

const FLOWS: Flow[] = ['spotting', 'light', 'medium', 'heavy'];
const SYMPTOMS: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];
const MOODS: Mood[] = ['great', 'good', 'meh', 'low', 'awful'];

const blank = (date: string): DayLog => ({ date, flow: null, symptoms: [], mood: null, note: '', updated_at: '', deleted: false });

/** "How's today?" card. Every tap autosaves through saveDay; there is no save button. */
export function QuickLog() {
  const date = todayISO.value;
  const cur = () => days.value.find((d) => d.date === date) ?? blank(date);
  const day = cur();

  const [saved, setSaved] = useState(false);
  const [noteOpen, setNoteOpen] = useState(!!day.note);
  const [note, setNote] = useState(day.note);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pendingNote = useRef<string | null>(null);

  const flash = () => {
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 1800);
  };
  const commit = (patch: Partial<DayLog>) => {
    void saveDay({ ...cur(), ...patch });
    flash();
  };
  const flushNote = () => {
    clearTimeout(noteTimer.current);
    if (pendingNote.current !== null) { const v = pendingNote.current; pendingNote.current = null; commit({ note: v.trim() }); }
  };
  useEffect(() => () => { clearTimeout(savedTimer.current); flushNote(); }, []);
  // adopt note changes that arrive from sync / undo when the user isn't typing
  useEffect(() => { if (pendingNote.current === null) setNote(day.note); }, [day.note]);

  const toggleSymptom = (s: Symptom) =>
    commit({ symptoms: day.symptoms.includes(s) ? day.symptoms.filter((x) => x !== s) : [...day.symptoms, s] });

  return (
    <section class="card quick" aria-labelledby="quick-h">
      <header class="quick__head">
        <h2 id="quick-h">{T.quickTitle}</h2>
        <span class={`quick__saved${saved ? ' quick__saved--on' : ''}`} role="status" aria-live="polite">
          <IconCheck size={14} />{saved ? T.saved : ''}
        </span>
      </header>

      <div class="quick__group" role="group" aria-labelledby="q-flow">
        <p class="quick__label" id="q-flow">{COPY.today.flowLabel}</p>
        <div class="quick__grid quick__grid--4">
          {FLOWS.map((f) => (
            <button key={f} class="chip chip--tile" aria-pressed={day.flow === f} onClick={() => commit({ flow: day.flow === f ? null : f })}>
              <Icon name={f} size={28} />
              <span>{COPY.flow[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <div class="quick__group" role="group" aria-labelledby="q-sym">
        <p class="quick__label" id="q-sym">{COPY.today.symptomsLabel}</p>
        <div class="quick__wrap">
          {SYMPTOMS.map((s) => (
            <button key={s} class="chip chip--pill" aria-pressed={day.symptoms.includes(s)} onClick={() => toggleSymptom(s)}>
              <Icon name={s} size={20} />
              <span>{COPY.symptom[s]}</span>
            </button>
          ))}
        </div>
      </div>

      <div class="quick__group" role="group" aria-labelledby="q-mood">
        <p class="quick__label" id="q-mood">{COPY.today.moodLabel}</p>
        <div class="quick__grid quick__grid--5">
          {MOODS.map((m) => (
            <button key={m} class="chip chip--tile chip--mood" aria-pressed={day.mood === m} onClick={() => commit({ mood: day.mood === m ? null : m })}>
              <Icon name={m} size={30} />
              <span>{COPY.mood[m]}</span>
            </button>
          ))}
        </div>
      </div>

      <div class="quick__group">
        {noteOpen ? (
          <>
            <label class="quick__label" for="q-note">{COPY.today.noteLabel}</label>
            <textarea id="q-note" class="quick__note" rows={3} maxLength={500} placeholder={COPY.today.notePlaceholder} value={note} autofocus={!day.note}
              onInput={(e) => {
                const v = (e.currentTarget as HTMLTextAreaElement).value;
                setNote(v); pendingNote.current = v;
                clearTimeout(noteTimer.current);
                noteTimer.current = setTimeout(flushNote, 700);
              }}
              onBlur={flushNote} />
          </>
        ) : (
          <button class="btn btn--quiet quick__addnote" onClick={() => setNoteOpen(true)}>
            <IconEdit size={20} />{T.addNote}
          </button>
        )}
      </div>
    </section>
  );
}
