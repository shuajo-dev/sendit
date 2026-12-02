import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { ClimbSession } from "../../shared/types";
import { BHIVE_BLUE, T0, addAttempt, addProblem, newUser, startSession, uid } from "./fixtures";
import { call, makeApp } from "./helpers";

async function snapshot(userId: string) {
  const q = (table: string) =>
    env.DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY id`).bind(userId).all().then((r) => r.results);
  return JSON.stringify({ sessions: await q("sessions"), problems: await q("problems"), attempts: await q("attempts") });
}

describe("user scoping matrix (B using A's ids)", () => {
  it("B gets 404 or [] everywhere and A's rows are byte-for-byte unchanged", async () => {
    const app = makeApp();
    const A = await newUser("a");
    const B = await newUser("b");
    const s = await startSession(app, A.cookie);
    const p = await addProblem(app, A.cookie, s.id, BHIVE_BLUE, "mine");
    const a = await addAttempt(app, A.cookie, s.id, p.id, T0 + 5, "fell");
    const before = await snapshot(A.id);
    const jsonOf = async (r: Response) => (r.status === 204 ? null : r.json());

    // Reads
    expect((await call(app, "GET", `/api/sessions/${s.id}`, { cookie: B.cookie })).status).toBe(404);
    expect(await jsonOf(await call(app, "GET", "/api/sessions", { cookie: B.cookie }))).toEqual([]);
    expect(await jsonOf(await call(app, "GET", "/api/sessions?gym=bhive", { cookie: B.cookie }))).toEqual([]);
    expect(await jsonOf(await call(app, "GET", "/api/sessions/open", { cookie: B.cookie }))).toBeNull();
    expect(await jsonOf(await call(app, "GET", "/api/problems?gym=bhive", { cookie: B.cookie }))).toEqual([]);
    expect(await jsonOf(await call(app, "GET", "/api/problems?gym=bhive&open=1", { cookie: B.cookie }))).toEqual([]);

    // Writes against A's ids
    expect((await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie: B.cookie, body: { ended: true } })).status).toBe(404);
    expect((await call(app, "DELETE", `/api/attempts/${a.id}`, { cookie: B.cookie })).status).toBe(404);

    // Idempotent creates with A's ids must not reveal or touch A's rows
    const dupSession = await call(app, "POST", "/api/sessions", { cookie: B.cookie, body: { id: s.id, gymId: "bhive" } });
    expect(dupSession.status).toBe(404);
    expect(JSON.stringify(await dupSession.json())).not.toContain("mine");
    const dupProblem = await call(app, "POST", "/api/problems", {
      cookie: B.cookie,
      body: { id: p.id, sessionId: s.id, gradeId: BHIVE_BLUE },
    });
    expect(dupProblem.status).toBe(404);

    // B's own session, but A's problem / A's attempt id
    const bs = await startSession(app, B.cookie);
    expect(bs.res.status).toBe(201);
    const dupOwnSessionProblem = await call(app, "POST", "/api/problems", {
      cookie: B.cookie,
      body: { id: p.id, sessionId: bs.id, gradeId: BHIVE_BLUE },
    });
    expect(dupOwnSessionProblem.status).toBe(404);
    expect((await addAttempt(app, B.cookie, bs.id, p.id, T0)).res.status).toBe(404);
    expect((await addAttempt(app, B.cookie, s.id, p.id, T0)).res.status).toBe(404);
    const dupAttempt = await call(app, "POST", "/api/attempts", {
      cookie: B.cookie,
      body: { id: a.id, sessionId: bs.id, problemId: (await addProblem(app, B.cookie, bs.id)).id, endedAt: T0, result: "sent" },
    });
    expect(dupAttempt.status).toBe(404);

    expect(await snapshot(A.id)).toBe(before);
    // B's own list contains only B's session.
    const bList = (await (await call(app, "GET", "/api/sessions", { cookie: B.cookie })).json()) as ClimbSession[];
    expect(bList.map((x) => x.id)).toEqual([bs.id]);
    expect(await snapshot(A.id)).toBe(before);
  });

  it("B starting a session does not end A's open session", async () => {
    const app = makeApp();
    const A = await newUser("a2");
    const B = await newUser("b2");
    const s = await startSession(app, A.cookie);
    await startSession(app, B.cookie);
    const open = (await (await call(app, "GET", "/api/sessions/open", { cookie: A.cookie })).json()) as ClimbSession;
    expect(open.id).toBe(s.id);
  });

  it("the demo user's session list holds only demo rows", async () => {
    const app = makeApp();
    const demo = await newUser("demo");
    await env.DB.prepare("UPDATE users SET is_demo = 1 WHERE id = ?").bind(demo.id).run();
    const other = await newUser("other");
    await startSession(app, other.cookie);
    await env.DB.prepare("INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, 'bhive', ?, ?)")
      .bind(uid(), demo.id, T0 - 1000, T0 - 500).run();
    const list = (await (await call(app, "GET", "/api/sessions", { cookie: demo.cookie })).json()) as ClimbSession[];
    expect(list).toHaveLength(1);
    const ids = new Set((await env.DB.prepare("SELECT id FROM sessions WHERE user_id = ?").bind(demo.id).all<{ id: string }>()).results.map((r) => r.id));
    expect(ids.has(list[0]!.id)).toBe(true);
  });
});
