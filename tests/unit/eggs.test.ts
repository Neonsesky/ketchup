import { describe, it, expect } from 'vitest';
import { LOVE_START_MS, anniversaryFor, isElevenEleven, phoneDigits, pickLine, shakeDetector, tapDetector, togetherFor, wishKey } from 'src/eggs/logic';

describe('together-for', () => {
  it('starts at 19 Jun 2026 23:46 Dubai', () => {
    expect(new Date(LOVE_START_MS).toISOString()).toBe('2026-06-19T19:46:00.000Z');
    expect(togetherFor(LOVE_START_MS)).toMatchObject({ days: 0, hours: 0, minutes: 0 });
  });
  it('counts days and hours', () => {
    const t = togetherFor(LOVE_START_MS + (3 * 86400 + 5 * 3600 + 7 * 60 + 9) * 1000);
    expect(t).toMatchObject({ days: 3, hours: 5, minutes: 7, seconds: 9 });
  });
  it('is zero before the start', () => {
    expect(togetherFor(LOVE_START_MS - 5000).totalMs).toBe(0);
  });
});

describe('anniversary', () => {
  it('is null off the 19th and on/before the first day', () => {
    expect(anniversaryFor('2026-07-18')).toBeNull();
    expect(anniversaryFor('2026-06-19')).toBeNull();
    expect(anniversaryFor('2026-05-19')).toBeNull();
  });
  it('counts months', () => {
    expect(anniversaryFor('2026-07-19')).toEqual({ kind: 'months', n: 1 });
    expect(anniversaryFor('2026-12-19')).toEqual({ kind: 'months', n: 6 });
    expect(anniversaryFor('2027-05-19')).toEqual({ kind: 'months', n: 11 });
    expect(anniversaryFor('2027-09-19')).toEqual({ kind: 'months', n: 15 });
  });
  it('turns whole years into years', () => {
    expect(anniversaryFor('2027-06-19')).toEqual({ kind: 'years', n: 1 });
    expect(anniversaryFor('2028-06-19')).toEqual({ kind: 'years', n: 2 });
  });
});

describe('11:11', () => {
  it('matches am and pm only on the minute', () => {
    expect(isElevenEleven(new Date(2026, 11, 13, 11, 11, 30))).toBe(true);
    expect(isElevenEleven(new Date(2026, 11, 13, 23, 11, 0))).toBe(true);
    expect(isElevenEleven(new Date(2026, 11, 13, 11, 12))).toBe(false);
    expect(isElevenEleven(new Date(2026, 11, 13, 10, 11))).toBe(false);
    expect(isElevenEleven(new Date(2026, 11, 13, 12, 11))).toBe(false);
  });
  it('keys am and pm apart', () => {
    expect(wishKey(new Date(2026, 11, 13, 11, 11))).not.toBe(wishKey(new Date(2026, 11, 13, 23, 11)));
  });
});

describe('tap detector', () => {
  it('fires on 7 quick taps', () => {
    const tap = tapDetector(7, 3000);
    const r = [0, 300, 600, 900, 1200, 1500, 1800].map((t) => tap(t));
    expect(r.slice(0, 6).every((v) => !v)).toBe(true);
    expect(r[6]).toBe(true);
  });
  it('does not fire when too slow, and resets after firing', () => {
    const tap = tapDetector(7, 3000);
    expect([0, 1000, 2000, 3000, 4000, 5000, 6000].some((t) => tap(t))).toBe(false);
    const again = tapDetector(3, 900);
    expect([0, 200, 400].map((t) => again(t))).toEqual([false, false, true]);
    expect(again(500)).toBe(false);
  });
  it('old taps age out of the window', () => {
    const tap = tapDetector(3, 900);
    expect([0, 500, 2000, 2200].some((t) => tap(t))).toBe(false);
    expect(tap(2400)).toBe(true);
  });
});

describe('shake + helpers', () => {
  it('fires on three hard jolts, not on gentle motion', () => {
    const calm = shakeDetector();
    expect([0, 1, 2, 3, 4].some((i) => calm(0, 0, 9.8 + i * 0.3, i * 100))).toBe(false);
    const s = shakeDetector();
    const out = [[0, 0, 10], [25, 0, 10], [0, 0, 10], [25, 0, 10], [0, 0, 10], [25, 0, 10]].map((v, i) => s(v[0], v[1], v[2], i * 120));
    expect(out.some(Boolean)).toBe(true);
  });
  it('pickLine avoids an immediate repeat', () => {
    expect(pickLine(['a', 'b', 'c'], 1, () => 0.4).index).toBe(2);
    expect(pickLine(['a'], 0, () => 0).index).toBe(0);
  });
  it('phoneDigits cleans numbers and rejects junk', () => {
    expect(phoneDigits('+1 555 010 0199')).toBe('15550100199');
    expect(phoneDigits('00 44 20 7946 0958')).toBe('442079460958');
    expect(phoneDigits('')).toBeNull();
    expect(phoneDigits('12')).toBeNull();
  });
});
