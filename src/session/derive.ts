import type { Attempt, Problem } from "../../shared/types";

export type CardKind = "idle" | "onWall" | "resting" | "sent" | "flashed";

export interface CardState {
  kind: CardKind;
  /** The attempt in progress or next up; for a finished card, the attempt that sent it. */
  attemptNumber: number;
  falls: number;
  /** On the wall: time since Start. Resting: time since the last fall. Otherwise null. */
  timerMs: number | null;
}

/**
 * A problem's card in this session, derived only from its attempts and the
 * wall clock. Timers are `now - <moment>`, never counted ticks, so a reload or
 * a backgrounded tab cannot drift them.
 *
 * Honest numbers: "flashed" needs the problem to be created this session (so
 * no earlier attempt exists anywhere) and its first attempt to be the send.
 */
export function cardState(
  problem: Problem,
  attempts: Attempt[],
  opts: { onWallSince: number | null; now: number; createdThisSession: boolean },
): CardState {
  const mine = attempts.filter((a) => a.problemId === problem.id).sort((a, b) => a.endedAt - b.endedAt);
  const falls = mine.filter((a) => a.result === "fell").length;
  const sendIndex = mine.findIndex((a) => a.result === "sent");

  if (sendIndex >= 0) {
    const flashed = opts.createdThisSession && sendIndex === 0;
    return { kind: flashed ? "flashed" : "sent", attemptNumber: sendIndex + 1, falls, timerMs: null };
  }

  const attemptNumber = mine.length + 1;
  const since = (t: number) => Math.max(0, opts.now - t);

  if (opts.onWallSince !== null) {
    return { kind: "onWall", attemptNumber, falls, timerMs: since(opts.onWallSince) };
  }
  const last = mine[mine.length - 1];
  if (last) return { kind: "resting", attemptNumber, falls, timerMs: since(last.endedAt) };
  return { kind: "idle", attemptNumber, falls, timerMs: null };
}

/** Session totals, from the same rules as the cards. */
export function sessionCounts(
  problems: Problem[],
  attempts: Attempt[],
  createdThisSession: (p: Problem) => boolean,
): { flashes: number; sends: number; attempts: number } {
  let flashes = 0;
  let sends = 0;
  for (const p of problems) {
    const s = cardState(p, attempts, { onWallSince: null, now: 0, createdThisSession: createdThisSession(p) });
    if (s.kind === "flashed") flashes++;
    if (s.kind === "sent" || s.kind === "flashed") sends++;
  }
  return { flashes, sends, attempts: attempts.length };
}
