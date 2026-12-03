import { describe, expect, it } from "vitest";
import type { ClimbSession, ProgressionRow } from "../../shared/types";
import { ALL_GYMS, BHIVE } from "../test/fakeLogSource";
import { defaultGradeId, defaultGymId } from "./defaults";

const T = Date.UTC(2026, 10, 23, 12);
const DAY = 86_400_000;
const session = (id: string, gymId: string, startedAt: number): ClimbSession => ({ id, gymId, startedAt, endedAt: startedAt + 3_600_000 });
const row = (sessionId: string, startedAt: number, gradeId: string, flashed: number, sent: number, triedNotSent = 0): ProgressionRow => ({
  sessionId,
  startedAt,
  gradeId,
  flashed,
  sent,
  triedNotSent,
  attempts: flashed + sent + triedNotSent,
});

describe("defaultGymId", () => {
  const recent = [session("r2", "goodclimbs", T), session("r1", "boulderworld", T - DAY)];

  it("uses the gym in the route when it is a known gym", () => {
    expect(defaultGymId(ALL_GYMS, "boulderspace", recent)).toBe("boulderspace");
  });

  it("else the gym of the most recent session", () => {
    expect(defaultGymId(ALL_GYMS, undefined, recent)).toBe("goodclimbs");
    expect(defaultGymId(ALL_GYMS, "no-such-gym", recent)).toBe("goodclimbs");
  });

  it("else the first gym", () => {
    expect(defaultGymId(ALL_GYMS, undefined, [])).toBe("bhive");
    expect(defaultGymId(ALL_GYMS, undefined, [session("x", "gone", T)])).toBe("bhive");
  });

  it("is null with no gyms", () => {
    expect(defaultGymId([], "bhive", recent)).toBeNull();
  });
});

describe("defaultGradeId", () => {
  it("picks a grade from the most recent session, the one with the most problems", () => {
    const rows = [
      row("s1", T - DAY, "bhive-pink", 3, 3),
      row("s2", T, "bhive-yellow", 1, 0),
      row("s2", T, "bhive-blue", 0, 1, 2),
    ];
    expect(defaultGradeId(rows, BHIVE.grades)).toBe("bhive-blue");
  });

  it("breaks a tie toward the harder grade, with the wildcard lowest", () => {
    const rows = [row("s2", T, "bhive-yellow", 1, 0), row("s2", T, "bhive-teal", 0, 1), row("s2", T, "bhive-orange", 1, 0)];
    expect(defaultGradeId(rows, BHIVE.grades)).toBe("bhive-teal");
  });

  it("does not trust the row order for time", () => {
    const rows = [row("s2", T, "bhive-red", 1, 0), row("s1", T - DAY, "bhive-black", 5, 5)];
    expect(defaultGradeId(rows, BHIVE.grades)).toBe("bhive-red");
  });

  it("prefers a grade whose sends are slumping: the demo opens on its blue slump", () => {
    // Demo-like: blue sends 6, 5, 4, 2, 1 over five sessions; yellow has more problems in the latest one.
    const blue = [6, 5, 4, 2, 1].map((n, i) => row(`s${i}`, T + i * DAY, "bhive-blue", 0, n, 1));
    const yellow = [1, 1, 2, 1, 3].map((n, i) => row(`s${i}`, T + i * DAY, "bhive-yellow", 1, n, 1));
    expect(defaultGradeId([...blue, ...yellow], BHIVE.grades)).toBe("bhive-blue");
  });

  it("with several slumps, picks the one logged most recently", () => {
    const red = [4, 3, 2, 1].map((n, i) => row(`s${i}`, T + i * DAY, "bhive-red", 0, n));
    const blue = [4, 3, 2, 1].map((n, i) => row(`s${i}`, T + i * DAY, "bhive-blue", 0, n));
    const lastRedOnly = row("s4", T + 4 * DAY, "bhive-red", 0, 0, 1);
    // Red's slump runs on: 4, 3, 2, 1, 0. Red was logged in the latest session, blue was not.
    expect(defaultGradeId([...red, ...blue, lastRedOnly], BHIVE.grades)).toBe("bhive-red");
    // Without that last session both slump in s3; the current rule breaks the tie (blue is harder).
    expect(defaultGradeId([...red, ...blue], BHIVE.grades)).toBe("bhive-blue");
  });

  it("is null with no rows", () => {
    expect(defaultGradeId([], BHIVE.grades)).toBeNull();
  });
});
