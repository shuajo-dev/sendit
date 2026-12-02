import type { OpenProject, Problem } from "../../shared/types";
import { OPEN_PROJECT_WINDOW_MS } from "../../shared/constants";

interface ProblemRow {
  id: string;
  gym_id: string;
  grade_id: string;
  label: string | null;
  created_at: number;
}

export const toProblem = (r: ProblemRow): Problem => ({
  id: r.id,
  gymId: r.gym_id,
  gradeId: r.grade_id,
  label: r.label,
  createdAt: r.created_at,
});

export async function getProblem(db: D1Database, userId: string, id: string): Promise<Problem | null> {
  const row = await db
    .prepare("SELECT id, gym_id, grade_id, label, created_at FROM problems WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first<ProblemRow>();
  return row ? toProblem(row) : null;
}

export async function listProblems(db: D1Database, userId: string, gymId: string): Promise<Problem[]> {
  const { results } = await db
    .prepare(
      `SELECT id, gym_id, grade_id, label, created_at FROM problems
        WHERE user_id = ? AND gym_id = ?
        ORDER BY created_at DESC, id`,
    )
    .bind(userId, gymId)
    .all<ProblemRow>();
  return results.map(toProblem);
}

/** Unsent problems at the gym with an attempt inside the window, newest attempt first. */
export async function listOpenProjects(
  db: D1Database,
  userId: string,
  gymId: string,
  now: number,
): Promise<OpenProject[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.gym_id, p.grade_id, p.label, p.created_at,
              MIN(a.ended_at) AS first_tried_at, COUNT(*) AS attempt_count
         FROM problems p
         JOIN attempts a ON a.problem_id = p.id AND a.user_id = ?
        WHERE p.user_id = ? AND p.gym_id = ?
        GROUP BY p.id
       HAVING SUM(a.result = 'sent') = 0 AND MAX(a.ended_at) >= ?
        ORDER BY MAX(a.ended_at) DESC, p.id`,
    )
    .bind(userId, userId, gymId, now - OPEN_PROJECT_WINDOW_MS)
    .all<ProblemRow & { first_tried_at: number; attempt_count: number }>();
  return results.map((r) => ({
    ...toProblem(r),
    firstTriedAt: r.first_tried_at,
    attemptCount: r.attempt_count,
  }));
}

/** Idempotent on `id`. The gym is the session's, resolved in SQL against the user's own session. */
export async function createProblem(
  db: D1Database,
  userId: string,
  p: { id: string; sessionId: string; gradeId: string; label: string | null },
  now: number,
): Promise<{ problem: Problem | null; created: boolean }> {
  const ins = await db
    .prepare(
      `INSERT INTO problems (id, user_id, gym_id, grade_id, label, created_at)
       SELECT ?, ?, s.gym_id, ?, ?, ? FROM sessions s WHERE s.id = ? AND s.user_id = ?
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(p.id, userId, p.gradeId, p.label, now, p.sessionId, userId)
    .run();
  return { problem: await getProblem(db, userId, p.id), created: ins.meta.changes > 0 };
}
