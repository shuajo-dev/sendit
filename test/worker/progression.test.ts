import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Progression, ProgressionRow } from "../../shared/types";
import { BHIVE_BLUE, T0, DAY, newUser, uid } from "./fixtures";
import { call, makeApp } from "./helpers";

type Res = "fell" | "sent";

async function addSession(userId: string, startedAt: number, gym = "bhive") {
  const id = uid();
  await env.DB.prepare("INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, userId, gym, startedAt, startedAt + 1000)
    .run();
  return id;
}

async function addProb(userId: string, gradeId = BHIVE_BLUE, gym = "bhive") {
  const id = uid();
  await env.DB.prepare("INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at) VALUES (?, ?, ?, ?, NULL, ?)")
    .bind(id, userId, gym, gradeId, T0)
    .run();
  return id;
}

async function addAtt(
  userId: string,
  sessionId: string,
  problemId: string,
  endedAt: number,
  result: Res,
  startedAt: number | null = null,
  id = uid(),
) {
  await env.DB.prepare(
    "INSERT INTO attempts (id, user_id, session_id, problem_id, started_at, ended_at, result) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, userId, sessionId, problemId, startedAt, endedAt, result)
    .run();
}

/** One user's fixture: S1 < S2 < S3 at BHive, blue grade. */
async function seed(userId: string) {
  const [s1, s2, s3] = [await addSession(userId, T0), await addSession(userId, T0 + DAY), await addSession(userId, T0 + 2 * DAY)];
  const [p1, p2, p3] = [await addProb(userId), await addProb(userId), await addProb(userId)];
  await addAtt(userId, s1, p1, T0 + 10, "sent", T0 + 5); // P1 flashed in S1
  await addAtt(userId, s1, p2, T0 + 20, "fell");
  await addAtt(userId, s1, p2, T0 + 30, "fell"); // P2 tried, not sent in S1
  await addAtt(userId, s2, p2, T0 + DAY + 10, "sent"); // P2 sent in S2 (not a flash)
  await addAtt(userId, s3, p2, T0 + 2 * DAY + 10, "sent"); // re-send in S3
  await addAtt(userId, s3, p3, T0 + 2 * DAY + 20, "sent", null); // P3 flashed, null startedAt
  return { s1, s2, s3 };
}

async function get(cookie: string, gym = "bhive") {
  const res = await call(makeApp(), "GET", `/api/progression?gym=${gym}`, { cookie });
  return { res, body: (await res.json()) as Progression };
}

const row = (rows: ProgressionRow[], sessionId: string, gradeId = BHIVE_BLUE) =>
  rows.find((r) => r.sessionId === sessionId && r.gradeId === gradeId)!;

describe("GET /api/progression", () => {
  it("buckets each problem once per session x grade", async () => {
    const { id, cookie } = await newUser();
    const { s1, s2, s3 } = await seed(id);
    const { res, body } = await get(cookie);
    expect(res.status).toBe(200);
    expect(body.gymId).toBe("bhive");
    expect(body.rows).toHaveLength(3);
    expect(row(body.rows, s1)).toEqual({ sessionId: s1, startedAt: T0, gradeId: BHIVE_BLUE, flashed: 1, sent: 0, triedNotSent: 1, attempts: 3 });
    expect(row(body.rows, s2)).toMatchObject({ flashed: 0, sent: 1, triedNotSent: 0, attempts: 1 });
    expect(row(body.rows, s3)).toMatchObject({ flashed: 1, sent: 1, triedNotSent: 0, attempts: 2 });
    expect(body.rows.map((r) => r.sessionId)).toEqual([s1, s2, s3]);
  });

  it("a problem flashed in S1 and repeated in S2 is sent, not flashed, in S2", async () => {
    const { id, cookie } = await newUser();
    const s1 = await addSession(id, T0);
    const s2 = await addSession(id, T0 + DAY);
    const p = await addProb(id);
    await addAtt(id, s1, p, T0 + 10, "sent");
    await addAtt(id, s2, p, T0 + DAY + 10, "sent");
    const { body } = await get(cookie);
    expect(row(body.rows, s1)).toMatchObject({ flashed: 1, sent: 0 });
    expect(row(body.rows, s2)).toMatchObject({ flashed: 0, sent: 1 });
  });

  it("a problem whose first attempt was a fall is never a flash, even if sent later in the same session", async () => {
    const { id, cookie } = await newUser();
    const s1 = await addSession(id, T0);
    const p = await addProb(id);
    await addAtt(id, s1, p, T0 + 10, "fell");
    await addAtt(id, s1, p, T0 + 20, "sent");
    const { body } = await get(cookie);
    expect(row(body.rows, s1)).toMatchObject({ flashed: 0, sent: 1, triedNotSent: 0, attempts: 2 });
  });

  it("two attempts with the same ended_at count the problem once", async () => {
    const { id, cookie } = await newUser();
    const s1 = await addSession(id, T0);
    const p = await addProb(id);
    await addAtt(id, s1, p, T0 + 10, "fell", null, "a-" + uid());
    await addAtt(id, s1, p, T0 + 10, "sent", null, "b-" + uid());
    const { body } = await get(cookie);
    // Tiebreak by id: the "a" (fell) attempt is first, so this is a send, not a flash.
    expect(row(body.rows, s1)).toMatchObject({ flashed: 0, sent: 1, triedNotSent: 0, attempts: 2 });
  });

  it("another user's identical data does not change any number", async () => {
    const a = await newUser("a");
    const b = await newUser("b");
    const { s1, s2, s3 } = await seed(a.id);
    const before = (await get(a.cookie)).body;
    await seed(b.id);
    const after = (await get(a.cookie)).body;
    expect(after).toEqual(before);
    expect(row(after.rows, s1).attempts).toBe(3);
    expect(after.rows.map((r) => r.sessionId)).toEqual([s1, s2, s3]);
    expect((await get(b.cookie)).body.rows).toHaveLength(3);
  });

  it("returns empty rows for an unknown gym and 400 for a missing gym", async () => {
    const { cookie } = await newUser();
    const { body } = await get(cookie, "no-such-gym");
    expect(body).toEqual({ gymId: "no-such-gym", rows: [] });
    const res = await call(makeApp(), "GET", "/api/progression", { cookie });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_query");
  });

  it("requires auth", async () => {
    const res = await call(makeApp(), "GET", "/api/progression?gym=bhive");
    expect(res.status).toBe(401);
  });
});
