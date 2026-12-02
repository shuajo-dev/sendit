import type { Grade, Gym, ScaleKind } from "../../shared/types";

interface GymGradeRow {
  gym_id: string;
  slug: string;
  name: string;
  scale_kind: ScaleKind;
  grade_id: string | null;
  label: string | null;
  sort_order: number | null;
  color_key: string | null;
  v_min: number | null;
  v_max: number | null;
}

/** All gyms (by name) with grades ordered by sort_order, NULL (wildcard) last. */
export async function listGyms(db: D1Database): Promise<Gym[]> {
  const { results } = await db
    .prepare(
      `SELECT g.id AS gym_id, g.slug, g.name, g.scale_kind,
              r.id AS grade_id, r.label, r.sort_order, r.color_key, r.v_min, r.v_max
         FROM gyms g
         LEFT JOIN grades r ON r.gym_id = g.id
        ORDER BY g.name, r.sort_order IS NULL, r.sort_order, r.label`,
    )
    .all<GymGradeRow>();

  const gyms = new Map<string, Gym>();
  for (const row of results) {
    let gym = gyms.get(row.gym_id);
    if (!gym) {
      gym = { id: row.gym_id, slug: row.slug, name: row.name, scaleKind: row.scale_kind, grades: [] };
      gyms.set(row.gym_id, gym);
    }
    if (row.grade_id !== null) {
      const grade: Grade = {
        id: row.grade_id,
        gymId: row.gym_id,
        label: row.label!,
        sortOrder: row.sort_order,
        colorKey: row.color_key,
        vMin: row.v_min,
        vMax: row.v_max,
      };
      gym.grades.push(grade);
    }
  }
  return [...gyms.values()];
}

export async function gymExists(db: D1Database, gymId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS ok FROM gyms WHERE id = ?").bind(gymId).first();
  return row !== null;
}

/** True when the grade exists and belongs to the gym. Grades are shared, seeded data. */
export async function gradeInGym(db: D1Database, gradeId: string, gymId: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 AS ok FROM grades WHERE id = ? AND gym_id = ?")
    .bind(gradeId, gymId)
    .first();
  return row !== null;
}
