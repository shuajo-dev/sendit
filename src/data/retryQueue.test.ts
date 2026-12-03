import { describe, expect, it, vi } from "vitest";
import type { QueuedOp } from "./LogSource";
import { QUEUE_KEY, RetryQueue } from "./retryQueue";

const op = (id: string, path = "/api/attempts"): QueuedOp => ({ id, method: "POST", path, body: { id } });

/** A scheduler the test drives by hand; records every requested delay. */
function manualSchedule() {
  const pending: { fn: () => void; ms: number }[] = [];
  const schedule = vi.fn((fn: () => void, ms: number) => void pending.push({ fn, ms }));
  const runNext = async () => {
    const next = pending.shift();
    if (!next) throw new Error("nothing scheduled");
    next.fn();
    await flush();
  };
  return { schedule, pending, runNext };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe("RetryQueue", () => {
  it("retries a network failure with backoff 1s then 2s, then removes it on 201", async () => {
    const send = vi
      .fn<(op: QueuedOp) => Promise<{ status: number }>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ status: 201 });
    const s = manualSchedule();
    const q = new RetryQueue(send, null, s.schedule);

    q.enqueue(op("a1"));
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(q.size()).toBe(1);

    await s.runNext();
    await s.runNext();
    expect(send).toHaveBeenCalledTimes(3);
    expect(s.schedule.mock.calls.map((c) => c[1])).toEqual([1000, 2000]);
    expect(q.size()).toBe(0);
  });

  it("caps the backoff at 30s", async () => {
    const send = vi.fn(async () => ({ status: 503 }));
    const s = manualSchedule();
    const q = new RetryQueue(send, null, s.schedule);
    q.enqueue(op("a1"));
    await flush();
    for (let i = 0; i < 7; i++) await s.runNext();
    expect(s.schedule.mock.calls.map((c) => c[1])).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    expect(q.size()).toBe(1);
  });

  it("409 drops the op once, emits dropped(op, 409) and never retries", async () => {
    const send = vi.fn(async () => ({ status: 409 }));
    const s = manualSchedule();
    const q = new RetryQueue(send, null, s.schedule);
    const dropped = vi.fn();
    q.onDropped(dropped);

    q.enqueue(op("a1"));
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(dropped).toHaveBeenCalledTimes(1);
    expect(dropped).toHaveBeenCalledWith(op("a1"), 409);
    expect(q.size()).toBe(0);
    expect(s.pending).toHaveLength(0);
  });

  it.each([400, 403, 404])("%i drops the op", async (status) => {
    const q = new RetryQueue(async () => ({ status }), null, vi.fn());
    const dropped = vi.fn();
    q.onDropped(dropped);
    q.enqueue(op("a1"));
    await flush();
    expect(dropped).toHaveBeenCalledWith(op("a1"), status);
    expect(q.size()).toBe(0);
  });

  it("401 keeps the op and pauses the queue until kick() (signed in again)", async () => {
    const send = vi.fn<(op: QueuedOp) => Promise<{ status: number }>>().mockResolvedValueOnce({ status: 401 }).mockResolvedValue({ status: 201 });
    const s = manualSchedule();
    const q = new RetryQueue(send, null, s.schedule);
    const dropped = vi.fn();
    q.onDropped(dropped);
    q.enqueue(op("a1"));
    q.enqueue(op("a2"));
    await flush();
    expect(q.size()).toBe(2);
    expect(dropped).not.toHaveBeenCalled();
    expect(s.pending).toHaveLength(0); // paused, not on a backoff timer

    q.enqueue(op("a3")); // still paused: nothing sent while signed out
    await flush();
    expect(send).toHaveBeenCalledTimes(1);

    q.kick();
    await flush();
    expect(send.mock.calls.map((c) => (c as unknown as [QueuedOp])[0].id)).toEqual(["a1", "a1", "a2", "a3"]);
    expect(q.size()).toBe(0);
  });

  it("kick() skips a pending backoff and retries at once, without a second pump", async () => {
    const send = vi.fn<(op: QueuedOp) => Promise<{ status: number }>>().mockResolvedValueOnce({ status: 503 }).mockResolvedValue({ status: 201 });
    const s = manualSchedule();
    const q = new RetryQueue(send, null, s.schedule);
    q.enqueue(op("a1"));
    await flush();
    q.kick();
    await flush();
    expect(q.size()).toBe(0);
    await s.runNext(); // the stale backoff timer fires: no extra send
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("is strictly FIFO: a failing head blocks later ops", async () => {
    let healthy = false;
    const send = vi.fn(async () => ({ status: healthy ? 201 : 500 }));
    const s = manualSchedule();
    const q = new RetryQueue(send, null, s.schedule);
    q.enqueue(op("problem", "/api/problems"));
    q.enqueue(op("attempt"));
    await flush();
    expect(send.mock.calls.map((c) => (c as unknown as [QueuedOp])[0].id)).toEqual(["problem"]);
    expect(q.size()).toBe(2);

    healthy = true;
    await s.runNext();
    expect(send.mock.calls.map((c) => (c as unknown as [QueuedOp])[0].id)).toEqual(["problem", "problem", "attempt"]);
    expect(q.size()).toBe(0);
  });

  it("persists under sendit_queue and restores on construct", async () => {
    const never = () => new Promise<{ status: number }>(() => undefined);
    const q1 = new RetryQueue(never, localStorage, vi.fn());
    q1.enqueue(op("a1"));
    q1.enqueue(op("a2"));
    expect(JSON.parse(localStorage.getItem(QUEUE_KEY)!)).toHaveLength(2);

    const send = vi.fn(async () => ({ status: 201 }));
    const q2 = new RetryQueue(send, localStorage, vi.fn());
    expect(q2.size()).toBe(2);
    await flush();
    await flush();
    expect(send.mock.calls.map((c) => (c as unknown as [QueuedOp])[0].id)).toEqual(["a1", "a2"]);
    expect(q2.size()).toBe(0);
    expect(JSON.parse(localStorage.getItem(QUEUE_KEY)!)).toEqual([]);
  });

  it("works when storage throws", async () => {
    const broken = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("denied"); },
    } as unknown as Storage;
    const send = vi.fn(async () => ({ status: 201 }));
    const q = new RetryQueue(send, broken, vi.fn());
    q.enqueue(op("a1"));
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(q.size()).toBe(0);
  });

  it("reports size changes", async () => {
    const q = new RetryQueue(async () => ({ status: 201 }), null, vi.fn());
    const sizes: number[] = [];
    q.onChange((n) => sizes.push(n));
    q.enqueue(op("a1"));
    await flush();
    expect(sizes).toEqual([1, 0]);
  });

  it("whenIdle resolves at once when the queue is empty", async () => {
    const q = new RetryQueue(async () => ({ status: 201 }), null, vi.fn());
    await expect(q.whenIdle()).resolves.toBeUndefined();
  });

  it("whenIdle resolves after the last op is sent or dropped, not before", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const send = vi
      .fn<(op: QueuedOp) => Promise<{ status: number }>>()
      .mockImplementationOnce(async () => { await gate; return { status: 201 }; })
      .mockResolvedValueOnce({ status: 409 });
    const q = new RetryQueue(send, null, vi.fn());
    q.enqueue(op("a1"));
    q.enqueue(op("a2"));
    let idle = false;
    void q.whenIdle().then(() => (idle = true));
    await flush();
    expect(idle).toBe(false);
    release();
    await flush();
    await flush();
    expect(q.size()).toBe(0);
    expect(idle).toBe(true);
  });

  it("whenIdle stays pending while the head is failing", async () => {
    const q = new RetryQueue(async () => ({ status: 503 }), null, vi.fn());
    q.enqueue(op("a1"));
    let idle = false;
    void q.whenIdle().then(() => (idle = true));
    await flush();
    expect(idle).toBe(false);
  });

  it("a throwing listener cannot stall the queue", async () => {
    const send = vi.fn<(op: QueuedOp) => Promise<{ status: number }>>().mockResolvedValueOnce({ status: 409 }).mockResolvedValue({ status: 201 });
    const q = new RetryQueue(send, null, vi.fn());
    q.onChange(() => { throw new Error("bad change listener"); });
    q.onDropped(() => { throw new Error("bad drop listener"); });
    const later = vi.fn();
    q.onDropped(later);
    q.enqueue(op("a1"));
    q.enqueue(op("a2"));
    await flush();
    await flush();
    expect(later).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(q.size()).toBe(0);
  });
});
