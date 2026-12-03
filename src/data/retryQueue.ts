import type { QueuedOp } from "./LogSource";

export const QUEUE_KEY = "sendit_queue";

const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 30_000;

/** Statuses the server will answer the same way on every retry: drop the op and say so. */
const PERMANENT = new Set([400, 403, 404, 409]);

export type Send = (op: QueuedOp) => Promise<{ status: number }>;
export type Schedule = (fn: () => void, ms: number) => void;

const isOp = (v: unknown): v is QueuedOp => {
  const o = v as QueuedOp | null;
  return (
    typeof o?.id === "string" &&
    typeof o.path === "string" &&
    (o.method === "POST" || o.method === "PATCH" || o.method === "DELETE")
  );
};

/** Run a listener; one that throws must not stall the pump or skip the others. */
function safely(fn: () => void): void {
  try {
    fn();
  } catch (e) {
    console.error(e);
  }
}

/**
 * Writes waiting for the server, sent strictly in order, one at a time.
 *
 * A later op can depend on an earlier one (an attempt on a problem created
 * moments before), so a head that fails for a transient reason (network, 5xx)
 * blocks everything behind it and retries with backoff 1s, 2s, 4s ... capped
 * at 30s. A 401 means signed out: the op is kept and the queue pauses until
 * kick() (after sign-in), since retrying without a cookie can only fail.
 * 2xx removes the op. 400/403/404/409 can never succeed, so the op is removed
 * and reported through onDropped. Ops carry client-generated
 * ids and the server treats a repeat as a success, so retrying after an
 * ambiguous failure never duplicates a row.
 *
 * Free of React and timers: the caller injects `send` and `schedule`.
 */
export class RetryQueue {
  private ops: QueuedOp[];
  private running = false;
  private waiting = false;
  private failures = 0;
  /** Bumped by kick() so a stale backoff timer cannot start a second pump. */
  private generation = 0;
  private readonly changeCbs = new Set<(n: number) => void>();
  private readonly droppedCbs = new Set<(op: QueuedOp, status: number) => void>();
  private idleWaiters: (() => void)[] = [];

  constructor(
    private readonly send: Send,
    private readonly storage: Storage | null,
    private readonly schedule: Schedule,
  ) {
    this.ops = this.restore();
    if (this.ops.length > 0) void this.pump();
  }

  enqueue(op: QueuedOp): void {
    this.ops.push(op);
    this.changed();
    void this.pump();
  }

  size(): number {
    return this.ops.length;
  }

  /** A snapshot of the ops not yet confirmed by the server, oldest first. */
  pending(): readonly QueuedOp[] {
    return [...this.ops];
  }

  /**
   * Resolves once every op queued so far has been sent or dropped (at once if
   * the queue is empty). Stays pending while the head is failing or paused;
   * callers that cannot wait forever race it against their own timeout.
   */
  whenIdle(): Promise<void> {
    if (this.ops.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /** Retry now (back online, signed in again) instead of waiting out a backoff or a pause. */
  kick(): void {
    if (!this.waiting) return;
    this.waiting = false;
    this.generation++;
    void this.pump();
  }

  onChange(cb: (n: number) => void): () => void {
    this.changeCbs.add(cb);
    return () => void this.changeCbs.delete(cb);
  }

  onDropped(cb: (op: QueuedOp, status: number) => void): () => void {
    this.droppedCbs.add(cb);
    return () => void this.droppedCbs.delete(cb);
  }

  private async pump(): Promise<void> {
    if (this.running || this.waiting) return;
    this.running = true;
    try {
      while (this.ops.length > 0) {
        const op = this.ops[0]!;
        let status: number | null;
        try {
          status = (await this.send(op)).status;
        } catch {
          status = null; // network failure: unknown outcome, safe to retry
        }

        if (status !== null && status >= 200 && status < 300) {
          this.remove(op);
          this.failures = 0;
        } else if (status !== null && PERMANENT.has(status)) {
          this.remove(op);
          this.failures = 0;
          this.droppedCbs.forEach((cb) => safely(() => cb(op, status)));
        } else if (status === 401) {
          // Signed out: keep the op, wait for kick() after sign-in.
          this.waiting = true;
          this.generation++;
          return;
        } else {
          // Network, 5xx or anything unexpected: the outcome is unknown, retry later.
          this.backoff();
          return;
        }
      }
    } finally {
      this.running = false;
    }
  }

  private backoff(): void {
    const delay = Math.min(BASE_DELAY_MS * 2 ** this.failures, MAX_DELAY_MS);
    this.failures++;
    this.waiting = true;
    const gen = this.generation;
    this.schedule(() => {
      if (gen !== this.generation) return;
      this.waiting = false;
      void this.pump();
    }, delay);
  }

  private remove(op: QueuedOp): void {
    const i = this.ops.indexOf(op);
    if (i >= 0) this.ops.splice(i, 1);
    this.changed();
  }

  private changed(): void {
    this.persist();
    const n = this.ops.length;
    this.changeCbs.forEach((cb) => safely(() => cb(n)));
    if (n === 0) {
      const waiters = this.idleWaiters;
      this.idleWaiters = [];
      waiters.forEach((resolve) => resolve());
    }
  }

  private restore(): QueuedOp[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(QUEUE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isOp) : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(QUEUE_KEY, JSON.stringify(this.ops));
    } catch {
      // Storage full or blocked: the queue still works for this visit.
    }
  }
}
