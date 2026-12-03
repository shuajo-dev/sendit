import { describe, expect, it, vi } from "vitest";
import type { SessionDetail } from "../../shared/types";
import { mockFetch } from "../test/fetch";
import { createApiLogSource } from "./apiLogSource";

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const S1 = "11111111-1111-4111-8111-111111111111";

function ids() {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
}

const detail: SessionDetail = {
  session: { id: S1, gymId: "bhive", startedAt: 1000, endedAt: null },
  problems: [],
  attempts: [],
};

describe("apiLogSource", () => {
  it("writes return the row immediately and reach the server in order", async () => {
    const fetch = mockFetch({
      [`GET /api/sessions/${S1}`]: { status: 200, body: detail },
      "POST /api/problems": { status: 201, body: {} },
      "POST /api/attempts": { status: 201, body: {} },
    });
    const src = createApiLogSource({ storage: null, uuid: ids(), now: () => 5000 });
    await src.getSession(S1);
    const p = await src.addProblem({ sessionId: S1, gradeId: "bhive-blue", label: null });
    expect(p).toMatchObject({ gymId: "bhive", gradeId: "bhive-blue", createdAt: 5000 });
    const a = await src.logAttempt({ sessionId: S1, problemId: p.id, startedAt: null, endedAt: 5000, result: "sent" });
    expect(a.id).toMatch(/^0{8}-/);
    await flush();
    await flush();
    const posts = fetch.mock.calls.filter((c) => c[1]?.method === "POST").map((c) => c[0]);
    expect(posts).toEqual(["/api/problems", "/api/attempts"]);
    expect(src.pendingCount()).toBe(0);
  });

  it("getSession overlays writes still waiting in the queue", async () => {
    mockFetch({
      [`GET /api/sessions/${S1}`]: { status: 200, body: detail },
      "POST /api/problems": { status: 503, body: { error: { code: "down", message: "Down" } } },
    });
    const src = createApiLogSource({ storage: null, uuid: ids(), now: () => 5000, schedule: vi.fn() });
    await src.getSession(S1);
    const p = await src.addProblem({ sessionId: S1, gradeId: "bhive-blue", label: "roof" });
    const a1 = await src.logAttempt({ sessionId: S1, problemId: p.id, startedAt: null, endedAt: 5000, result: "fell" });
    await src.logAttempt({ sessionId: S1, problemId: p.id, startedAt: 5100, endedAt: 5200, result: "sent" });
    await src.undoAttempt(a1.id);
    await flush();
    expect(src.pendingCount()).toBe(4);

    const d = await src.getSession(S1);
    expect(d.problems.map((x) => x.label)).toEqual(["roof"]);
    expect(d.attempts.map((x) => x.result)).toEqual(["sent"]);
  });

  it("a queued end hides the open session", async () => {
    mockFetch({
      "GET /api/sessions/open": { status: 200, body: detail.session },
      [`PATCH /api/sessions/${S1}`]: { status: 503 },
    });
    const src = createApiLogSource({ storage: null, uuid: ids(), schedule: vi.fn() });
    expect(await src.openSession()).not.toBeNull();
    await src.endSession(S1);
    expect(await src.openSession()).toBeNull();
  });

  it("startSession is sent at once, throws on failure, and a retry reuses the same id", async () => {
    let up = false;
    const fetch = mockFetch({
      "POST /api/sessions": () => (up ? { status: 201, body: { ...detail.session } } : { status: 502, raw: "bad gateway" }),
    });
    const src = createApiLogSource({ storage: null, uuid: ids() });
    await expect(src.startSession("bhive")).rejects.toThrow();
    up = true;
    await src.startSession("bhive");
    const bodies = fetch.mock.calls.map((c) => JSON.parse(c[1]!.body as string) as { id: string });
    expect(bodies[0]!.id).toBe(bodies[1]!.id);
    expect(src.pendingCount()).toBe(0);
  });

  it("a 409 from the server is reported as dropped", async () => {
    mockFetch({ "POST /api/attempts": { status: 409, body: { error: { code: "session_closed", message: "Ended" } } } });
    const src = createApiLogSource({ storage: null, uuid: ids() });
    const dropped = vi.fn();
    src.onDropped(dropped);
    await src.logAttempt({ sessionId: S1, problemId: S1, startedAt: null, endedAt: 1, result: "fell" });
    await flush();
    await flush();
    expect(dropped).toHaveBeenCalledWith(expect.objectContaining({ path: "/api/attempts" }), 409);
  });

  it("a 404 on DELETE /api/attempts/:id counts as done (already gone), not a drop", async () => {
    mockFetch({ [`DELETE /api/attempts/${S1}`]: { status: 404, body: { error: { code: "not_found", message: "Attempt not found" } } } });
    const src = createApiLogSource({ storage: null, uuid: ids() });
    const dropped = vi.fn();
    src.onDropped(dropped);
    await src.undoAttempt(S1);
    await flush();
    await flush();
    expect(dropped).not.toHaveBeenCalled();
    expect(src.pendingCount()).toBe(0);
  });

  it("a 404 elsewhere is still a drop", async () => {
    mockFetch({ "POST /api/attempts": { status: 404, body: { error: { code: "not_found", message: "Session not found" } } } });
    const src = createApiLogSource({ storage: null, uuid: ids() });
    const dropped = vi.fn();
    src.onDropped(dropped);
    await src.logAttempt({ sessionId: S1, problemId: S1, startedAt: null, endedAt: 1, result: "fell" });
    await flush();
    await flush();
    expect(dropped).toHaveBeenCalledWith(expect.objectContaining({ path: "/api/attempts" }), 404);
  });

  it("whenIdle waits for queued writes to reach the server", async () => {
    mockFetch({ "POST /api/attempts": { status: 201, body: {} } });
    const src = createApiLogSource({ storage: null, uuid: ids() });
    await src.logAttempt({ sessionId: S1, problemId: S1, startedAt: null, endedAt: 1, result: "fell" });
    expect(src.pendingCount()).toBe(1);
    await src.whenIdle();
    expect(src.pendingCount()).toBe(0);
  });

  it("progression is a GET for the gym, returning its rows", async () => {
    const rows = [{ sessionId: S1, startedAt: 1, gradeId: "bhive-blue", flashed: 1, sent: 0, triedNotSent: 0, attempts: 1 }];
    const fetch = mockFetch({ "GET /api/progression?gym=bhive%20two": { status: 200, body: { gymId: "bhive two", rows } } });
    const src = createApiLogSource({ storage: null });
    expect(await src.progression("bhive two")).toEqual(rows);
    expect(fetch.mock.calls[0]![1]?.method ?? "GET").toBe("GET");
  });
});
