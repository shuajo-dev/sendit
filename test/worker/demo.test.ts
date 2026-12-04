import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_USER_ID } from "../../shared/constants";
import { getProgression } from "../../worker/db/progression";
import { listGyms } from "../../worker/db/gyms";
import { demoSeed, generateDemoData, isoWeek, manilaDayStart, mulberry32 } from "../../worker/demo/generate";
import { regenerateDemoData, writeDemoData } from "../../worker/demo/write";
import { DAY, HOUR, BHIVE_BLUE, newUser, uid } from "./fixtures";
import { call, makeApp } from "./helpers";

const NOW = Date.UTC(2026, 11, 2, 4, 30); // Wed 2026-12-02 12:30 Manila
const MANILA = 8 * HOUR;

async function counts(userId = DEMO_USER_ID) {
  const n = async (t: string) =>
    (await env.DB.prepare(`SELECT COUNT(*) AS c FROM ${t} WHERE user_id = ?`).bind(userId).first<{ c: number }>())!.c;
  return { sessions: await n("sessions"), problems: await n("problems"), attempts: await n("attempts") };
}

async function wipeDemo() {
  for (const t of ["attempts", "problems", "sessions"]) {
    await env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(DEMO_USER_ID).run();
  }
}

describe("helpers", () => {
  it("mulberry32 is deterministic and in [0, 1)", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const xs = Array.from({ length: 50 }, () => a());
    expect(xs).toEqual(Array.from({ length: 50 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(8)()).not.toBe(xs[0]);
  });

  it("isoWeek follows ISO-8601 around year edges", () => {
    expect(isoWeek(Date.UTC(2026, 11, 2))).toBe(49);
    expect(isoWeek(Date.UTC(2021, 0, 3))).toBe(53);
    expect(isoWeek(Date.UTC(2024, 11, 30))).toBe(1);
    expect(demoSeed(Date.UTC(2026, 11, 2))).toBe(49);
  });

  it("manilaDayStart returns local midnight (UTC+8)", () => {
    const start = manilaDayStart(Date.UTC(2026, 11, 2, 20, 0)); // 04:00 Manila on Dec 3
    expect(start).toBe(Date.UTC(2026, 11, 2, 16, 0));
    expect((start + MANILA) % DAY).toBe(0);
  });
});

describe("generateDemoData", () => {
  it("spans about 6 weeks over 2 gyms with 2-3 sessions a week", async () => {
    const gyms = await listGyms(env.DB);
    const { sessions } = generateDemoData(NOW, gyms, demoSeed(NOW));
    expect(sessions.length).toBeGreaterThanOrEqual(12);
    expect(sessions.length).toBeLessThanOrEqual(18);
    expect(new Set(sessions.map((s) => s.gymId))).toEqual(new Set(["bhive", "goodclimbs"]));
    for (const s of sessions) {
      expect(s.startedAt).toBeGreaterThanOrEqual(NOW - 42 * DAY);
      expect(s.endedAt).not.toBeNull();
      expect(s.endedAt!).toBeLessThanOrEqual(NOW - DAY);
      const dur = s.endedAt! - s.startedAt;
      expect(dur).toBeGreaterThanOrEqual(1.5 * HOUR);
      expect(dur).toBeLessThanOrEqual(3 * HOUR);
      const hour = ((s.startedAt + MANILA) % DAY) / HOUR;
      expect(hour).toBeGreaterThanOrEqual(17);
      expect(hour).toBeLessThan(20);
    }
    const first = Math.min(...sessions.map((s) => s.startedAt));
    const perWeek = new Map<number, number>();
    for (const s of sessions) {
      const w = Math.floor((s.startedAt - first) / (7 * DAY));
      perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
    }
    expect(Math.max(...perWeek.values())).toBeLessThanOrEqual(4);
  });

  it("every demo attempt records a Start", async () => {
    const gyms = await listGyms(env.DB);
    const { attempts } = generateDemoData(NOW, gyms, demoSeed(NOW));
    expect(attempts.length).toBeGreaterThan(0);
    for (const a of attempts) {
      expect(a.startedAt).not.toBeNull();
      expect(a.startedAt!).toBeLessThanOrEqual(a.endedAt);
    }
  });

  it("is deterministic for the same now and seed, with uuid-shaped ids", async () => {
    const gyms = await listGyms(env.DB);
    const a = generateDemoData(NOW, gyms, 49);
    const b = generateDemoData(NOW, gyms, 49);
    expect(a).toEqual(b);
    expect(generateDemoData(NOW, gyms, 50)).not.toEqual(a);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    for (const row of [...a.sessions, ...a.problems, ...a.attempts]) expect(row.id).toMatch(uuid);
    const ids = [...a.sessions, ...a.problems, ...a.attempts].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps attempts consistent with their problem and session", async () => {
    const gyms = await listGyms(env.DB);
    const { sessions, problems, attempts } = generateDemoData(NOW, gyms, demoSeed(NOW));
    const sById = new Map(sessions.map((s) => [s.id, s]));
    const pById = new Map(problems.map((p) => [p.id, p]));
    const firstEnd = new Map<string, number>();
    for (const a of attempts) {
      const s = sById.get(a.sessionId)!;
      const p = pById.get(a.problemId)!;
      expect(s).toBeDefined();
      expect(p).toBeDefined();
      expect(p.gymId).toBe(s.gymId);
      expect(a.endedAt).toBeGreaterThanOrEqual(s.startedAt);
      expect(a.endedAt).toBeLessThanOrEqual(s.endedAt!);
      expect(a.startedAt!).toBeGreaterThanOrEqual(s.startedAt);
      expect(a.startedAt!).toBeLessThan(a.endedAt);
      firstEnd.set(p.id, Math.min(firstEnd.get(p.id) ?? Infinity, a.endedAt));
    }
    for (const p of problems) {
      expect(firstEnd.has(p.id)).toBe(true);
      expect(p.createdAt).toBeLessThanOrEqual(firstEnd.get(p.id)!);
      if (p.label !== null) expect(p.label.length).toBeLessThanOrEqual(24);
    }
    expect(attempts.length).toBeLessThan(600);
    expect(sessions.length + problems.length + attempts.length).toBeLessThan(900);
  });

  it("carries some projects across sessions and has flashes", async () => {
    const gyms = await listGyms(env.DB);
    const { problems, attempts } = generateDemoData(NOW, gyms, demoSeed(NOW));
    const sessionsPerProblem = new Map<string, Set<string>>();
    for (const a of attempts) {
      (sessionsPerProblem.get(a.problemId) ?? sessionsPerProblem.set(a.problemId, new Set()).get(a.problemId)!).add(a.sessionId);
    }
    expect([...sessionsPerProblem.values()].some((s) => s.size > 1)).toBe(true);
    const firstAttempt = new Map<string, string>();
    for (const a of [...attempts].sort((x, y) => x.endedAt - y.endedAt)) {
      if (!firstAttempt.has(a.problemId)) firstAttempt.set(a.problemId, a.result);
    }
    expect([...firstAttempt.values()].filter((r) => r === "sent").length).toBeGreaterThan(5);
    expect(problems.length).toBe(firstAttempt.size);
  });
});

describe("writeDemoData", () => {
  beforeEach(wipeDemo);

  it("scripts a BHive blue slump visible through getProgression", async () => {
    const gyms = await listGyms(env.DB);
    await writeDemoData(env.DB, generateDemoData(NOW, gyms, demoSeed(NOW)));
    const rows = (await getProgression(env.DB, DEMO_USER_ID, "bhive")).filter((r) => r.gradeId === BHIVE_BLUE);
    const totals = rows.map((r) => r.flashed + r.sent);
    expect(totals.length).toBeGreaterThanOrEqual(4);
    const last4 = totals.slice(-4);
    expect(last4[1]).toBeLessThan(last4[0]!);
    expect(last4[2]).toBeLessThan(last4[1]!);
    expect(last4[3]).toBeLessThan(last4[2]!);
    expect(last4).toEqual([5, 4, 2, 1]);
  });

  it("slump holds for other seeds and clocks", async () => {
    const gyms = await listGyms(env.DB);
    for (const [now, seed] of [[NOW + 3 * DAY, 3], [NOW - 90 * DAY, 11], [NOW + 200 * DAY, 52]] as const) {
      await wipeDemo();
      await writeDemoData(env.DB, generateDemoData(now, gyms, seed));
      const rows = (await getProgression(env.DB, DEMO_USER_ID, "bhive")).filter((r) => r.gradeId === BHIVE_BLUE);
      expect(rows.map((r) => r.flashed + r.sent).slice(-4)).toEqual([5, 4, 2, 1]);
    }
  });

  it("replaces previous demo data and leaves other users untouched", async () => {
    const other = await newUser("keep");
    const sid = uid();
    const pid = uid();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, 'bhive', 1, 2)").bind(sid, other.id),
      env.DB.prepare("INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at) VALUES (?, ?, 'bhive', ?, NULL, 1)").bind(pid, other.id, BHIVE_BLUE),
      env.DB.prepare("INSERT INTO attempts (id, user_id, session_id, problem_id, started_at, ended_at, result) VALUES (?, ?, ?, ?, NULL, 1, 'sent')").bind(uid(), other.id, sid, pid),
    ]);
    const gyms = await listGyms(env.DB);
    const data = generateDemoData(NOW, gyms, 49);
    await writeDemoData(env.DB, data);
    const first = await counts();
    expect(first).toEqual({ sessions: data.sessions.length, problems: data.problems.length, attempts: data.attempts.length });
    await writeDemoData(env.DB, generateDemoData(NOW + DAY, gyms, 49));
    const second = await counts();
    expect(second.sessions).toBeGreaterThan(0);
    expect(await counts(other.id)).toEqual({ sessions: 1, problems: 1, attempts: 1 });
  });

  it("stamps every row with the demo user id and tolerates an id collision", async () => {
    const gyms = await listGyms(env.DB);
    const data = generateDemoData(NOW, gyms, 49);
    await writeDemoData(env.DB, data);
    // A concurrent seed writing the same ids must not fail.
    const stmts = data.sessions.slice(0, 2);
    await expect(writeDemoData(env.DB, { sessions: stmts, problems: [], attempts: [] })).resolves.toBeUndefined();
    const ours = { sessions: data.sessions, problems: data.problems, attempts: data.attempts };
    for (const [t, rows] of Object.entries(ours)) {
      const ids = rows.map((r) => r.id);
      let wrong = 0;
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const r = await env.DB.prepare(`SELECT COUNT(*) AS c FROM ${t} WHERE user_id != ? AND id IN (${chunk.map(() => "?").join(",")})`)
          .bind(DEMO_USER_ID, ...chunk)
          .first<{ c: number }>();
        wrong += r!.c;
      }
      expect(wrong).toBe(0);
    }
  });
});

describe("scheduled and demo login", () => {
  beforeEach(wipeDemo);

  it("scheduled twice leaves identical demo row counts", async () => {
    const app = makeApp({ now: () => NOW });
    await app.scheduled(env);
    const a = await counts();
    expect(a.sessions).toBeGreaterThan(0);
    await app.scheduled(env);
    expect(await counts()).toEqual(a);
  });

  it("scheduled and a non-demo user's rows", async () => {
    const other = await newUser("cron");
    const sid = uid();
    await env.DB.prepare("INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, 'bhive', 1, 2)").bind(sid, other.id).run();
    const app = makeApp({ now: () => NOW });
    await app.scheduled(env);
    expect(await counts(other.id)).toEqual({ sessions: 1, problems: 0, attempts: 0 });
  });

  it("concurrent lazy seeds both succeed and match a single seed", async () => {
    await regenerateDemoData(env.DB, NOW, "insert");
    const single = await counts();
    await wipeDemo();
    await Promise.all([regenerateDemoData(env.DB, NOW, "insert"), regenerateDemoData(env.DB, NOW, "insert")]);
    expect(await counts()).toEqual(single);
    const rows = (await getProgression(env.DB, DEMO_USER_ID, "bhive")).filter((r) => r.gradeId === BHIVE_BLUE);
    expect(rows.map((r) => r.flashed + r.sent).slice(-4)).toEqual([5, 4, 2, 1]);
  });

  it("demo login seeds an empty demo account, then does not reseed", async () => {
    const app = makeApp({ now: () => NOW });
    expect(await counts()).toEqual({ sessions: 0, problems: 0, attempts: 0 });
    const res = await call(app, "POST", "/api/auth/demo");
    expect(res.status).toBe(204);
    const seeded = await counts();
    expect(seeded.sessions).toBeGreaterThan(0);
    const open = await env.DB.prepare("SELECT COUNT(*) AS c FROM sessions WHERE user_id = ? AND ended_at IS NULL").bind(DEMO_USER_ID).first<{ c: number }>();
    expect(open!.c).toBe(0);
    const ids = (await env.DB.prepare("SELECT id FROM sessions WHERE user_id = ? ORDER BY id").bind(DEMO_USER_ID).all()).results;
    await call(makeApp({ now: () => NOW + 5 * DAY }), "POST", "/api/auth/demo");
    expect((await env.DB.prepare("SELECT id FROM sessions WHERE user_id = ? ORDER BY id").bind(DEMO_USER_ID).all()).results).toEqual(ids);
  });
});
