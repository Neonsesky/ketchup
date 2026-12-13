/** WebCrypto helpers for the app lock. Nothing here touches storage or the DOM. */
export const PBKDF2_ITER = 210_000;

const subtle = () => globalThis.crypto.subtle;
export const randomBytes = (n: number): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(n));

export function b64e(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s);
}
export function b64d(s: string): Uint8Array {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/** One PBKDF2-SHA256 run → 64 bytes: the first 32 are the stored verifier, the last 32 become the key-wrapping key
 *  (separate PBKDF2 output blocks, so the verifier gives no shortcut to the wrap key). */
export async function deriveSecrets(pin: string, salt: Uint8Array, iter = PBKDF2_ITER): Promise<{ hash: Uint8Array; wrapKey: CryptoKey }> {
  const base = await subtle().importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, base, 512));
  const wrapKey = await subtle().importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { hash: bits.slice(0, 32), wrapKey };
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return d === 0;
}

export const newDataKey = (): Promise<CryptoKey> => subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

export interface Sealed { iv: string; ct: string }

export async function wrapDataKey(dataKey: CryptoKey, wrapKey: CryptoKey): Promise<Sealed> {
  const iv = randomBytes(12);
  const raw = await subtle().exportKey('raw', dataKey);
  return { iv: b64e(iv), ct: b64e(await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, wrapKey, raw)) };
}
export async function unwrapDataKey(w: Sealed, wrapKey: CryptoKey): Promise<CryptoKey> {
  const raw = await subtle().decrypt({ name: 'AES-GCM', iv: b64d(w.iv) as BufferSource }, wrapKey, b64d(w.ct) as BufferSource);
  return subtle().importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
}

/** A record at rest: {e:1} marks it as ciphertext so plaintext rows (before migration) stay readable. */
export interface Envelope extends Sealed { e: 1 }
export const isEnvelope = (v: unknown): v is Envelope => !!v && typeof v === 'object' && (v as Envelope).e === 1 && typeof (v as Envelope).iv === 'string' && typeof (v as Envelope).ct === 'string';

export async function encryptValue(key: CryptoKey, value: unknown): Promise<Envelope> {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(JSON.stringify(value)) as BufferSource);
  return { e: 1, iv: b64e(iv), ct: b64e(ct) };
}
export async function decryptValue(key: CryptoKey, env: Envelope): Promise<unknown> {
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv: b64d(env.iv) as BufferSource }, key, b64d(env.ct) as BufferSource);
  return JSON.parse(new TextDecoder().decode(pt));
}
