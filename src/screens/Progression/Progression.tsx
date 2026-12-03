import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ClimbSession, Grade, Gym, ProgressionRow } from "../../../shared/types";
import { navigate } from "../../app/router";
import { useTheme } from "../../app/theme";
import { Button } from "../../components/Button";
import { HoldChip, gradeLabel } from "../../components/HoldChip";
import { Screen, TopBar } from "../../components/Screen";
import type { LogSource } from "../../data/LogSource";
import { defaultGradeId, defaultGymId } from "../../progression/defaults";
import { gradeHeadline, gradeNoun, sortGrades } from "../../progression/grades";
import { ProgressionChart } from "../../progression/ProgressionChart";
import { TREND_MIN_SESSIONS, sendSeries, toChartData, trendNote } from "../../progression/toChartData";
import type { ChartData } from "../../progression/toChartData";
import { formatTime } from "../../session/format";
import { HomeLink } from "../LiveSession/LiveSession";
import styles from "./Progression.module.css";
import { LOAD_ERROR } from "./ProgressionUnavailable";


type Base = { status: "loading" } | { status: "error" } | { status: "ready"; gyms: Gym[]; recent: ClimbSession[] };
type Rows = { gymId: string; status: "loading" | "error" | "ready"; rows: ProgressionRow[] };

/** "Blue at BHive, last 6 sessions": names the chart, its table and the meta line's count. */
function chartTitle(grade: Grade, gym: Gym, n: number): string {
  return `${gradeLabel(grade, gym.scaleKind)} at ${gym.name}, ${n === 1 ? "1 session" : `last ${n} sessions`}`;
}

/**
 * Progression: how a climber is doing at one gym, one grade at a time. Stacked
 * bars per session (flashed, sent, tried-not-sent) for the last six sessions
 * that included the grade, and a Slump callout when sends fell three sessions
 * running. The gym lives in the URL (/progression/<gym>); with none, the gym of
 * the latest session, else the first. The grade starts at the one most recently
 * logged there. Reads only, so the demo account sees its sample data.
 */
export function Progression({ source, gymId: routeGymId }: { source: LogSource; gymId?: string }) {
  const theme = useTheme();
  const [base, setBase] = useState<Base>({ status: "loading" });
  const [rows, setRows] = useState<Rows | null>(null);
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<{ gymId: string; gradeId: string } | null>(null);
  const gymField = useId();

  const fetchBase = useCallback(async () => {
    setBase({ status: "loading" });
    try {
      const [gyms, recent] = await Promise.all([source.gyms(), source.recentSessions()]);
      setBase({ status: "ready", gyms, recent });
    } catch {
      setBase({ status: "error" });
    }
  }, [source]);

  useEffect(() => {
    void fetchBase();
  }, [fetchBase]);

  const ready = base.status === "ready" ? base : null;
  const gymId = ready ? defaultGymId(ready.gyms, routeGymId, ready.recent) : null;
  const gym = ready?.gyms.find((g) => g.id === gymId) ?? null;

  useEffect(() => {
    if (!gymId) return;
    let current = true;
    setRows({ gymId, status: "loading", rows: [] });
    source.progression(gymId).then(
      (r) => current && setRows({ gymId, status: "ready", rows: r }),
      () => current && setRows({ gymId, status: "error", rows: [] }),
    );
    // A later gym (or retry) wins over a slow earlier answer.
    return () => {
      current = false;
    };
  }, [source, gymId, retry]);

  const loaded = rows?.gymId === gymId && rows.status === "ready" ? rows.rows : null;
  const grades = useMemo(() => (gym ? sortGrades(gym.grades) : []), [gym]);
  const gradeId =
    picked?.gymId === gymId ? picked.gradeId : loaded && gym ? (defaultGradeId(loaded, gym.grades) ?? grades[0]?.id ?? null) : null;
  const grade = grades.find((g) => g.id === gradeId) ?? null;
  const data = useMemo(() => (loaded && gradeId ? toChartData(loaded, gradeId) : null), [loaded, gradeId]);

  const failed = base.status === "error" || (rows?.gymId === gymId && rows?.status === "error");
  const loading = !failed && (base.status === "loading" || (gymId !== null && loaded === null));

  function switchGym(id: string) {
    navigate(`/progression/${encodeURIComponent(id)}`, { replace: true });
  }

  return (
    <Screen wide>
      <TopBar title="Progression" heading lead={<HomeLink />} />
      <main className={styles.main}>
        {ready && gym ? (
          <div className={styles.gymRow}>
            <label htmlFor={gymField} className={styles.fieldLabel}>
              Gym
            </label>
            <span className={styles.selectWrap}>
              <select id={gymField} className={styles.select} value={gym.id} onChange={(e) => switchGym(e.target.value)}>
                {ready.gyms.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <svg className={styles.selectChevron} viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
                <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        ) : null}

        {loading ? (
          <div role="status" className={styles.loading}>
            <span className="sr-only">Loading your progression</span>
          </div>
        ) : null}

        {failed ? (
          <div className={styles.loadError}>
            <p role="alert">{LOAD_ERROR}</p>
            <Button variant="ghost" block onClick={() => (base.status === "error" ? void fetchBase() : setRetry((n) => n + 1))}>
              Try again
            </Button>
          </div>
        ) : null}

        {loaded && gym && loaded.length === 0 ? <p className={styles.empty}>No sessions at this gym yet.</p> : null}

        {loaded && gym && grade && loaded.length > 0 ? (
          <>
            {data && data.labels.length > 0 ? (
              <p className={styles.meta}>{data.labels.length === 1 ? "1 session" : `Last ${data.labels.length} sessions`} · problems per session</p>
            ) : null}
            <GradeChips gym={gym} grades={grades} selected={grade.id} onPick={(id) => setPicked({ gymId: gym.id, gradeId: id })} />
            {data && data.labels.length > 0 ? (
              <GradeChart gym={gym} grade={grade} data={data} theme={theme} />
            ) : (
              <p className={styles.empty}>No {gradeNoun(grade, gym.scaleKind)} problems logged yet.</p>
            )}
          </>
        ) : null}
      </main>
    </Screen>
  );
}

/** The grade picker: one chip per grade (a native radio inside), the selected one ringed in ink. */
function GradeChips({ gym, grades, selected, onPick }: { gym: Gym; grades: Grade[]; selected: string; onPick: (id: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const name = useId();

  // Keep the picked chip in view in the narrow scroller (the default may be off the right edge).
  useEffect(() => {
    const on = list.current?.querySelector<HTMLElement>("[data-on='true']");
    on?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selected]);

  return (
    <div ref={list} role="radiogroup" aria-label="Grade" className={styles.chips}>
      {grades.map((g) => {
        const on = g.id === selected;
        return (
          <label key={g.id} className={on ? `${styles.chip} ${styles.chipOn}` : styles.chip} data-on={String(on)}>
            <input type="radio" name={name} value={g.id} checked={on} onChange={() => onPick(g.id)} className={styles.radio} />
            <HoldChip grade={g} scaleKind={gym.scaleKind} size="sm" label="adjacent" />
            <span aria-hidden="true">{gradeLabel(g, gym.scaleKind)}</span>
          </label>
        );
      })}
    </div>
  );
}

/** The chart card (bars, legend, hidden table) and, below it, the trend callout. */
function GradeChart({ gym, grade, data, theme }: { gym: Gym; grade: Grade; data: ChartData; theme: "chalk" | "night" }) {
  const sends = sendSeries(data);
  const title = chartTitle(grade, gym, data.labels.length);
  const summary = `${title}. Sends per session: ${sends.join(", ")}. Tried, not sent: ${data.triedNotSent.join(", ")}.`;
  const note = trendNote(sends, gradeNoun(grade, gym.scaleKind));

  return (
    <>
      <section className={styles.card} aria-label="Chart">
        <ProgressionChart data={data} theme={theme} label={summary} />
        <ul className={styles.legend} aria-label="Legend">
          <li>
            <span className={`${styles.swatch} ${styles.swFlash}`} aria-hidden="true" />
            Flashed
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.swSent}`} aria-hidden="true" />
            Sent
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.swTried}`} aria-hidden="true" />
            Tried, not sent
          </li>
        </ul>
        <div className="sr-only">
          <table>
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">Session</th>
                <th scope="col">Flashed</th>
                <th scope="col">Sent</th>
                <th scope="col">Tried, not sent</th>
                <th scope="col">Attempts</th>
              </tr>
            </thead>
            <tbody>
              {data.labels.map((label, i) => (
                <tr key={i}>
                  <th scope="row">
                    {label}, {formatTime(data.startedAt[i]!)}
                  </th>
                  <td>{data.flashed[i]}</td>
                  <td>{data.sent[i]}</td>
                  <td>{data.triedNotSent[i]}</td>
                  <td>{data.attempts[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {note ? (
        <section className={styles.callout} aria-label="Slump">
          <span className={styles.pill}>Slump</span>
          <p className={styles.series}>
            <strong>{gradeHeadline(grade, gym.scaleKind)}:</strong>{" "}
            <span className="num" aria-hidden="true">
              {sends.join(" → ")}
            </span>
            <span className="sr-only">{sends.join(", ")}</span>
          </p>
          <p className={styles.note}>{note}</p>
        </section>
      ) : null}

      {data.labels.length < TREND_MIN_SESSIONS ? <p className={styles.hint}>Trends show after {TREND_MIN_SESSIONS} sessions with this grade.</p> : null}
    </>
  );
}
