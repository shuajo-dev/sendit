import { useEffect, useId, useState } from "react";
import type { Grade, Problem, ScaleKind } from "../../../shared/types";
import { Button } from "../../components/Button";
import { HoldChip, gradeLabel } from "../../components/HoldChip";
import type { CardState } from "../../session/derive";
import { formatShortDay, formatTimer, plural } from "../../session/format";
import styles from "./ProblemCard.module.css";

export interface ProblemCardProps {
  problem: Problem;
  grade: Grade | undefined;
  scaleKind: ScaleKind;
  state: CardState;
  /** When Start was tapped, while the card is on the wall; null otherwise. */
  onWallSince: number | null;
  /** First attempt ever, for a project carried over from an earlier session. */
  projectSince: number | null;
  readOnly: boolean;
  onStart: () => void;
  onFell: () => void;
  onSent: () => void;
}

/** How long Fell and Sent stay disabled after Start, so a double tap on Start can't log an attempt. */
export const START_GUARD_MS = 1000;

/** False until START_GUARD_MS after `since`; true when there is no Start moment. */
function useArmed(since: number | null): boolean {
  const waitFor = (t: number | null) => (t === null ? 0 : t + START_GUARD_MS - Date.now());
  const [armed, setArmed] = useState(() => waitFor(since) <= 0);
  useEffect(() => {
    const ms = waitFor(since);
    setArmed(ms <= 0);
    if (ms <= 0) return;
    const id = setTimeout(() => setArmed(true), ms);
    return () => clearTimeout(id);
  }, [since]);
  return armed;
}

/** "Blue · cave left", or the grade alone. */
export function problemName(problem: Problem, grade: Grade | undefined, scaleKind: ScaleKind): string {
  const g = grade ? gradeLabel(grade, scaleKind) : "Unknown grade";
  return problem.label ? `${g} · ${problem.label}` : g;
}

/**
 * One problem in the session. Its state picks the one action it needs:
 * idle or resting shows Start (the only way onto the wall), on the wall
 * shows Fell / Sent and the timer, sent or flashed shows the result. The
 * live card is raised by its border alone.
 */
export function ProblemCard({ problem, grade, scaleKind, state, onWallSince, projectSince, readOnly, onStart, onFell, onSent }: ProblemCardProps) {
  const nameId = useId();
  const name = problemName(problem, grade, scaleKind);
  const today = projectSince !== null ? " today" : "";
  const live = state.kind === "onWall" && !readOnly;
  const armed = useArmed(live ? onWallSince : null);

  return (
    <article className={live ? `${styles.card} ${styles.live}` : styles.card} aria-labelledby={nameId} data-kind={state.kind}>
      <div className={styles.row}>
        {grade ? <HoldChip grade={grade} scaleKind={scaleKind} label="adjacent" /> : null}
        <div className={styles.text}>
          <h3 id={nameId} className={styles.name}>
            {name}
          </h3>
          <Sub state={state} projectSince={projectSince} readOnly={readOnly} today={today} />
        </div>
        {state.kind === "flashed" ? <span className={`${styles.pill} ${styles.flash}`}>Flashed</span> : null}
        {state.kind === "sent" ? <span className={`${styles.pill} ${styles.sent}`}>Sent</span> : null}
      </div>

      {live ? (
        <>
          <div className={styles.liveRow}>
            <span className={styles.sub}>
              Attempt <span className="num">{state.attemptNumber}</span>
              {today} · on wall
            </span>
            <span className={`num ${styles.timer}`}>{formatTimer(state.timerMs ?? 0)}</span>
          </div>
          <div className={styles.btns}>
            <Button variant="fell" disabled={!armed} onClick={onFell}>
              Fell
            </Button>
            <Button variant="sent" disabled={!armed} onClick={onSent}>
              Sent
            </Button>
          </div>
        </>
      ) : null}

      {!readOnly && (state.kind === "idle" || state.kind === "resting") ? (
        <div className={styles.btns}>
          <Button variant="start" onClick={onStart}>
            Start
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function Sub({ state, projectSince, readOnly, today }: { state: CardState; projectSince: number | null; readOnly: boolean; today: string }) {
  const project = projectSince !== null ? `Project · first tried ${formatShortDay(projectSince)}` : null;
  switch (state.kind) {
    case "idle":
      return <p className={styles.sub}>{project ?? (readOnly ? "Not tried" : "Not tried yet")}</p>;
    case "onWall":
      return project && !readOnly ? <p className={styles.sub}>{project}</p> : null;
    case "resting":
      return (
        <p className={styles.sub}>
          {plural(state.falls, "fall", "falls")}
          {today}
          {readOnly ? null : (
            <>
              {" "}· resting <span className="num">{formatTimer(state.timerMs ?? 0)}</span>
            </>
          )}
        </p>
      );
    case "sent":
    case "flashed":
      return (
        <p className={styles.sub}>
          {plural(state.attemptNumber, "attempt", "attempts")}
          {today}
        </p>
      );
  }
}
