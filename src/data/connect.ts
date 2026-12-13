import { rpc, type Conn } from './sync';
import type { Store } from './store';

export type ConnectCode = 'connected' | 'mismatch' | 'locked' | 'needsSetup' | 'unreachable' | 'error';
export interface ConnectResult { code: ConnectCode; message: string }

export const CONNECT_MESSAGES: Record<ConnectCode, string> = {
  connected: 'Connected',
  mismatch: "Passphrase doesn't match",
  locked: 'Too many wrong tries — locked for an hour',
  needsSetup: 'Script needs setup()',
  unreachable: "Can't reach Google",
  error: 'The script answered, but something is off',
};

/** One cheap round trip (auth.check) that says exactly why a URL + passphrase pair does or doesn't work. */
export async function connectCheck(conn: Conn): Promise<ConnectResult> {
  const r = await rpc(conn, 'auth.check');
  const code: ConnectCode = r.ok ? 'connected'
    : r.kind === 'unauthorized' ? 'mismatch'
    : r.kind === 'locked' ? 'locked'
    : r.kind === 'offline' ? 'unreachable'
    : /setup\(\)/.test(r.message) ? 'needsSetup' : 'error';
  return { code, message: CONNECT_MESSAGES[code] };
}

/** Verify, then (only on success) save the connection and pull everything from the Sheet. Used by onboarding's
 *  "Restore from my Sheet" and by Settings → Save and sync. */
export async function restoreFromSheet(store: Store, conn: Conn, extra: Record<string, unknown> = {}): Promise<ConnectResult> {
  const res = await connectCheck(conn);
  if (res.code !== 'connected') return res;
  await store.updateSettings({ syncUrl: conn.url, syncKey: conn.key, onboarded: true, ...extra });
  await store.syncNow();
  return res;
}
