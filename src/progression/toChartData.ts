import type { ProgressionRow } from "../../shared/types";
import { formatShortDay } from "../session/format";

/** One column per session, oldest first. Each array lines up with `labels`. */
export interface ChartData {
  labels: string[];
  /** Each session's start, for the table's row headers (two sessions can share a day label). */
  startedAt: number[];
  flashed: number[];
  sent: number[];
  triedNotSent: number[];
  attempts: number[];
}

/**
 * The chart's columns for one grade: the last `sessions` sessions that include
 * that grade, oldest first, labelled with the local day ("Nov 23"). Sessions
 * without the grade are skipped rather than drawn as zero, since a grade the
 * climber did not try that day says nothing about how it went.
 */
export function toChartData(rows: ProgressionRow[], gradeId: string, sessions = 6): ChartData {
  const picked = rows
    .filter((r) => r.gradeId === gradeId)
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(-sessions);
  return {
    labels: picked.map((r) => formatShortDay(r.startedAt)),
    startedAt: picked.map((r) => r.startedAt),
    flashed: picked.map((r) => r.flashed),
    sent: picked.map((r) => r.sent),
    triedNotSent: picked.map((r) => r.triedNotSent),
    attempts: picked.map((r) => r.attempts),
  };
}

/** Sends per session, counting flashes: the number a slump is read from. */
export const sendSeries = (d: ChartData): number[] => d.flashed.map((f, i) => f + d.sent[i]!);

/** A slump takes 3 falls in a row, so 4 sessions at least. */
export const TREND_MIN_SESSIONS = 4;

/**
 * A fact, never a guess at cause: when sends fell in each of the last three
 * sessions, say so. `gradeName` is the grade as it reads mid-sentence ("blue",
 * "V4", "5-slice"). Anything else, including too few sessions, is null.
 */
export function trendNote(series: number[], gradeName: string): string | null {
  if (series.length < TREND_MIN_SESSIONS) return null;
  const tail = series.slice(-TREND_MIN_SESSIONS);
  const fell = tail.every((v, i) => i === 0 || v < tail[i - 1]!);
  return fell ? `Fewer ${gradeName} sends in each of your last 3 sessions.` : null;
}
