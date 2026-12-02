import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { listGyms } from "../../worker/db/gyms";

describe("schema and gym seed", () => {
  it("seeds four gyms with their scales", async () => {
    const gyms = await listGyms(env.DB);
    expect(gyms.map((g) => [g.slug, g.scaleKind])).toEqual([
      ["bhive", "color"],
      ["boulderworld", "slices"],
      ["goodclimbs", "v"],
      ["zboulderspace", "v"],
    ]);
    const bhive = gyms.find((g) => g.slug === "bhive")!;
    expect(bhive.grades.map((g) => g.colorKey)).toEqual([
      "green", "yellow", "red", "black", "blue", "pink", "teal", "orange",
    ]);
    expect(bhive.grades.at(-1)).toMatchObject({ label: "Wildcard", sortOrder: null, vMin: null });
    expect(gyms.find((g) => g.slug === "boulderworld")!.grades.map((g) => g.label)).toEqual([
      "1", "2", "3", "4", "5", "6", "7", "8",
    ]);
    expect(gyms.find((g) => g.slug === "goodclimbs")!.grades[0].label).toBe("V0");
  });

  it("rejects an attempt result other than fell or sent", async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO users (id, google_sub, email, name, is_demo, created_at) VALUES ('u1','sub1','a@b.c','A',0,1)",
      ),
      env.DB.prepare(
        "INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at) VALUES ('p1','u1','bhive','bhive-green',NULL,1)",
      ),
      env.DB.prepare(
        "INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES ('s1','u1','bhive',1,NULL)",
      ),
    ]);
    await expect(
      env.DB.prepare(
        "INSERT INTO attempts (id, user_id, session_id, problem_id, started_at, ended_at, result) VALUES ('a1','u1','s1','p1',NULL,2,'flash')",
      ).run(),
    ).rejects.toThrow(/CHECK/);
  });

  it("enforces foreign keys on attempts", async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO users (id, google_sub, email, name, is_demo, created_at) VALUES ('u2','sub2','c@d.e','C',0,1)",
      ),
      env.DB.prepare(
        "INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at) VALUES ('p2','u2','bhive','bhive-green',NULL,1)",
      ),
    ]);
    await expect(
      env.DB.prepare(
        "INSERT INTO attempts (id, user_id, session_id, problem_id, started_at, ended_at, result) VALUES ('a2','u2','missing-session','p2',NULL,2,'sent')",
      ).run(),
    ).rejects.toThrow(/FOREIGN KEY/);
  });
});
