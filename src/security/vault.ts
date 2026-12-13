import { signal } from '@preact/signals';
import type { DB, KV } from 'src/data/db';
import { openDB } from 'src/data/db';
import { b64d, b64e, decryptValue, deriveSecrets, encryptValue, isEnvelope, newDataKey, PBKDF2_ITER, randomBytes, sameBytes, unwrapDataKey, wrapDataKey, type Sealed } from './crypto';

export const LOCK_KEY = 'ketchup.lock';
export const FAILS_KEY = 'ketchup.lock.fails';
const KEYS: (keyof KV)[] = ['periods', 'days', 'settings', 'outbox', 'meta'];

export type LockAfter = 0 | 60 | 300;

/** Everything stored about the lock (localStorage: needed synchronously at cold start). No PIN, no data key. */
export interface LockConfig {
  v: 1;
  iter: number;
  salt: string;        // 16 random bytes
  hash: string;        // PBKDF2-SHA256 verifier
  wrapped: Sealed;     // data key, AES-GCM-wrapped by the PIN-derived key
  len: number;         // PIN length, so the lock screen knows when to submit
  after: LockAfter;    // seconds in the background before the lock returns
  sealed: boolean;     // every IndexedDB row is ciphertext
  bio: string | null;  // WebAuthn credential id (local convenience unlock), or null
}

export type CheckResult = { ok: true } | { ok: false; wait: number };

/** Wrong-PIN delay in seconds: free for 4, then 30 s at the 5th, doubling, capped at 15 min. */
export function delayFor(fails: number): number {
  return fails < 5 ? 0 : Math.min(900, 30 * 2 ** (fails - 5));
}

export interface VaultOptions { raw?: DB; storage?: Storage; now?: () => number }

function memStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage;
}

export function createVault(opts: VaultOptions = {}) {
  const raw = opts.raw ?? openDB('ketchup');
  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : memStorage());
  const now = opts.now ?? Date.now;

  let dataKey: CryptoKey | null = null;
  let hiddenAt: number | null = null;

  const read = (): LockConfig | null => {
    try { return JSON.parse(storage.getItem(LOCK_KEY) ?? 'null') as LockConfig | null; } catch { return null; }
  };
  const write = (c: LockConfig) => storage.setItem(LOCK_KEY, JSON.stringify(c));

  const cfg = signal<LockConfig | null>(read());
  const locked = signal(cfg.value !== null);
  const publish = (c: LockConfig | null) => { if (c) write(c); else storage.removeItem(LOCK_KEY); cfg.value = c; };

  // Writes and migrations run one at a time, so a migration can never overwrite a newer row with an older copy.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = chain.then(f, f);
    chain = p.catch(() => undefined);
    return p;
  };

  /** The database the app uses: transparent AES-GCM when a PIN is set. Reads of plaintext rows keep working. */
  const db: DB = {
    async get(k) {
      const v = await raw.get(k);
      if (!isEnvelope(v)) return v as never;
      if (!dataKey) throw new Error('locked');
      return (await decryptValue(dataKey, v)) as never;
    },
    set: (k, v) => serial(async () => {
      if (!cfg.value) return raw.set(k, v);
      if (!dataKey) throw new Error('locked');
      return raw.set(k, (await encryptValue(dataKey, v)) as never);
    }),
    clear: () => raw.clear(),
  };

  const failState = (): { n: number; until: number } => {
    try { return { n: 0, until: 0, ...JSON.parse(storage.getItem(FAILS_KEY) ?? '{}') }; } catch { return { n: 0, until: 0 }; }
  };
  const waitMs = () => Math.max(0, failState().until - now());

  /** Check a PIN against the verifier with the escalating-delay rules. Returns the derived wrap key on success. */
  async function check(pin: string): Promise<{ ok: true; wrapKey: CryptoKey } | { ok: false; wait: number }> {
    const c = cfg.value;
    if (!c) return { ok: false, wait: 0 };
    const w = waitMs();
    if (w > 0) return { ok: false, wait: w };
    const { hash, wrapKey } = await deriveSecrets(pin, b64d(c.salt), c.iter);
    if (sameBytes(hash, b64d(c.hash))) { storage.removeItem(FAILS_KEY); return { ok: true, wrapKey }; }
    const n = failState().n + 1;
    const d = delayFor(n) * 1000;
    storage.setItem(FAILS_KEY, JSON.stringify({ n, until: d ? now() + d : 0 }));
    return { ok: false, wait: d };
  }

  const sealAll = (key: CryptoKey) => serial(async () => {
    for (const k of KEYS) {
      const v = await raw.get(k);
      if (v === undefined || isEnvelope(v)) continue;
      await raw.set(k, (await encryptValue(key, v)) as never);
    }
  });
  const unsealAll = (key: CryptoKey) => serial(async () => {
    for (const k of KEYS) {
      const v = await raw.get(k);
      if (isEnvelope(v)) await raw.set(k, (await decryptValue(key, v)) as never);
    }
  });

  async function makeConfig(pin: string, key: CryptoKey, prev?: LockConfig | null): Promise<LockConfig> {
    const salt = randomBytes(16);
    const iter = PBKDF2_ITER;
    const { hash, wrapKey } = await deriveSecrets(pin, salt, iter);
    return { v: 1, iter, salt: b64e(salt), hash: b64e(hash), wrapped: await wrapDataKey(key, wrapKey), len: pin.length, after: prev?.after ?? 60, sealed: prev?.sealed ?? false, bio: prev?.bio ?? null };
  }

  return {
    db, cfg, locked,
    configured: () => cfg.value !== null,
    waitMs,

    /** First PIN: write the verifier + wrapped key, then encrypt every stored row. Safe to interrupt (see sealed). */
    async setupPin(pin: string): Promise<void> {
      if (!/^\d{4,6}$/.test(pin)) throw new Error('PIN must be 4–6 digits');
      const key = await newDataKey();
      const c = await makeConfig(pin, key);
      dataKey = key;
      publish(c);
      await sealAll(key);
      publish({ ...c, sealed: true });
      locked.value = false;
    },

    /** Cold-start / resume unlock with the PIN. */
    async unlock(pin: string): Promise<CheckResult> {
      const r = await check(pin);
      if (!r.ok) return r;
      const c = cfg.value!;
      try {
        dataKey ??= await unwrapDataKey(c.wrapped, r.wrapKey);
      } catch { return { ok: false, wait: 0 }; }
      if (!c.sealed) { await sealAll(dataKey); publish({ ...c, sealed: true }); }
      locked.value = false;
      return { ok: true };
    },

    /** Verify the PIN for a sensitive action (show passphrase, change/remove PIN) without touching the lock state. */
    async verify(pin: string): Promise<CheckResult> {
      const r = await check(pin);
      return r.ok ? { ok: true } : r;
    },

    async changePin(oldPin: string, newPin: string): Promise<CheckResult> {
      const r = await check(oldPin);
      if (!r.ok) return r;
      if (!/^\d{4,6}$/.test(newPin)) throw new Error('PIN must be 4–6 digits');
      const key = dataKey ?? (await unwrapDataKey(cfg.value!.wrapped, r.wrapKey));
      dataKey = key;
      publish(await makeConfig(newPin, key, cfg.value));
      return { ok: true };
    },

    async removePin(pin: string): Promise<CheckResult> {
      const r = await check(pin);
      if (!r.ok) return r;
      const key = dataKey ?? (await unwrapDataKey(cfg.value!.wrapped, r.wrapKey));
      await unsealAll(key);
      publish(null);
      dataKey = null;
      locked.value = false;
      return { ok: true };
    },

    /** UI gate only: the data key stays in memory so Face ID / a PIN can reopen without re-deriving data. */
    lock() { if (cfg.value) locked.value = true; },
    /** Open the UI gate after a successful local check (biometric). Only valid while the key is in memory. */
    unlockLocal(): boolean { if (!cfg.value || !dataKey) return false; locked.value = false; return true; },

    setAfter(after: LockAfter) { if (cfg.value) publish({ ...cfg.value, after }); },
    setBio(id: string | null) { if (cfg.value) publish({ ...cfg.value, bio: id }); },
    hasKeyInMemory: () => dataKey !== null,

    noteHidden() { hiddenAt = now(); },
    noteVisible() {
      const c = cfg.value;
      if (c && hiddenAt !== null && !locked.value && now() - hiddenAt >= c.after * 1000) locked.value = true;
      hiddenAt = null;
    },

    /** Face ID / fingerprint: resolves true only if a credential is enrolled, the key is in memory (so not after a restart) and the OS check passes. */
    async unlockWithBiometric(): Promise<boolean> {
      const c = cfg.value;
      if (!c?.bio || !dataKey) return false;
      try {
        const ok = await (await import('./biometric')).assertBiometric(c.bio);
        return ok ? this.unlockLocal() : false;
      } catch { return false; }
    },

    /** Forgot PIN: erase this device's data, lock config and delay counter. Recover from the Sheet afterwards. */
    async wipe(): Promise<void> {
      await raw.clear();
      dataKey = null;
      storage.removeItem(LOCK_KEY);
      storage.removeItem(FAILS_KEY);
      cfg.value = null;
      locked.value = false;
      try { if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase('ketchup'); } catch { /* best effort */ }
    },
  };
}

export type Vault = ReturnType<typeof createVault>;
