import type { DayLog, Period } from 'src/core/types';
import type { DB } from './db';

export type Op =
  | { kind: 'period'; row: Period }
  | { kind: 'day'; row: DayLog }
  | { kind: 'setting'; key: string; value: string };

export interface OutboxEntry { key: string; seq: number; op: Op }

const keyOf = (op: Op) => (op.kind === 'period' ? `p:${op.row.id}` : op.kind === 'day' ? `d:${op.row.date}` : `s:${op.key}`);

/** Pending writes, de-duplicated per row (the newest op for a row replaces the older one). */
export class Outbox {
  private entries: OutboxEntry[] = [];
  private seq = 0;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private db: DB) {}

  async load(): Promise<void> {
    this.entries = (await this.db.get('outbox')) ?? [];
    this.seq = this.entries.reduce((m, e) => Math.max(m, e.seq), 0);
  }

  private persist(): Promise<void> {
    const snapshot = [...this.entries];
    this.chain = this.chain.then(() => this.db.set('outbox', snapshot));
    return this.chain as Promise<void>;
  }

  add(ops: Op[]): Promise<void> {
    for (const op of ops) {
      const key = keyOf(op);
      this.entries = this.entries.filter((e) => e.key !== key);
      this.entries.push({ key, seq: ++this.seq, op });
    }
    return this.persist();
  }

  all(): OutboxEntry[] { return [...this.entries]; }
  get size(): number { return this.entries.length; }
  has(key: string): boolean { return this.entries.some((e) => e.key === key); }

  /** Remove entries that were delivered — but not ones re-queued with a newer seq in the meantime. */
  ack(sent: OutboxEntry[]): Promise<void> {
    const gone = new Set(sent.map((e) => `${e.key}#${e.seq}`));
    this.entries = this.entries.filter((e) => !gone.has(`${e.key}#${e.seq}`));
    return this.persist();
  }

  clear(): Promise<void> {
    this.entries = [];
    return this.persist();
  }
}
