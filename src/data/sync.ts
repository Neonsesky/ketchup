import type { DayLog, Period } from 'src/core/types';
import type { Outbox, OutboxEntry } from './outbox';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'unauthorized' | 'locked';

export const TIMEOUT_MS = 15000;
export const BATCH = 100;

export type FailKind = 'offline' | 'unauthorized' | 'locked' | 'error';
export type ApiResult<T> = { ok: true; data: T } | { ok: false; kind: FailKind; message: string; code?: string };

type Fetch = typeof fetch;
export interface Conn { url: string; key: string; fetch?: Fetch; timeoutMs?: number }

/** POST text/plain (a "simple request": no CORS preflight against Apps Script). */
export async function rpc<T = Record<string, unknown>>(conn: Conn, action: string, payload: Record<string, unknown> = {}): Promise<ApiResult<T>> {
  const f = conn.fetch ?? globalThis.fetch.bind(globalThis);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), conn.timeoutMs ?? TIMEOUT_MS);
  try {
    const res = await f(conn.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: conn.key, action, ...payload }),
      signal: ctl.signal,
      redirect: 'follow',
    });
    if (!res.ok) return { ok: false, kind: 'error', message: `HTTP ${res.status}` };
    let json: { ok?: boolean; error?: string; message?: string } & Record<string, unknown>;
    try { json = await res.json(); } catch { return { ok: false, kind: 'error', message: 'Bad response from server' }; }
    if (json.ok) return { ok: true, data: json as T };
    const message = json.message ?? json.error ?? 'Server error';
    if (json.error === 'unauthorized') return { ok: false, kind: 'unauthorized', message, code: json.error };
    if (json.error === 'locked') return { ok: false, kind: 'locked', message, code: json.error };
    return { ok: false, kind: 'error', message, code: json.error };
  } catch (e) {
    return { ok: false, kind: 'offline', message: e instanceof Error ? e.message : 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

export interface PullData {
  server_time: string;
  periods: Period[];
  days: DayLog[];
  settings: Record<string, string>;
}

export interface SyncOutcome {
  state: SyncState;
  message?: string;
  pulled?: PullData;
  pushed: number;
}

/** One sync cycle: push the outbox in batches of 100 → pull since `since`. Caller merges `pulled` and stores server_time. */
export async function runSync(conn: Conn, outbox: Outbox, since: string | null): Promise<SyncOutcome> {
  let pushed = 0;
  for (;;) {
    const batch: OutboxEntry[] = outbox.all().slice(0, BATCH);
    if (batch.length === 0) break;
    const r = await rpc(conn, 'push', { ops: batch.map((e) => e.op) });
    if (!r.ok) return { state: r.kind === 'error' ? 'error' : r.kind, message: r.message, pushed };
    await outbox.ack(batch);
    pushed += batch.length;
  }
  const pull = await rpc<PullData>(conn, 'pull', { since });
  if (!pull.ok) return { state: pull.kind === 'error' ? 'error' : pull.kind, message: pull.message, pushed };
  return { state: 'idle', pulled: pull.data, pushed };
}

/** Retry delay after n consecutive failures: 2s, 4s, 8s … capped at 60s. */
export function backoffDelay(failures: number): number {
  return Math.min(60000, 2000 * 2 ** Math.max(0, failures - 1));
}
