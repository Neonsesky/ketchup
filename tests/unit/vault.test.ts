import { beforeEach, describe, expect, it } from 'vitest';
import { memoryDB, openDB } from 'src/data/db';
import { createVault, delayFor, LOCK_KEY, FAILS_KEY } from 'src/security/vault';
import { b64d, deriveSecrets, PBKDF2_ITER } from 'src/security/crypto';

function mem(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage;
}
const rows = { periods: [{ id: 'p1', start: '2026-12-01', end: null, source: 'manual', note: 'private', created_at: 'x', updated_at: 'y', deleted: false }], settings: { syncUrl: 'https://script.google.com/macros/s/SECRET/exec', syncKey: 'super-secret-passphrase-value', onboarded: true } };
const rawText = async (raw: ReturnType<typeof memoryDB>, k: 'periods' | 'settings') => JSON.stringify(await raw.get(k));

describe('crypto primitives', () => {
  it('uses PBKDF2-SHA256 with at least 210k iterations', () => { expect(PBKDF2_ITER).toBeGreaterThanOrEqual(210000); });
  it('derives 32-byte verifier + wrap key from the pin and salt, differently per salt', async () => {
    const a = await deriveSecrets('1234', new Uint8Array(16).fill(1), 1000);
    const b = await deriveSecrets('1234', new Uint8Array(16).fill(2), 1000);
    expect(a.hash.length).toBe(32);
    expect(a.hash).not.toEqual(b.hash);
  });
});

describe('delay schedule', () => {
  it('free until 5 wrong, then 30 s doubling, capped at 15 min', () => {
    expect([1, 2, 3, 4].map(delayFor)).toEqual([0, 0, 0, 0]);
    expect([5, 6, 7, 8].map(delayFor)).toEqual([30, 60, 120, 240]);
    expect(delayFor(9)).toBe(480);
    expect(delayFor(10)).toBe(900);
    expect(delayFor(50)).toBe(900);
  });
});

describe('vault', () => {
  let raw: ReturnType<typeof memoryDB>, storage: Storage, t: number;
  const make = () => createVault({ raw, storage, now: () => t });
  beforeEach(() => { raw = memoryDB(); storage = mem(); t = 1_000_000; });

  it('starts unlocked and plain when no PIN is set', async () => {
    const v = make();
    expect(v.configured()).toBe(false);
    expect(v.locked.value).toBe(false);
    await v.db.set('settings', rows.settings);
    expect(await rawText(raw, 'settings')).toContain('super-secret-passphrase-value');
  });

  it('setting a PIN migrates plaintext to AES-GCM ciphertext; reads still work', async () => {
    const v = make();
    await v.db.set('periods', rows.periods as never);
    await v.db.set('settings', rows.settings);
    await v.setupPin('4821');
    expect(v.configured()).toBe(true);
    for (const k of ['periods', 'settings'] as const) {
      const t = await rawText(raw, k);
      expect(t).not.toContain('private');
      expect(t).not.toContain('SECRET');
      expect(t).not.toContain('super-secret');
    }
    expect(await v.db.get('settings')).toEqual(rows.settings);
    expect(await v.db.get('periods')).toEqual(rows.periods);
    await v.db.set('settings', { ...rows.settings, showFertile: true });
    expect(await rawText(raw, 'settings')).not.toContain('showFertile');
    // fresh nonce per write
    await v.db.set('settings', rows.settings); const a = await raw.get('settings');
    await v.db.set('settings', rows.settings); const b = await raw.get('settings');
    expect(a).not.toEqual(b);
  });

  it('stores only a salted PBKDF2 verifier, never the PIN or the data key', async () => {
    const v = make();
    await v.setupPin('4821');
    const cfg = JSON.parse(storage.getItem(LOCK_KEY)!);
    expect(cfg.iter).toBeGreaterThanOrEqual(210000);
    expect(b64d(cfg.salt).length).toBe(16);
    expect(JSON.stringify(cfg)).not.toContain('4821');
    expect(Object.keys(cfg).sort()).toEqual(['after', 'bio', 'hash', 'iter', 'len', 'salt', 'sealed', 'v', 'wrapped'].sort());
  });

  it('cold start: locked, data unreadable until the right PIN; wrong PIN is refused', async () => {
    const v1 = make();
    await v1.db.set('settings', rows.settings);
    await v1.setupPin('4821');
    const v2 = make(); // simulates a reload: new in-memory state, same storage
    expect(v2.locked.value).toBe(true);
    await expect(v2.db.get('settings')).rejects.toThrow(/locked/);
    expect((await v2.unlock('0000')).ok).toBe(false);
    expect(v2.locked.value).toBe(true);
    expect((await v2.unlock('4821')).ok).toBe(true);
    expect(v2.locked.value).toBe(false);
    expect(await v2.db.get('settings')).toEqual(rows.settings);
  });

  it('wrong PINs: free for 4, then 30 s, doubling; persisted across reload; right PIN is refused while waiting', async () => {
    const v1 = make();
    await v1.setupPin('4821');
    const v = make();
    for (let i = 0; i < 4; i++) expect(await v.unlock('1111')).toMatchObject({ ok: false, wait: 0 });
    expect(await v.unlock('1111')).toMatchObject({ ok: false, wait: 30000 });
    expect(await v.unlock('4821')).toMatchObject({ ok: false, wait: 30000 }); // still waiting
    const reloaded = make();
    expect((await reloaded.unlock('4821')).ok).toBe(false);
    t += 30_001;
    expect(await reloaded.unlock('1111')).toMatchObject({ ok: false, wait: 60000 });
    t += 60_001;
    expect((await reloaded.unlock('4821')).ok).toBe(true);
    expect(JSON.parse(storage.getItem(FAILS_KEY) ?? '{"n":0}').n).toBe(0);
  });

  it('change PIN re-wraps the key without touching data; old PIN stops working', async () => {
    const v = make();
    await v.db.set('settings', rows.settings);
    await v.setupPin('4821');
    const before = await raw.get('settings');
    expect((await v.changePin('0000', '9999')).ok).toBe(false);
    expect((await v.changePin('4821', '9999')).ok).toBe(true);
    expect(await raw.get('settings')).toEqual(before);
    const v2 = make();
    expect((await v2.unlock('4821')).ok).toBe(false);
    expect((await v2.unlock('9999')).ok).toBe(true);
    expect(await v2.db.get('settings')).toEqual(rows.settings);
  });

  it('removing the PIN decrypts everything back to plaintext', async () => {
    const v = make();
    await v.db.set('settings', rows.settings);
    await v.setupPin('4821');
    expect((await v.removePin('1234')).ok).toBe(false);
    expect((await v.removePin('4821')).ok).toBe(true);
    expect(v.configured()).toBe(false);
    expect(await raw.get('settings')).toEqual(rows.settings);
    expect(storage.getItem(LOCK_KEY)).toBeNull();
  });

  it('interrupted migration is finished at next unlock (cfg written, some rows still plain)', async () => {
    const v1 = make();
    await v1.setupPin('4821');
    await raw.set('periods', rows.periods as never); // plaintext row slipped in
    const cfg = JSON.parse(storage.getItem(LOCK_KEY)!); cfg.sealed = false; storage.setItem(LOCK_KEY, JSON.stringify(cfg));
    const v2 = make();
    await v2.unlock('4821');
    expect(await rawText(raw, 'periods')).not.toContain('private');
    expect(await v2.db.get('periods')).toEqual(rows.periods);
  });

  it('lock() gates the UI but keeps the key for a quick biometric/PIN resume; auto-lock honours the setting', async () => {
    const v = make();
    await v.setupPin('4821');
    expect(v.locked.value).toBe(false);
    v.lock();
    expect(v.locked.value).toBe(true);
    expect(await v.unlockWithBiometric()).toBe(false); // no credential enrolled
    // auto-lock timing
    v.setAfter(60);
    v.unlockLocal();
    v.noteHidden(); t += 30_000; v.noteVisible(); expect(v.locked.value).toBe(false);
    v.noteHidden(); t += 61_000; v.noteVisible(); expect(v.locked.value).toBe(true);
    v.unlockLocal(); v.setAfter(0);
    v.noteHidden(); t += 100; v.noteVisible(); expect(v.locked.value).toBe(true);
  });

  it('forgot PIN wipes the database, the lock config and the fail counter', async () => {
    const v = make();
    await v.db.set('settings', rows.settings);
    await v.setupPin('4821');
    await make().unlock('1');
    await v.wipe();
    expect(storage.getItem(LOCK_KEY)).toBeNull();
    expect(storage.getItem(FAILS_KEY)).toBeNull();
    expect(await raw.get('settings')).toBeUndefined();
    expect(make().configured()).toBe(false);
  });

  it('works on a real (fake-indexeddb) database too', async () => {
    const real = openDB('vault-test');
    const v = createVault({ raw: real, storage });
    await v.db.set('settings', rows.settings);
    await v.setupPin('123456');
    expect(JSON.stringify(await real.get('settings'))).not.toContain('super-secret');
    expect(await v.db.get('settings')).toEqual(rows.settings);
    await v.wipe();
  });
});
