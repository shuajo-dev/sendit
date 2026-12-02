import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SESSION_IDLE_MS } from "../../shared/constants";
import type { ClimbSession, Gym, SessionDetail } from "../../shared/types";
import { HOUR, T0, addAttempt, addProblem, newUser, startSession, uid } from "./fixtures";
import { call, makeApp } from "./helpers";

describe("GET /api/gyms", () => {
  it("requires a user and returns gyms with grades", async () => {
    const app = makeApp();
    expect((await call(app, "GET", "/api/gyms")).status).toBe(401);
    const { cookie } = await newUser();
    const gyms = (await (await call(app, "GET", "/api/gyms", { cookie })).json()) as Gym[];
    expect(gyms.map((g) => g.id).sort()).toEqual(["bhive", "boulderspace", "boulderworld", "goodclimbs"]);
    expect(gyms.find((g) => g.id === "bhive")!.grades.length).toBeGreaterThan(0);
  });
});

describe("POST /api/sessions", () => {
  it("creates a session (201) and is idempotent on id (200, not self-ending)", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    const { id, res } = await startSession(app, cookie);
    expect(res.status).toBe(201);
    const s = (await res.json()) as ClimbSession;
    expect(s).toEqual({ id, gymId: "bhive", startedAt: T0, endedAt: null });
    const again = await call(app, "POST", "/api/sessions", { cookie, body: { id, gymId: "goodclimbs" } });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(s);
  });

  it("starting a second session ends the first", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    const a = await startSession(app, cookie);
    const b = await startSession(app, cookie, "goodclimbs");
    expect(b.res.status).toBe(201);
    const detail = (await (await call(app, "GET", `/api/sessions/${a.id}`, { cookie })).json()) as SessionDetail;
    expect(detail.session.endedAt).toBe(T0);
    const open = (await (await call(app, "GET", "/api/sessions/open", { cookie })).json()) as ClimbSession;
    expect(open.id).toBe(b.id);
  });

  it("rejects an unknown gym (404) and a bad body (400)", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    expect((await startSession(app, cookie, "nope")).res.status).toBe(404);
    const bad = await call(app, "POST", "/api/sessions", { cookie, body: { id: "x", gymId: "bhive" } });
    expect(bad.status).toBe(400);
  });
});

describe("idle close", () => {
  it("closes at the last attempt once idle for 6h, then blocks attempts with 409", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    const p = await addProblem(app, cookie, s.id);
    t.now = T0 + 1000;
    expect((await addAttempt(app, cookie, s.id, p.id, t.now)).res.status).toBe(201);
    const lastAt = t.now;

    t.now = lastAt + SESSION_IDLE_MS + 1;
    const open = await call(app, "GET", "/api/sessions/open", { cookie });
    expect(await open.json()).toBeNull();
    const detail = (await (await call(app, "GET", `/api/sessions/${s.id}`, { cookie })).json()) as SessionDetail;
    expect(detail.session.endedAt).toBe(lastAt);

    const late = await addAttempt(app, cookie, s.id, p.id, t.now);
    expect(late.res.status).toBe(409);
    expect(((await late.res.json()) as { error: { code: string } }).error.code).toBe("session_closed");
  });

  it("closes an attempt-less session at its started_at, and leaves a fresh one open", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    t.now = T0 + SESSION_IDLE_MS; // exactly 6h: not yet idle
    expect(await (await call(app, "GET", "/api/sessions/open", { cookie })).json()).not.toBeNull();
    t.now = T0 + SESSION_IDLE_MS + 1;
    expect(await (await call(app, "GET", "/api/sessions/open", { cookie })).json()).toBeNull();
    const row = await env.DB.prepare("SELECT ended_at FROM sessions WHERE id = ?").bind(s.id).first<{ ended_at: number }>();
    expect(row!.ended_at).toBe(T0);
  });
});

describe("PATCH /api/sessions/:id", () => {
  it("ends the session; repeating returns it unchanged; other bodies are 400", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    t.now = T0 + 5000;
    const r1 = await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body: { ended: true } });
    expect(r1.status).toBe(200);
    expect(((await r1.json()) as ClimbSession).endedAt).toBe(T0 + 5000);
    t.now = T0 + 9000;
    const r2 = await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body: { ended: true } });
    expect(r2.status).toBe(200);
    expect(((await r2.json()) as ClimbSession).endedAt).toBe(T0 + 5000);
    for (const body of [{}, { ended: false }, { ended: true, gymId: "x" }, { gymId: "goodclimbs" }]) {
      expect((await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body })).status).toBe(400);
    }
    expect((await call(app, "PATCH", `/api/sessions/${uid()}`, { cookie, body: { ended: true } })).status).toBe(404);
  });
});

describe("GET /api/sessions", () => {
  it("lists newest first, optional gym filter, unknown gym gives []", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const a = await startSession(app, cookie, "bhive");
    t.now += 1000;
    const b = await startSession(app, cookie, "goodclimbs");
    t.now += 1000;
    const c = await startSession(app, cookie, "bhive");
    const all = (await (await call(app, "GET", "/api/sessions", { cookie })).json()) as ClimbSession[];
    expect(all.map((s) => s.id)).toEqual([c.id, b.id, a.id]);
    const bh = (await (await call(app, "GET", "/api/sessions?gym=bhive", { cookie })).json()) as ClimbSession[];
    expect(bh.map((s) => s.id)).toEqual([c.id, a.id]);
    expect(await (await call(app, "GET", "/api/sessions?gym=nope", { cookie })).json()).toEqual([]);
  });

  it("caps at 50", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { id: userId, cookie } = await newUser();
    const stmts = Array.from({ length: 55 }, (_, i) =>
      env.DB.prepare("INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, 'bhive', ?, ?)").bind(
        uid(), userId, T0 - (i + 1) * HOUR * 10, T0 - (i + 1) * HOUR * 10 + 1,
      ),
    );
    await env.DB.batch(stmts);
    const list = (await (await call(app, "GET", "/api/sessions", { cookie })).json()) as ClimbSession[];
    expect(list).toHaveLength(50);
  });
});

describe("GET /api/sessions/:id", () => {
  it("returns attempted problems plus fresh untried ones, attempts ordered by ended_at", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    const p1 = await addProblem(app, cookie, s.id);
    const p2 = await addProblem(app, cookie, s.id, "bhive-red", "  slab  ");
    expect(((await p2.res.json()) as { label: string }).label).toBe("slab");
    const a2 = await addAttempt(app, cookie, s.id, p1.id, T0 + 2000, "sent");
    const a1 = await addAttempt(app, cookie, s.id, p1.id, T0 + 1000, "fell");
    const d = (await (await call(app, "GET", `/api/sessions/${s.id}`, { cookie })).json()) as SessionDetail;
    expect(d.problems.map((p) => p.id).sort()).toEqual([p1.id, p2.id].sort());
    expect(d.attempts.map((a) => a.id)).toEqual([a1.id, a2.id]);
  });

  it("excludes a problem created outside the window with no attempts in this session", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { id: userId, cookie } = await newUser();
    const s = await startSession(app, cookie);
    await env.DB.prepare(
      "INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at) VALUES (?, ?, 'bhive', 'bhive-blue', NULL, ?)",
    ).bind(uid(), userId, T0 - 1000).run();
    const d = (await (await call(app, "GET", `/api/sessions/${s.id}`, { cookie })).json()) as SessionDetail;
    expect(d.problems).toEqual([]);
  });
});
