import { addDays, isValidISO } from 'src/core/dates';
import type { DayLog, Flow, ISODate, Mood, Period, Symptom } from 'src/core/types';

export interface ImportedPeriod { start: ISODate; end: ISODate | null; note: string }
export interface ImportedDay { date: ISODate; flow: Flow | null; mood: Mood | null; symptoms: Symptom[]; note: string }
export interface ParsedCSV { periods: ImportedPeriod[]; days: ImportedDay[]; skipped: number }

const FLOWS: Flow[] = ['spotting', 'light', 'medium', 'heavy'];
const MOODS: Mood[] = ['great', 'good', 'meh', 'low', 'awful'];
const SYMPTOMS: Symptom[] = ['cramps', 'headache', 'bloating', 'tender', 'acne', 'tired', 'cravings', 'backache'];

const HEADER = 'type,start,end,date,flow,mood,symptoms,note';

// ---------- export ----------

function cell(v: string): string {
  // Neutralise spreadsheet formulas (CSV injection); import strips this marker again.
  if (/^[=+\-@]/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCSV(periods: Period[], days: DayLog[]): string {
  const rows = [HEADER];
  for (const p of [...periods].filter((p) => !p.deleted).sort((a, b) => a.start.localeCompare(b.start))) {
    rows.push(['period', p.start, p.end ?? '', '', '', '', '', cell(p.note)].join(','));
  }
  for (const d of [...days].filter((d) => !d.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push(['day', '', '', d.date, d.flow ?? '', d.mood ?? '', d.symptoms.join('|'), cell(d.note)].join(','));
  }
  return rows.join('\n') + '\n';
}

// ---------- import ----------

function splitRows(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  for (const ch of firstLine) if (ch in counts) counts[ch as keyof typeof counts]++;
  const delim = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as string;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

/** ISO, Y/M/D, or D/M/Y (M/D/Y only when the second part can't be a month). Returns null if not a real date. */
function parseDate(raw: string | undefined): ISODate | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  let iso: string | null = null;
  if (m) iso = `${m[1]}-${p(+m[2])}-${p(+m[3])}`;
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) {
    const a = +m[1], b = +m[2];
    iso = b > 12 ? `${m[3]}-${p(a)}-${p(b)}` : `${m[3]}-${p(b)}-${p(a)}`;
  }
  return iso && isValidISO(iso) ? iso : null;
}

const unformula = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);
const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z]+/g, '');

function findCol(header: string[], names: string[]): number {
  return header.findIndex((h) => names.includes(norm(h)));
}

export function parseCSV(text: string): ParsedCSV {
  const out: ParsedCSV = { periods: [], days: [], skipped: 0 };
  const rows = splitRows(text);
  if (rows.length === 0) return out;

  const headerless = parseDate(rows[0][0]) !== null;
  const header = headerless ? [] : rows[0];
  const body = headerless ? rows : rows.slice(1);

  const iType = findCol(header, ['type']);
  const iStart = headerless ? 0 : findCol(header, ['start', 'startdate', 'periodstart', 'periodstartdate', 'from', 'begin']);
  const iEnd = headerless ? 1 : findCol(header, ['end', 'enddate', 'periodend', 'periodenddate', 'to']);
  const iDate = findCol(header, ['date', 'day', 'cycleday', 'daydate']);
  const iFlow = findCol(header, ['flow', 'bleeding']);
  const iMood = findCol(header, ['mood']);
  const iSym = findCol(header, ['symptoms']);
  const iNote = findCol(header, ['note', 'notes']);
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');

  const dayOnly: ISODate[] = [];

  for (const r of body) {
    if (iType >= 0) {
      const t = get(r, iType).toLowerCase();
      if (t === 'period') {
        const s = parseDate(get(r, iStart));
        if (!s) { out.skipped++; continue; }
        const e = parseDate(get(r, iEnd));
        const [a, b] = e && e < s ? [e, s] : [s, e];
        out.periods.push({ start: a, end: b, note: unformula(get(r, iNote)) });
      } else if (t === 'day') {
        const d = parseDate(get(r, iDate));
        if (!d) { out.skipped++; continue; }
        const flow = get(r, iFlow).toLowerCase();
        const mood = get(r, iMood).toLowerCase();
        out.days.push({
          date: d,
          flow: (FLOWS as string[]).includes(flow) ? (flow as Flow) : null,
          mood: (MOODS as string[]).includes(mood) ? (mood as Mood) : null,
          symptoms: get(r, iSym).split('|').filter((s): s is Symptom => (SYMPTOMS as string[]).includes(s)),
          note: unformula(get(r, iNote)),
        });
      } else out.skipped++;
      continue;
    }
    if (iStart >= 0) {
      const s = parseDate(get(r, iStart));
      if (!s) { out.skipped++; continue; }
      const e = parseDate(get(r, iEnd));
      const [a, b] = e && e < s ? [e, s] : [s, e];
      out.periods.push({ start: a, end: b, note: unformula(get(r, iNote)) });
    } else if (iDate >= 0) {
      const d = parseDate(get(r, iDate));
      if (!d) { out.skipped++; continue; }
      const flow = get(r, iFlow).toLowerCase();
      if (iFlow < 0 || (FLOWS as string[]).includes(flow)) dayOnly.push(d);
    } else out.skipped++;
  }

  // One-row-per-day export: consecutive flow days become one period.
  if (dayOnly.length) {
    const sorted = [...new Set(dayOnly)].sort();
    let start = sorted[0], prev = sorted[0];
    for (const d of sorted.slice(1)) {
      if (d !== addDays(prev, 1)) { out.periods.push({ start, end: prev, note: '' }); start = d; }
      prev = d;
    }
    out.periods.push({ start, end: prev, note: '' });
  }
  return out;
}
