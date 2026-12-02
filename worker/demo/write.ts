import { DEMO_USER_ID } from "../../shared/constants";
import { listGyms } from "../db/gyms";
import { demoSeed, generateDemoData } from "./generate";
import type { DemoData } from "./generate";

const CHUNK = 100;

/**
 * Replaces the demo user's data. Every statement is bound to DEMO_USER_ID (the data objects
 * carry no user id), so other users' rows can never be touched. Inserts are DO NOTHING so two
 * simultaneous lazy seeds (same seed, same ids) cannot fail on duplicates.
 */
export async function writeDemoData(db: D1Database, data: DemoData): Promise<void> {
  // FK order: attempts reference problems and sessions; problems reference nothing demo-owned.
  await db.batch([
    db.prepare("DELETE FROM attempts WHERE user_id = ?").bind(DEMO_USER_ID),
    db.prepare("DELETE FROM problems WHERE user_id = ?").bind(DEMO_USER_ID),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(DEMO_USER_ID),
  ]);

  const stmts: D1PreparedStatement[] = [
    ...data.sessions.map((s) =>
      db
        .prepare("INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING")
        .bind(s.id, DEMO_USER_ID, s.gymId, s.startedAt, s.endedAt),
    ),
    ...data.problems.map((p) =>
      db
        .prepare("INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING")
        .bind(p.id, DEMO_USER_ID, p.gymId, p.gradeId, p.label, p.createdAt),
    ),
    ...data.attempts.map((a) =>
      db
        .prepare(
          "INSERT INTO attempts (id, user_id, session_id, problem_id, started_at, ended_at, result) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
        )
        .bind(a.id, DEMO_USER_ID, a.sessionId, a.problemId, a.startedAt, a.endedAt, a.result),
    ),
  ];
  // Chunks run in order, so parents always land before the rows that reference them.
  for (let i = 0; i < stmts.length; i += CHUNK) await db.batch(stmts.slice(i, i + CHUNK));
}

/** Generates demo data relative to `now` (seed = ISO week) and writes it. */
export async function regenerateDemoData(db: D1Database, now: number): Promise<void> {
  await writeDemoData(db, generateDemoData(now, await listGyms(db), demoSeed(now)));
}
