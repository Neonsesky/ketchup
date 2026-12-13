/** Face ID / fingerprint through a WebAuthn platform authenticator. Local convenience only: no server, no secret is
 *  derived from it, so the PIN is still required after a restart (the data key lives in memory only). */
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const toB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function biometricAvailable(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch { return false; }
}

/** Create the credential. Returns its id, or null if the user cancelled / it failed. */
export async function enrollBiometric(): Promise<string | null> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Ketchup' },
        user: { id: rnd(16) as BufferSource, name: 'ketchup', displayName: 'Ketchup' },
        challenge: rnd(32) as BufferSource,
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    return cred ? toB64(new Uint8Array(cred.rawId)) : null;
  } catch { return null; }
}

export async function assertBiometric(id: string): Promise<boolean> {
  try {
    const got = await navigator.credentials.get({
      publicKey: { challenge: rnd(32) as BufferSource, allowCredentials: [{ type: 'public-key', id: fromB64(id) as BufferSource }], userVerification: 'required', timeout: 60000 },
    });
    return !!got;
  } catch { return false; }
}
