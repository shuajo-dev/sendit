import type { Attempt, AttemptResult } from "../../shared/types";

interface AttemptRow {
  id: string;
  session_id: string;
  problem_id: string;
  started_at: number | null;
  ended_at: number;
  result: AttemptResult;
}

export const toAttempt = (r: AttemptRow): Attempt => ({
  id: r.id,
  sessionId: r.session_id,
  problemId: r.problem_id,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  result: r.result,
});

export async function getAttempt(db: D1Database, userId: string, id: string): Promise<Attempt | null> {
  const row = await db
    .prepare(
      "SELECT id, session_id, problem_id, started_at, ended_at, result FROM attempts WHERE id = ? AND user_id = ?",
    )
    .bind(id, userId)
    .first<AttemptRow>();
  return row ? toAttempt(row) : null;
}

/**
 * Idempotent on `id`. The insert only fires when both the session and the problem are the
 * user's, so even a caller that skipped the handler's checks cannot link foreign rows.
 */
export async function createAttempt(
  db: D1Database,
  userId: string,
  a: Omit<Attempt, never>,
): Promise<{ attempt: Attempt | null; created: boolean }> {
  const ins = await db
    .prepare(
      `INSERT INTO attempts (id, user_id, session_id, problem_id, started_at, ended_at, result)
       SELECT ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM sessions s WHERE s.id = ? AND s.user_id = ?)
          AND EXISTS (SELECT 1 FROM problems p WHERE p.id = ? AND p.user_id = ?)
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(a.id, userId, a.sessionId, a.problemId, a.startedAt, a.endedAt, a.result, a.sessionId, userId, a.problemId, userId)
    .run();
  return { attempt: await getAttempt(db, userId, a.id), created: ins.meta.changes > 0 };
}

/** Deletes only the user's attempt, and only while its session is still open. */
export async function deleteAttempt(
  db: D1Database,
  userId: string,
  id: string,
): Promise<"deleted" | "not_found" | "session_closed"> {
  const del = await db
    .prepare(
      `DELETE FROM attempts
        WHERE id = ? AND user_id = ?
          AND session_id IN (SELECT s.id FROM sessions s WHERE s.user_id = ? AND s.ended_at IS NULL)`,
    )
    .bind(id, userId, userId)
    .run();
  if (del.meta.changes > 0) return "deleted";
  return (await getAttempt(db, userId, id)) ? "session_closed" : "not_found";
}
