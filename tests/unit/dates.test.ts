import { describe, it, expect } from 'vitest';
import { today, addDays, diffDays, fmtShort, fmtLong, monthMatrix, isValidISO } from 'src/core/dates';

describe('dates', () => {
  it('today() returns local YYYY-MM-DD', () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('addDays crosses month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('handles leap years', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
  it('diffDays is b minus a', () => {
    expect(diffDays('2026-01-01', '2026-01-11')).toBe(10);
    expect(diffDays('2026-01-11', '2026-01-01')).toBe(-10);
  });
  it('is DST safe in any timezone (US + EU transitions)', () => {
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2);
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    expect(diffDays('2026-10-31', '2026-11-02')).toBe(2);
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
    expect(diffDays('2026-01-01', addDays('2026-01-01', 400))).toBe(400);
  });
  it('fmtShort and fmtLong', () => {
    expect(fmtShort('2026-01-09')).toBe('Jan 9');
    expect(fmtLong('2026-01-09')).toBe('Fri 9 January');
  });
  it('isValidISO rejects bad dates', () => {
    expect(isValidISO('2026-02-30')).toBe(false);
    expect(isValidISO('2026-2-3')).toBe(false);
    expect(isValidISO('2026-02-28')).toBe(true);
  });
  it('monthMatrix weeks start Monday by default and are full weeks', () => {
    const m = monthMatrix(2026, 0); // Jan 2026, month is 0-based
    expect(m.every((w) => w.length === 7)).toBe(true);
    expect(m[0][0]).toBe('2025-12-29'); // Mon
    expect(m[0][3]).toBe('2026-01-01');
    expect(m.flat()).toContain('2026-01-31');
  });
  it('monthMatrix supports Sunday start', () => {
    const m = monthMatrix(2026, 0, 0);
    expect(m[0][0]).toBe('2025-12-28');
  });
});
