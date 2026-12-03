import { describe, expect, it } from "vitest";
import type { ProgressionRow } from "../../shared/types";
import { BHIVE, BOULDERWORLD, GOODCLIMBS } from "../test/fakeLogSource";
import { gradeHeadline, gradeNoun } from "./grades";
import { sendSeries, toChartData, trendNote } from "./toChartData";

const DAY = 86_400_000;
const BLUE = "bhive-blue";
const RED = "bhive-red";

/**
 * The rows GET /api/progression returns for the Task 7 fixture
 * (test/worker/progression.test.ts "buckets each problem once per session x grade"):
 * S1 < S2 < S3 at BHive, blue. Times are noon UTC, so the day is the same in any
 * time zone from UTC-11 to UTC+11.
 */
const T0 = Date.UTC(2026, 10, 9, 12);
const fixture: ProgressionRow[] = [
  { sessionId: "s1", startedAt: T0, gradeId: BLUE, flashed: 1, sent: 0, triedNotSent: 1, attempts: 3 },
  { sessionId: "s2", startedAt: T0 + DAY, gradeId: BLUE, flashed: 0, sent: 1, triedNotSent: 0, attempts: 1 },
  { sessionId: "s3", startedAt: T0 + 2 * DAY, gradeId: BLUE, flashed: 1, sent: 1, triedNotSent: 0, attempts: 2 },
];

const row = (i: number, gradeId: string, flashed: number, sent: number, triedNotSent = 0, attempts = flashed + sent + triedNotSent): ProgressionRow => ({
  sessionId: `s${i}`,
  startedAt: T0 + i * 7 * DAY,
  gradeId,
  flashed,
  sent,
  triedNotSent,
  attempts,
});

describe("toChartData", () => {
  it("maps the Task 7 fixture rows to one column per session, labelled by local day", () => {
    expect(toChartData(fixture, BLUE)).toEqual({
      labels: ["Nov 9", "Nov 10", "Nov 11"],
      startedAt: [T0, T0 + DAY, T0 + 2 * DAY],
      flashed: [1, 0, 1],
      sent: [0, 1, 1],
      triedNotSent: [1, 0, 0],
      attempts: [3, 1, 2],
    });
  });

  it("labels by the day in the climber's zone, not UTC (tests run in Asia/Manila)", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Asia/Manila");
    const late = Date.UTC(2026, 10, 22, 23, 30); // Nov 22, 23:30 UTC is Nov 23, 07:30 in Manila
    expect(toChartData([{ ...fixture[0]!, startedAt: late }], BLUE).labels).toEqual(["Nov 23"]);
  });

  it("keeps only the chosen grade and skips sessions without it", () => {
    const rows = [row(0, BLUE, 1, 2), row(0, RED, 0, 1), row(1, RED, 1, 0), row(2, BLUE, 0, 1, 2)];
    const d = toChartData(rows, BLUE);
    expect(d.labels).toHaveLength(2);
    expect(d.sent).toEqual([2, 1]);
    expect(d.triedNotSent).toEqual([0, 2]);
  });

  it("takes the last N sessions in time order, whatever order the rows come in", () => {
    const rows = Array.from({ length: 9 }, (_, i) => row(i, BLUE, 0, i)).reverse();
    expect(toChartData(rows, BLUE).sent).toEqual([3, 4, 5, 6, 7, 8]);
    expect(toChartData(rows, BLUE, 3).sent).toEqual([6, 7, 8]);
  });

  it("is empty for a grade with no rows", () => {
    expect(toChartData(fixture, RED)).toEqual({ labels: [], startedAt: [], flashed: [], sent: [], triedNotSent: [], attempts: [] });
  });

  it("sendSeries adds flashed and sent per session", () => {
    expect(sendSeries(toChartData(fixture, BLUE))).toEqual([1, 1, 2]);
  });
});

describe("trendNote", () => {
  it("notes a fall in each of the last 3 sessions", () => {
    expect(trendNote([6, 6, 6, 5, 3, 2], "blue")).toBe("Fewer blue sends in each of your last 3 sessions.");
    expect(trendNote([6, 5, 4, 3], "V4")).toBe("Fewer V4 sends in each of your last 3 sessions.");
  });

  it("is null unless all three of the last steps fall", () => {
    expect(trendNote([6, 5, 6, 5], "blue")).toBeNull();
    expect(trendNote([6, 5, 5, 4], "blue")).toBeNull();
    expect(trendNote([1, 2, 3, 4], "blue")).toBeNull();
  });

  it("needs at least 4 sessions", () => {
    expect(trendNote([3, 2, 1], "blue")).toBeNull();
    expect(trendNote([2], "blue")).toBeNull();
    expect(trendNote([], "blue")).toBeNull();
  });
});

describe("grade wording", () => {
  const grade = (gym: typeof BHIVE, id: string) => gym.grades.find((g) => g.id === id)!;

  it("lowercases colour grades and keeps V grades verbatim", () => {
    expect(gradeNoun(grade(BHIVE, BLUE), "color")).toBe("blue");
    expect(gradeNoun(grade(BHIVE, "bhive-orange"), "color")).toBe("wildcard");
    expect(gradeNoun(grade(GOODCLIMBS, "goodclimbs-v4"), "v")).toBe("V4");
  });

  it("names a Boulderworld grade by its slices", () => {
    expect(gradeNoun(grade(BOULDERWORLD, "boulderworld-5"), "slices")).toBe("5-slice");
  });

  it("heads the slump callout with the plural", () => {
    expect(gradeHeadline(grade(BHIVE, BLUE), "color")).toBe("Blues sent");
    expect(gradeHeadline(grade(BHIVE, "bhive-orange"), "color")).toBe("Wildcards sent");
    expect(gradeHeadline(grade(GOODCLIMBS, "goodclimbs-v4"), "v")).toBe("V4s sent");
    expect(gradeHeadline(grade(BOULDERWORLD, "boulderworld-5"), "slices")).toBe("5-slice problems sent");
  });
});
