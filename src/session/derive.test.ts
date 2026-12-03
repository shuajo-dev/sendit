import { describe, expect, it } from "vitest";
import type { Attempt, Problem } from "../../shared/types";
import { cardState } from "./derive";

const problem: Problem = { id: "p1", gymId: "bhive", gradeId: "bhive-blue", label: null, createdAt: 0 };
let n = 0;
const att = (result: "fell" | "sent", endedAt: number, startedAt: number | null = null, problemId = "p1"): Attempt => ({
  id: `a${++n}`, sessionId: "s1", problemId, startedAt, endedAt, result,
});
const base = { onWallSince: null, now: 100_000, createdThisSession: true };

describe("cardState", () => {
  it("idle: no attempts, not on the wall", () => {
    expect(cardState(problem, [], base)).toEqual({ kind: "idle", attemptNumber: 1, falls: 0, timerMs: null });
  });

  it("onWall: timer from onWallSince", () => {
    expect(cardState(problem, [att("fell", 10_000)], { ...base, onWallSince: 76_000 })).toEqual({
      kind: "onWall", attemptNumber: 2, falls: 1, timerMs: 24_000,
    });
  });

  it("resting: timer is now minus the last fall's endedAt", () => {
    const attempts = [att("fell", 20_000, 10_000), att("fell", 60_000, 50_000)];
    expect(cardState(problem, attempts, base)).toEqual({ kind: "resting", attemptNumber: 3, falls: 2, timerMs: 40_000 });
  });

  it("ignores other problems' attempts and sorts by endedAt", () => {
    const attempts = [att("fell", 60_000), att("sent", 90_000, null, "other"), att("fell", 20_000)];
    expect(cardState(problem, attempts, base)).toMatchObject({ kind: "resting", falls: 2, timerMs: 40_000 });
  });

  it("sent after falls", () => {
    const attempts = [att("fell", 20_000), att("sent", 60_000)];
    expect(cardState(problem, attempts, base)).toEqual({ kind: "sent", attemptNumber: 2, falls: 1, timerMs: null });
  });

  it("skip-Start sent on the first try of a problem created this session: flashed", () => {
    expect(cardState(problem, [att("sent", 20_000, null)], base)).toEqual({
      kind: "flashed", attemptNumber: 1, falls: 0, timerMs: null,
    });
  });

  it("a project from an earlier session sent first try today: sent, not flashed", () => {
    expect(cardState(problem, [att("sent", 20_000, 15_000)], { ...base, createdThisSession: false })).toMatchObject({
      kind: "sent", attemptNumber: 1,
    });
  });

  it("never reports a negative timer when clocks disagree", () => {
    expect(cardState(problem, [att("fell", 200_000)], base).timerMs).toBe(0);
    expect(cardState(problem, [], { ...base, onWallSince: 200_000 }).timerMs).toBe(0);
  });
});
