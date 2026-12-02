import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Attempt } from "../../shared/types";
import { GC_V3, T0, addAttempt, addProblem, newUser, startSession, uid } from "./fixtures";
import { call, makeApp } from "./helpers";

const count = (id: string) =>
  env.DB.prepare("SELECT COUNT(*) AS n FROM attempts WHERE id = ?").bind(id).first<{ n: number }>().then((r) => r!.n);

async function setup() {
  const app = makeApp();
  const { id: userId, cookie } = await newUser();
  const s = await startSession(app, cookie);
  const p = await addProblem(app, cookie, s.id);
  return { app, userId, cookie, s, p };
}

describe("POST /api/attempts", () => {
  it("same attempt id twice: both 2xx, one row", async () => {
    const { app, cookie, s, p } = await setup();
    const id = uid();
    const body = { id, sessionId: s.id, problemId: p.id, endedAt: T0, result: "fell" };
    const r1 = await call(app, "POST", "/api/attempts", { cookie, body });
    const r2 = await call(app, "POST", "/api/attempts", { cookie, body });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(await count(id)).toBe(1);
    expect(await r2.json()).toEqual(await r1.json());
  });

  it("stores NULL when startedAt is omitted, and the value when given", async () => {
    const { app, cookie, s, p } = await setup();
    const a = await addAttempt(app, cookie, s.id, p.id, T0 + 10);
    expect(((await a.res.json()) as Attempt).startedAt).toBeNull();
    const row = await env.DB.prepare("SELECT started_at FROM attempts WHERE id = ?").bind(a.id).first<{ started_at: number | null }>();
    expect(row!.started_at).toBeNull();
    const b = await addAttempt(app, cookie, s.id, p.id, T0 + 20, "sent", T0 + 5);
    expect(((await b.res.json()) as Attempt).startedAt).toBe(T0 + 5);
  });

  it("takes user_id from the session, ignoring a body userId", async () => {
    const { app, userId, cookie, s, p } = await setup();
    const id = uid();
    await call(app, "POST", "/api/attempts", {
      cookie,
      body: { id, userId: "someone-else", sessionId: s.id, problemId: p.id, endedAt: T0, result: "fell" },
    });
    const row = await env.DB.prepare("SELECT user_id FROM attempts WHERE id = ?").bind(id).first<{ user_id: string }>();
    expect(row!.user_id).toBe(userId);
  });

  it("400 for startedAt after endedAt, bad result, bad ids", async () => {
    const { app, cookie, s, p } = await setup();
    const base = { id: uid(), sessionId: s.id, problemId: p.id, endedAt: T0, result: "fell" };
    for (const patch of [{ startedAt: T0 + 1 }, { result: "flash" }, { id: "nope" }, { endedAt: 1.5 }]) {
      const r = await call(app, "POST", "/api/attempts", { cookie, body: { ...base, ...patch } });
      expect(r.status).toBe(400);
    }
    expect((await call(app, "POST", "/api/attempts", { cookie, body: { ...base, startedAt: T0 } })).status).toBe(201);
  });

  it("404 for a problem at another gym or an unknown problem/session", async () => {
    const { app, cookie, s } = await setup();
    const other = await startSession(app, cookie, "goodclimbs");
    const gcProblem = await addProblem(app, cookie, other.id, GC_V3);
    // `other` ended `s`; open a fresh bhive session and use the goodclimbs problem there.
    const s3 = await startSession(app, cookie, "bhive");
    expect((await addAttempt(app, cookie, s3.id, gcProblem.id, T0)).res.status).toBe(404);
    expect((await addAttempt(app, cookie, s3.id, uid(), T0)).res.status).toBe(404);
    expect((await addAttempt(app, cookie, uid(), gcProblem.id, T0)).res.status).toBe(404);
    expect(s.id).not.toBe(s3.id);
  });

  it("409 when the session is ended", async () => {
    const { app, cookie, s, p } = await setup();
    await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body: { ended: true } });
    expect((await addAttempt(app, cookie, s.id, p.id, T0)).res.status).toBe(409);
  });

  it("a retry of a stored attempt still succeeds after the session ended", async () => {
    const { app, cookie, s, p } = await setup();
    const a = await addAttempt(app, cookie, s.id, p.id, T0);
    await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body: { ended: true } });
    const retry = await call(app, "POST", "/api/attempts", {
      cookie,
      body: { id: a.id, sessionId: s.id, problemId: p.id, endedAt: T0, result: "fell" },
    });
    expect(retry.status).toBe(200);
  });
});

describe("DELETE /api/attempts/:id", () => {
  it("removes the row (204); 404 when missing; 409 after the session ended", async () => {
    const { app, cookie, s, p } = await setup();
    const a = await addAttempt(app, cookie, s.id, p.id, T0);
    expect((await call(app, "DELETE", `/api/attempts/${a.id}`, { cookie })).status).toBe(204);
    expect(await count(a.id)).toBe(0);
    expect((await call(app, "DELETE", `/api/attempts/${a.id}`, { cookie })).status).toBe(404);

    const b = await addAttempt(app, cookie, s.id, p.id, T0);
    await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body: { ended: true } });
    const r = await call(app, "DELETE", `/api/attempts/${b.id}`, { cookie });
    expect(r.status).toBe(409);
    expect(await count(b.id)).toBe(1);
  });
});

describe("attempt timestamp bounds", () => {
  it("rejects negative and far-future timestamps; accepts small clock skew", async () => {
    const { app, cookie, s, p } = await setup();
    expect((await addAttempt(app, cookie, s.id, p.id, -1)).res.status).toBe(400);
    expect((await addAttempt(app, cookie, s.id, p.id, T0 + 10 * 60 * 1000)).res.status).toBe(400);
    expect((await addAttempt(app, cookie, s.id, p.id, T0 + 60 * 1000)).res.status).toBe(201);
    const r = await addAttempt(app, cookie, s.id, p.id, T0, "fell", -5);
    expect(r.res.status).toBe(400);
    const f = await addAttempt(app, cookie, s.id, p.id, T0 + 1000, "fell", T0 + 10 * 60 * 1000);
    expect(f.res.status).toBe(400);
  });

  it("a backdated attempt does not close the session it was logged in", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    const p = await addProblem(app, cookie, s.id);
    t.now = T0 + 60 * 60 * 1000;
    expect((await addAttempt(app, cookie, s.id, p.id, t.now - 7 * 60 * 60 * 1000)).res.status).toBe(201);
    const open = (await (await call(app, "GET", "/api/sessions/open", { cookie })).json()) as { id: string } | null;
    expect(open?.id).toBe(s.id);
  });

  it("idle close never sets ended_at before started_at", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    const p = await addProblem(app, cookie, s.id);
    await addAttempt(app, cookie, s.id, p.id, T0 - 7 * 60 * 60 * 1000);
    t.now = T0 + 7 * 60 * 60 * 1000;
    expect(await (await call(app, "GET", "/api/sessions/open", { cookie })).json()).toBeNull();
    const row = await env.DB.prepare("SELECT started_at, ended_at FROM sessions WHERE id = ?")
      .bind(s.id).first<{ started_at: number; ended_at: number }>();
    expect(row!.ended_at).toBeGreaterThanOrEqual(row!.started_at);
  });
});
