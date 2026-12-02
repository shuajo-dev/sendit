import type { ProgressionRow } from "../../shared/types";

interface Raw {
  session_id: string;
  started_at: number;
  grade_id: string;
  flashed: number | null;
  sent: number | null;
  tried_not_sent: number | null;
  attempts: number | null;
}

// ?1 = userId, ?2 = gymId. Every table alias is scoped by user_id.
// "first" is exactly one row per problem (earliest ended_at, ties broken by id), so the
// join below can never fan out. A flash is a problem whose first-ever attempt was a send,
// counted in the session that attempt belongs to. Every problem attempted in a session
// lands in exactly one of flashed / sent / tried-not-sent.
export const PROGRESSION_SQL = `
WITH first AS (
  SELECT problem_id, session_id, result
  FROM (
    SELECT a.problem_id, a.session_id, a.result,
           ROW_NUMBER() OVER (PARTITION BY a.problem_id ORDER BY a.ended_at, a.id) AS rn
    FROM attempts a
    WHERE a.user_id = ?1
  )
  WHERE rn = 1
),
per_problem AS (
  SELECT a.session_id, a.problem_id, p.grade_id, COUNT(*) AS attempts, MAX(a.result = 'sent') AS sent_here
  FROM attempts a
  JOIN problems p ON p.id = a.problem_id AND p.user_id = ?1
  JOIN sessions s ON s.id = a.session_id AND s.user_id = ?1 AND s.gym_id = ?2
  WHERE a.user_id = ?1
  GROUP BY a.session_id, a.problem_id
)
SELECT pp.session_id, s.started_at, pp.grade_id,
  SUM(f.session_id = pp.session_id AND f.result = 'sent') AS flashed,
  SUM(pp.sent_here = 1 AND NOT (f.session_id = pp.session_id AND f.result = 'sent')) AS sent,
  SUM(pp.sent_here = 0) AS tried_not_sent,
  SUM(pp.attempts) AS attempts
FROM per_problem pp
JOIN sessions s ON s.id = pp.session_id AND s.user_id = ?1
JOIN first f ON f.problem_id = pp.problem_id
JOIN grades g ON g.id = pp.grade_id
GROUP BY pp.session_id, pp.grade_id
ORDER BY s.started_at, g.sort_order IS NULL, g.sort_order`;

export async function getProgression(db: D1Database, userId: string, gymId: string): Promise<ProgressionRow[]> {
  const { results } = await db.prepare(PROGRESSION_SQL).bind(userId, gymId).all<Raw>();
  return results.map((r) => ({
    sessionId: r.session_id,
    startedAt: r.started_at,
    gradeId: r.grade_id,
    flashed: r.flashed ?? 0,
    sent: r.sent ?? 0,
    triedNotSent: r.tried_not_sent ?? 0,
    attempts: r.attempts ?? 0,
  }));
}
