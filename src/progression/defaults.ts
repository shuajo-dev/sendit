import type { ClimbSession, Grade, Gym, ProgressionRow } from "../../shared/types";

/** The gym in the route if it is one we know, else the most recent session's gym, else the first gym. */
export function defaultGymId(gyms: Gym[], routeGymId: string | undefined, recent: ClimbSession[]): string | null {
  const known = (id: string | undefined) => (id !== undefined && gyms.some((g) => g.id === id) ? id : null);
  const latest = [...recent].sort((a, b) => b.startedAt - a.startedAt)[0];
  return known(routeGymId) ?? known(latest?.gymId) ?? gyms[0]?.id ?? null;
}

/**
 * The grade most recently logged at this gym. Rows carry the session, not the
 * attempt time, so "most recent" is the latest session; within it, the grade
 * with the most problems (what that session was mostly about), and on a tie
 * the harder grade, with the unordered wildcard lowest.
 */
export function defaultGradeId(rows: ProgressionRow[], grades: Grade[]): string | null {
  if (rows.length === 0) return null;
  const latest = rows.reduce((a, b) => (b.startedAt > a.startedAt ? b : a)).sessionId;
  const order = new Map(grades.map((g) => [g.id, g.sortOrder ?? -1]));
  const problems = (r: ProgressionRow) => r.flashed + r.sent + r.triedNotSent;
  const best = rows
    .filter((r) => r.sessionId === latest)
    .sort((a, b) => problems(b) - problems(a) || (order.get(b.gradeId) ?? -1) - (order.get(a.gradeId) ?? -1))[0];
  return best?.gradeId ?? null;
}
