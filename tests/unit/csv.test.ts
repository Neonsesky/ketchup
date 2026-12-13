import { describe, it, expect } from 'vitest';
import { toCSV, parseCSV } from 'src/data/csv';
import { mk } from './helpers';
import type { DayLog } from 'src/core/types';

const day = (date: string, extra: Partial<DayLog> = {}): DayLog => ({
  date, flow: null, symptoms: [], mood: null, note: '', updated_at: '2026-01-01T00:00:00.000Z', deleted: false, ...extra,
});

describe('csv export', () => {
  it('writes periods and days, skipping deleted', () => {
    const csv = toCSV(
      [mk('2026-01-01', '2026-01-05', { note: 'ok' }), mk('2026-02-01', null, { deleted: true })],
      [day('2026-01-02', { flow: 'heavy', mood: 'low', symptoms: ['cramps', 'tired'] }), day('2026-01-03', { deleted: true })],
    );
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('type,start,end,date,flow,mood,symptoms,note');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('period,2026-01-01,2026-01-05,,,,,ok');
    expect(lines[2]).toBe('day,,,2026-01-02,heavy,low,cramps|tired,');
  });
  it('quotes commas, quotes and newlines in notes', () => {
    const csv = toCSV([mk('2026-01-01', '2026-01-05', { note: 'a, "b"\nc' })], []);
    expect(csv).toContain('"a, ""b""\nc"');
  });
  it('neutralises spreadsheet formulas in notes', () => {
    expect(toCSV([mk('2026-01-01', null, { note: '=1+1' })], [])).toContain("'=1+1");
  });
});

describe('csv import', () => {
  it('round-trips our own export', () => {
    const ps = [mk('2026-01-01', '2026-01-05', { note: 'a, "b"\nc' }), mk('2026-02-01', null)];
    const ds = [day('2026-01-02', { flow: 'light', mood: 'good', symptoms: ['acne'], note: "=x" })];
    const r = parseCSV(toCSV(ps, ds));
    expect(r.periods).toEqual([
      { start: '2026-01-01', end: '2026-01-05', note: 'a, "b"\nc' },
      { start: '2026-02-01', end: null, note: '' },
    ]);
    expect(r.days).toEqual([{ date: '2026-01-02', flow: 'light', mood: 'good', symptoms: ['acne'], note: '=x' }]);
  });
  it('reads a simple start,end file', () => {
    const r = parseCSV('start,end\n2025-11-02,2025-11-06\n2025-12-01,2025-12-05\n');
    expect(r.periods).toHaveLength(2);
    expect(r.periods[1]).toMatchObject({ start: '2025-12-01', end: '2025-12-05' });
  });
  it('is tolerant of header names, BOM, CRLF and semicolons', () => {
    const r = parseCSV('\uFEFFPeriod Start;Period End\r\n2025-11-02;2025-11-06\r\n');
    expect(r.periods).toEqual([{ start: '2025-11-02', end: '2025-11-06', note: '' }]);
  });
  it('accepts a headerless two-column file', () => {
    expect(parseCSV('2025-11-02,2025-11-06\n2025-12-01,\n').periods).toEqual([
      { start: '2025-11-02', end: '2025-11-06', note: '' },
      { start: '2025-12-01', end: null, note: '' },
    ]);
  });
  it('reads day-first and slash dates', () => {
    const r = parseCSV('start,end\n02/11/2025,06/11/2025\n2025/12/01,2025/12/05');
    expect(r.periods[0]).toMatchObject({ start: '2025-11-02', end: '2025-11-06' });
    expect(r.periods[1]).toMatchObject({ start: '2025-12-01' });
  });
  it('treats month-first when the second part is over 12', () => {
    expect(parseCSV('start,end\n11/25/2025,11/29/2025').periods[0]).toMatchObject({ start: '2025-11-25' });
  });
  it('groups a one-row-per-day file into periods', () => {
    const r = parseCSV('date,flow\n2025-11-02,heavy\n2025-11-03,medium\n2025-11-04,light\n2025-12-01,light\n');
    expect(r.periods).toEqual([
      { start: '2025-11-02', end: '2025-11-04', note: '' },
      { start: '2025-12-01', end: '2025-12-01', note: '' },
    ]);
  });
  it('skips bad rows and counts them', () => {
    const r = parseCSV('start,end\n2025-11-02,2025-11-06\nnot a date,\n2025-02-30,2025-03-01\n');
    expect(r.periods).toHaveLength(1);
    expect(r.skipped).toBe(2);
  });
  it('swaps an end that precedes the start', () => {
    expect(parseCSV('start,end\n2025-11-06,2025-11-02').periods[0]).toMatchObject({ start: '2025-11-02', end: '2025-11-06' });
  });
  it('returns nothing for empty input', () => {
    expect(parseCSV('')).toEqual({ periods: [], days: [], skipped: 0 });
  });
});
