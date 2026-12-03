import { useId } from "react";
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
  /** First attempt ever, for a project carried over from an earlier session. */
  projectSince: number | null;
  readOnly: boolean;
  onStart: () => void;
  onFell: () => void;
  onSent: () => void;
}

/** "Blue · cave left", or the grade alone. */
export function problemName(problem: Problem, grade: Grade | undefined, scaleKind: ScaleKind): string {
  const g = grade ? gradeLabel(grade, scaleKind) : "Unknown grade";
  return problem.label ? `${g} · ${problem.label}` : g;
}

/**
 * One problem in the session. Its state picks the one action it needs:
 * idle or resting shows Start (plus compact Fell / Sent for a climb that
 * skipped Start), on the wall shows Fell / Sent and the timer, sent or
 * flashed shows the result. The live card is raised by its border alone.
 */
export function ProblemCard({ problem, grade, scaleKind, state, projectSince, readOnly, onStart, onFell, onSent }: ProblemCardProps) {
  const nameId = useId();
  const name = problemName(problem, grade, scaleKind);
  const today = projectSince !== null ? " today" : "";
  const live = state.kind === "onWall" && !readOnly;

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
            <Button variant="fell" onClick={onFell}>
              Fell
            </Button>
            <Button variant="sent" onClick={onSent}>
              Sent
            </Button>
          </div>
        </>
      ) : null}

      {!readOnly && (state.kind === "idle" || state.kind === "resting") ? (
        <div className={styles.btns}>
          <Button variant="start" className={styles.grow} onClick={onStart}>
            Start
          </Button>
          <Button variant="fell" className={styles.compact} onClick={onFell}>
            Fell
          </Button>
          <Button variant="sent" className={styles.compact} onClick={onSent}>
            Sent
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
