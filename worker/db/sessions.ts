import type { ClimbSession, SessionDetail } from "../../shared/types";
import { SESSION_IDLE_MS } from "../../shared/constants";
import { toAttempt } from "./attempts";
import { toProblem } from "./problems";

interface SessionRow {
  id: string;
  gym_id: string;
  started_at: number;
  ended_at: number | null;
}

const toSession = (r: SessionRow): ClimbSession => ({
  id: r.id,
  gymId: r.gym_id,
  startedAt: r.started_at,
  endedAt: r.ended_at,
});

/**
 * Lazily closes the user's open session once it has been idle for SESSION_IDLE_MS.
 * Latest activity is the newest attempt's ended_at, else the session's started_at;
 * that moment (not `now`) becomes ended_at.
 */
export async function closeIfIdle(db: D1Database, userId: string, now: number): Promise<void> {
  // Latest activity is floored at started_at so a backdated attempt (skewed clock, old queued
  // retry) can neither close a session that just received activity nor set ended_at < started_at.
  const latest = (alias: string) =>
    `MAX(sessions.started_at, COALESCE(
       (SELECT MAX(${alias}.ended_at) FROM attempts ${alias}
         WHERE ${alias}.session_id = sessions.id AND ${alias}.user_id = ?),
       sessions.started_at))`;
  await db
    .prepare(
      `UPDATE sessions
          SET ended_at = ${latest("a")}
        WHERE user_id = ? AND ended_at IS NULL
          AND ${latest("a2")} < ?`,
    )
    .bind(userId, userId, userId, now - SESSION_IDLE_MS)
    .run();
}

export async function getSession(db: D1Database, userId: string, id: string): Promise<ClimbSession | null> {
  const row = await db
    .prepare("SELECT id, gym_id, started_at, ended_at FROM sessions WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first<SessionRow>();
  return row ? toSession(row) : null;
}

export async function getOpenSession(db: D1Database, userId: string): Promise<ClimbSession | null> {
  const row = await db
    .prepare(
      `SELECT id, gym_id, started_at, ended_at FROM sessions
        WHERE user_id = ? AND ended_at IS NULL
        ORDER BY started_at DESC LIMIT 1`,
    )
    .bind(userId)
    .first<SessionRow>();
  return row ? toSession(row) : null;
}

export async function listSessions(db: D1Database, userId: string, gymId: string | null): Promise<ClimbSession[]> {
  const { results } = await db
    .prepare(
      `SELECT id, gym_id, started_at, ended_at FROM sessions
        WHERE user_id = ? AND (? IS NULL OR gym_id = ?)
        ORDER BY started_at DESC, id LIMIT 50`,
    )
    .bind(userId, gymId, gymId)
    .all<SessionRow>();
  return results.map(toSession);
}

/**
 * Idempotent on `id`. Returns `created: true` only when this call inserted the row;
 * `session` is null when the id already belongs to another user (never revealed).
 * A genuinely new session ends the user's other open session; a retry does not.
 */
export async function createSession(
  db: D1Database,
  userId: string,
  id: string,
  gymId: string,
  now: number,
): Promise<{ session: ClimbSession | null; created: boolean }> {
  const ins = await db
    .prepare(
      `INSERT INTO sessions (id, user_id, gym_id, started_at, ended_at) VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(id, userId, gymId, now)
    .run();
  const created = ins.meta.changes > 0;
  if (created) {
    await db
      .prepare("UPDATE sessions SET ended_at = ? WHERE user_id = ? AND ended_at IS NULL AND id != ?")
      .bind(now, userId, id)
      .run();
  }
  return { session: await getSession(db, userId, id), created };
}

/** Ends the session if still open; an already-ended session is returned unchanged. */
export async function endSession(
  db: D1Database,
  userId: string,
  id: string,
  now: number,
): Promise<ClimbSession | null> {
  await db
    .prepare("UPDATE sessions SET ended_at = ? WHERE id = ? AND user_id = ? AND ended_at IS NULL")
    .bind(now, id, userId)
    .run();
  return getSession(db, userId, id);
}

/**
 * Problems with an attempt in this session, plus the user's problems at the session's gym
 * created inside the session window that have no attempts yet (just-created, not yet tried).
 */
export async function getSessionDetail(
  db: D1Database,
  userId: string,
  session: ClimbSession,
  now: number,
): Promise<SessionDetail> {
  const [problems, attempts] = await db.batch([
    db
      .prepare(
        `SELECT p.id, p.gym_id, p.grade_id, p.label, p.created_at FROM problems p
          WHERE p.user_id = ?
            AND (EXISTS (SELECT 1 FROM attempts a
                          WHERE a.problem_id = p.id AND a.session_id = ? AND a.user_id = ?)
                 OR (p.gym_id = ? AND p.created_at BETWEEN ? AND ?
                     AND NOT EXISTS (SELECT 1 FROM attempts a2
                                      WHERE a2.problem_id = p.id AND a2.user_id = ?)))
          ORDER BY p.created_at, p.id`,
      )
      .bind(userId, session.id, userId, session.gymId, session.startedAt, session.endedAt ?? now, userId),
    db
      .prepare(
        `SELECT id, session_id, problem_id, started_at, ended_at, result FROM attempts
          WHERE session_id = ? AND user_id = ?
          ORDER BY ended_at, id`,
      )
      .bind(session.id, userId),
  ]);
  return {
    session,
    problems: (problems.results as Parameters<typeof toProblem>[0][]).map(toProblem),
    attempts: (attempts.results as Parameters<typeof toAttempt>[0][]).map(toAttempt),
  };
}
