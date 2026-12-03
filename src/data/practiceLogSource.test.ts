import { describe, expect, it, vi } from "vitest";
import { sessionCounts } from "../session/derive";
import { ALL_GYMS, BHIVE } from "../test/fakeLogSource";
import { createPracticeLogSource } from "./practiceLogSource";
import practiceCode from "./practiceLogSource.ts?raw";

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, tick: (ms = 1000) => void (t += ms) };
}

describe("practice log source", () => {
  it("imports nothing that can reach the network: only types", () => {
    const code = practiceCode;
    const imports = [...code.matchAll(/^import\s.*$/gm)].map((m) => m[0]);
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) expect(line).toMatch(/^import type /);
    expect(code).not.toMatch(/\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB/);
  });

  it("never calls fetch: start, add, log, undo and end all stay in the browser", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    const src = createPracticeLogSource(ALL_GYMS, clock().now);

    expect(await src.gyms()).toEqual(ALL_GYMS);
    const s = await src.startSession("bhive");
    expect(await src.openSession()).toEqual(s);
    const p = await src.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: null });
    const a = await src.logAttempt({ sessionId: s.id, problemId: p.id, startedAt: null, endedAt: 1_000_500, result: "fell" });
    await src.undoAttempt(a.id);
    await src.getSession(s.id);
    await src.openProjects("bhive");
    await src.recentSessions();
    await src.endSession(s.id);
    src.kick();
    await src.whenIdle();

    expect(fetch).not.toHaveBeenCalled();
  });

  it("getSession reflects added problems and attempts", async () => {
    const c = clock();
    const src = createPracticeLogSource(ALL_GYMS, c.now);
    const s = await src.startSession("bhive");
    expect(s).toEqual({ id: expect.any(String), gymId: "bhive", startedAt: c.now(), endedAt: null });
    c.tick();
    const p = await src.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: "cave" });
    expect(p).toEqual({ id: expect.any(String), gymId: "bhive", gradeId: "bhive-pink", label: "cave", createdAt: c.now() });
    c.tick();
    const a = await src.logAttempt({ sessionId: s.id, problemId: p.id, startedAt: null, endedAt: c.now(), result: "fell" });
    expect(a.id).toEqual(expect.any(String));

    const d = await src.getSession(s.id);
    expect(d.session).toEqual(s);
    expect(d.problems).toEqual([p]);
    expect(d.attempts).toEqual([a]);
    // A copy: a caller changing it does not change the source.
    d.attempts.pop();
    expect((await src.getSession(s.id)).attempts).toEqual([a]);
  });

  it("undoAttempt removes the attempt", async () => {
    const src = createPracticeLogSource(ALL_GYMS, clock().now);
    const s = await src.startSession("bhive");
    const p = await src.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: null });
    const a1 = await src.logAttempt({ sessionId: s.id, problemId: p.id, startedAt: null, endedAt: 1, result: "fell" });
    const a2 = await src.logAttempt({ sessionId: s.id, problemId: p.id, startedAt: null, endedAt: 2, result: "sent" });
    await src.undoAttempt(a2.id);
    expect((await src.getSession(s.id)).attempts).toEqual([a1]);
  });

  it("ending sets endedAt and closes the session", async () => {
    const c = clock();
    const src = createPracticeLogSource(ALL_GYMS, c.now);
    const s = await src.startSession("bhive");
    c.tick(60_000);
    await src.endSession(s.id);
    expect((await src.getSession(s.id)).session.endedAt).toBe(c.now());
    expect(await src.openSession()).toBeNull();
    expect(await src.recentSessions()).toEqual([{ ...s, endedAt: c.now() }]);
  });

  it("flashes a problem added this session whose first attempt is the send, and only that", async () => {
    const c = clock();
    const src = createPracticeLogSource(ALL_GYMS, c.now);
    const s = await src.startSession("bhive");
    c.tick();
    const flash = await src.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: null });
    const worked = await src.addProblem({ sessionId: s.id, gradeId: "bhive-blue", label: null });
    c.tick();
    await src.logAttempt({ sessionId: s.id, problemId: flash.id, startedAt: null, endedAt: c.now(), result: "sent" });
    c.tick();
    await src.logAttempt({ sessionId: s.id, problemId: worked.id, startedAt: null, endedAt: c.now(), result: "fell" });
    c.tick();
    await src.logAttempt({ sessionId: s.id, problemId: worked.id, startedAt: c.now() - 500, endedAt: c.now(), result: "sent" });

    const d = await src.getSession(s.id);
    // The live screen's rule: created this session when created at or after the start.
    expect(sessionCounts(d.problems, d.attempts, (p) => p.createdAt >= d.session.startedAt)).toEqual({ flashes: 1, sends: 2, attempts: 3 });
  });

  it("has nothing to sync: no pending writes, idle at once, no drops", async () => {
    const src = createPracticeLogSource([BHIVE], clock().now);
    const pending = vi.fn();
    const dropped = vi.fn();
    src.onPendingChange(pending)();
    src.onDropped(dropped)();
    const s = await src.startSession("bhive");
    await src.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: null });
    expect(src.pendingCount()).toBe(0);
    await expect(src.whenIdle()).resolves.toBeUndefined();
    expect(pending).not.toHaveBeenCalled();
    expect(dropped).not.toHaveBeenCalled();
    expect(await src.openProjects("bhive")).toEqual([]);
  });

  it("a second source starts empty", async () => {
    const a = createPracticeLogSource(ALL_GYMS, clock().now);
    const s = await a.startSession("bhive");
    await a.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: null });
    const b = createPracticeLogSource(ALL_GYMS, clock().now);
    expect(await b.openSession()).toBeNull();
    await expect(b.getSession(s.id)).rejects.toThrow();
  });

  it("rejects an unknown gym or session", async () => {
    const src = createPracticeLogSource(ALL_GYMS, clock().now);
    await expect(src.startSession("nowhere")).rejects.toThrow();
    await expect(src.getSession("nope")).rejects.toThrow();
  });

  it("has no progression: Practice never shows it, so it returns no rows rather than throwing", async () => {
    const src = createPracticeLogSource(ALL_GYMS, clock().now);
    const s = await src.startSession("bhive");
    const p = await src.addProblem({ sessionId: s.id, gradeId: "bhive-pink", label: null });
    await src.logAttempt({ sessionId: s.id, problemId: p.id, startedAt: null, endedAt: 2, result: "sent" });
    expect(await src.progression("bhive")).toEqual([]);
  });
});
