import { describe, expect, it } from "vitest";
import type { OpenProject, Problem } from "../../shared/types";
import { BHIVE_BLUE, DAY, GC_V3, T0, addAttempt, addProblem, newUser, startSession, uid } from "./fixtures";
import { call, makeApp } from "./helpers";

describe("POST /api/problems", () => {
  it("creates with the session's gym, trims label, empty label is null, same id is 200", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    const { id, res } = await addProblem(app, cookie, s.id, BHIVE_BLUE, "  corner  ");
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id, gymId: "bhive", gradeId: BHIVE_BLUE, label: "corner", createdAt: T0 });
    const again = await call(app, "POST", "/api/problems", {
      cookie,
      body: { id, sessionId: s.id, gradeId: "bhive-red", label: "other" },
    });
    expect(again.status).toBe(200);
    expect(((await again.json()) as Problem).gradeId).toBe(BHIVE_BLUE);
    const blank = await addProblem(app, cookie, s.id, BHIVE_BLUE, "   ");
    expect(((await blank.res.json()) as Problem).label).toBeNull();
    const none = await addProblem(app, cookie, s.id);
    expect(((await none.res.json()) as Problem).label).toBeNull();
  });

  it("rejects a label over 60 characters, accepts exactly 60", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    expect((await addProblem(app, cookie, s.id, BHIVE_BLUE, "x".repeat(61))).res.status).toBe(400);
    expect((await addProblem(app, cookie, s.id, BHIVE_BLUE, "x".repeat(60))).res.status).toBe(201);
  });

  it("404 for a grade from another gym, 404 for an unknown session", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    const s = await startSession(app, cookie, "bhive");
    expect((await addProblem(app, cookie, s.id, GC_V3)).res.status).toBe(404);
    expect((await addProblem(app, cookie, uid())).res.status).toBe(404);
  });

  it("409 session_closed when the session has ended", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    const s = await startSession(app, cookie);
    await call(app, "PATCH", `/api/sessions/${s.id}`, { cookie, body: { ended: true } });
    const r = await addProblem(app, cookie, s.id);
    expect(r.res.status).toBe(409);
    expect(((await r.res.json()) as { error: { code: string } }).error.code).toBe("session_closed");
  });
});

describe("GET /api/problems", () => {
  it("requires gym; lists the user's problems at the gym", async () => {
    const app = makeApp();
    const { cookie } = await newUser();
    expect((await call(app, "GET", "/api/problems", { cookie })).status).toBe(400);
    expect((await call(app, "GET", "/api/problems?open=1", { cookie })).status).toBe(400);
    const s = await startSession(app, cookie);
    const p = await addProblem(app, cookie, s.id);
    const list = (await (await call(app, "GET", "/api/problems?gym=bhive", { cookie })).json()) as Problem[];
    expect(list.map((x) => x.id)).toEqual([p.id]);
    expect(await (await call(app, "GET", "/api/problems?gym=goodclimbs", { cookie })).json()).toEqual([]);
  });

  it("open=1: unsent within 30d listed with stats; sent and stale are not", async () => {
    const t = { now: T0 };
    const app = makeApp({ now: () => t.now });
    const { cookie } = await newUser();
    // Old sessions are inserted through the API at earlier clock times.
    t.now = T0 - 31 * DAY;
    const sOld = await startSession(app, cookie);
    const stale = await addProblem(app, cookie, sOld.id);
    await addAttempt(app, cookie, sOld.id, stale.id, t.now + 1000);

    t.now = T0 - 10 * DAY;
    const s1 = await startSession(app, cookie);
    const open1 = await addProblem(app, cookie, s1.id, BHIVE_BLUE, "proj");
    const sent = await addProblem(app, cookie, s1.id);
    await addAttempt(app, cookie, s1.id, open1.id, t.now + 1000, "fell");
    await addAttempt(app, cookie, s1.id, sent.id, t.now + 2000, "sent");

    t.now = T0 - 2 * DAY;
    const s2 = await startSession(app, cookie);
    const open2 = await addProblem(app, cookie, s2.id);
    await addAttempt(app, cookie, s2.id, open1.id, t.now + 1000, "fell");
    await addAttempt(app, cookie, s2.id, open2.id, t.now + 2000, "fell");

    t.now = T0;
    const list = (await (await call(app, "GET", "/api/problems?gym=bhive&open=1", { cookie })).json()) as OpenProject[];
    expect(list.map((p) => p.id)).toEqual([open2.id, open1.id]);
    const p1 = list[1]!;
    expect(p1.attemptCount).toBe(2);
    expect(p1.firstTriedAt).toBe(T0 - 10 * DAY + 1000);
    expect(p1.label).toBe("proj");
  });
});
