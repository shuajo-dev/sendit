import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Attempt, AttemptResult, Gym, OpenProject, Problem, SessionDetail } from "../../../shared/types";
import { opSessionId } from "../../data/apiLogSource";
import type { LogSource } from "../../data/LogSource";
import { navigate } from "../../app/router";
import { Button } from "../../components/Button";
import { HoldChip } from "../../components/HoldChip";
import { Link } from "../../components/Link";
import { Screen, TopBar } from "../../components/Screen";
import { cardState, sessionCounts } from "../../session/derive";
import { formatDay, formatShortDay, formatTime, formatTimer, plural } from "../../session/format";
import { deviceStores } from "../../session/stores";
import type { SessionStores } from "../../session/stores";
import { useNow } from "../../session/useNow";
import { NewProblemSheet } from "./NewProblemSheet";
import { ProblemCard, problemName } from "./ProblemCard";
import { SyncStatus } from "./SyncStatus";
import { DiscardToast } from "./DiscardToast";
import styles from "./LiveSession.module.css";

export const SESSION_ENDED_COPY = "This session has ended. Start a new one from Home.";
export const PRACTICE_BANNER = "Practice mode. Nothing is saved.";

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; gym: Gym; detail: SessionDetail };
type Toast = { attempt: Attempt; text: string };

/**
 * The session at the wall. Every action is one tap on a card; adding a
 * problem is two taps in the sheet. Writes are optimistic: the card changes at
 * once and the retry queue gets the row to the server.
 */
export function LiveSession({
  source,
  sessionId,
  stores = deviceStores,
  practice = false,
}: {
  source: LogSource;
  sessionId: string;
  /** Where on-wall moments and added projects live; the device (localStorage) unless given. */
  stores?: SessionStores;
  /** A browser-only practice session: says nothing is saved, has no sync line and no projects. */
  practice?: boolean;
}) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [projects, setProjects] = useState<OpenProject[]>([]);
  const [addedAt, setAddedAt] = useState<Record<string, number>>(() => stores.added.addedProjects(sessionId));
  const [onWall, setOnWall] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [sheet, setSheet] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [pending, setPending] = useState(() => source.pendingCount());
  const [dropped, setDropped] = useState<"ended" | "other" | null>(null);
  /** Problems added from this tab: created this session even if clocks disagree. */
  const createdHere = useRef(new Set<string>());
  const newProblemRef = useRef<HTMLButtonElement>(null);

  const fetchDetail = useCallback(async () => {
    try {
      const [detail, gyms] = await Promise.all([source.getSession(sessionId), source.gyms()]);
      const gym = gyms.find((g) => g.id === detail.session.gymId);
      if (!gym) throw new Error("gym missing");
      setLoad({ status: "ready", gym, detail });
      // An ended session is read-only and never on the wall. It must not read (and so clear)
      // on-wall entries: those belong to the live session, which may share these problems.
      const walls: Record<string, number> = {};
      if (detail.session.endedAt === null) {
        for (const p of detail.problems) {
          const t = stores.onWall.get(sessionId, p.id);
          if (t !== null) walls[p.id] = t;
        }
        for (const id of Object.keys(stores.added.addedProjects(sessionId))) {
          const t = stores.onWall.get(sessionId, id);
          if (t !== null) walls[id] = t;
        }
      }
      setOnWall(walls);
      if (detail.session.endedAt === null && !practice) {
        source.openProjects(gym.id).then(setProjects, () => undefined);
      }
    } catch {
      setLoad((l) => (l.status === "ready" ? l : { status: "error" }));
    }
  }, [source, sessionId, stores, practice]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  useEffect(() => source.onPendingChange(setPending), [source]);

  useEffect(
    () =>
      source.onDropped((op, status) => {
        const sid = opSessionId(op);
        if (sid !== null && sid !== sessionId) return;
        setDropped((d) => (status === 409 || d === "ended" ? "ended" : "other"));
        setToast(null);
        void fetchDetail(); // the server is the truth now
      }),
    [source, sessionId, fetchDetail],
  );

  const ready = load.status === "ready" ? load : null;
  const session = ready?.detail.session ?? null;
  const readOnly = session !== null && session.endedAt !== null;
  const now = useNow(session !== null && !readOnly);

  // Cards: this session's problems plus projects put on today's list.
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const cards = useMemo(() => {
    if (!ready) return [];
    const { detail } = ready;
    const s = detail.session;
    const list: Problem[] = [...detail.problems];
    for (const id of Object.keys(addedAt)) {
      const p = projectById.get(id);
      if (p && !list.some((x) => x.id === id)) list.push(p);
    }
    const created = (p: Problem) => createdHere.current.has(p.id) || p.createdAt >= s.startedAt;
    const firstHere = (p: Problem) => detail.attempts.find((a) => a.problemId === p.id);
    const key = (p: Problem) => addedAt[p.id] ?? (created(p) ? p.createdAt : (firstHere(p)?.startedAt ?? firstHere(p)?.endedAt ?? 0));
    return list
      .map((p) => ({ problem: p, created: created(p), key: key(p) }))
      .sort((a, b) => b.key - a.key || a.problem.id.localeCompare(b.problem.id));
  }, [ready, addedAt, projectById]);

  if (load.status === "loading") {
    return (
      <Screen>
        <TopBar title="Session" lead={<HomeLink />} />
        <div role="status" className={styles.quiet}>
          <span className="sr-only">Loading session</span>
        </div>
      </Screen>
    );
  }
  if (load.status === "error" || !ready || !session) {
    return (
      <Screen>
        <TopBar title="Session" heading lead={<HomeLink />} />
        <main className={styles.main}>
          <p className={styles.alert} role="alert">
            Couldn't load this session. Check your connection and try again.
          </p>
          <Button variant="ghost" block onClick={() => { setLoad({ status: "loading" }); void fetchDetail(); }}>
            Try again
          </Button>
        </main>
      </Screen>
    );
  }

  const { gym, detail } = ready;
  const gradeById = new Map(gym.grades.map((g) => [g.id, g]));
  const createdOf = new Map(cards.map((c) => [c.problem.id, c.created]));
  const counts = sessionCounts(
    cards.map((c) => c.problem),
    detail.attempts,
    (p) => createdOf.get(p.id) ?? false,
  );
  const onList = new Set(cards.map((c) => c.problem.id));
  const offeredProjects = readOnly ? [] : projects.filter((p) => !onList.has(p.id));
  const clock = (session.endedAt ?? now) - session.startedAt;

  const setDetail = (fn: (d: SessionDetail) => SessionDetail) =>
    setLoad((l) => (l.status === "ready" ? { ...l, detail: fn(l.detail) } : l));

  const start = (problemId: string) => {
    const t = Date.now();
    stores.onWall.start(session.id, problemId, t);
    setOnWall((w) => ({ ...w, [problemId]: t }));
  };

  const log = async (problem: Problem, result: AttemptResult) => {
    const endedAt = Date.now();
    const since = onWall[problem.id] ?? null;
    // Start is the only way onto the wall, so there is always a moment. One from before the session began
    // means the phone's clock is behind the server's: clamp it into the session rather than drop it.
    const startedAt = since === null ? null : Math.min(Math.max(since, session.startedAt), endedAt);
    stores.onWall.clear(problem.id);
    setOnWall(({ [problem.id]: _, ...rest }) => rest);
    const attempt = await source.logAttempt({ sessionId: session.id, problemId: problem.id, startedAt, endedAt, result });
    setDetail((d) => ({ ...d, attempts: [...d.attempts, attempt] }));
    const name = problemName(problem, gradeById.get(problem.gradeId), gym.scaleKind);
    setToast({ attempt, text: `${result === "fell" ? "Fall" : "Send"} logged on ${name}` });
  };

  const discard = async () => {
    if (!toast) return;
    const { attempt } = toast;
    setToast(null);
    await source.undoAttempt(attempt.id);
    // The attempt never happened. On-wall state is left alone: the card may already be on its next attempt.
    setDetail((d) => ({ ...d, attempts: d.attempts.filter((a) => a.id !== attempt.id) }));
  };

  const addProblem = async (gradeId: string, label: string | null) => {
    setSheet(false);
    const p = await source.addProblem({ sessionId: session.id, gradeId, label });
    createdHere.current.add(p.id);
    setDetail((d) => ({ ...d, problems: [...d.problems, { ...p, gymId: p.gymId || gym.id }] }));
  };

  const addFromProjects = (p: OpenProject) => {
    const t = Date.now();
    stores.added.addProject(session.id, p.id, t);
    setAddedAt((a) => ({ ...a, [p.id]: t }));
  };

  const end = async () => {
    for (const c of cards) stores.onWall.clear(c.problem.id);
    stores.added.forgetSession(session.id);
    await source.endSession(session.id);
    navigate("/home");
  };

  return (
    <Screen>
      <TopBar
        title={gym.name}
        heading
        lead={<HomeLink />}
        extra={
          <span className={`num ${styles.clock}`} aria-label={`${readOnly ? "Session length" : "Session time"} ${formatTimer(clock)}`}>
            {formatTimer(clock)}
          </span>
        }
      />
      <p className={styles.meta}>
        {formatDay(session.startedAt)} · started {formatTime(session.startedAt)}
      </p>

      {practice ? (
        <div className={styles.banner}>
          <p>{PRACTICE_BANNER}</p>
        </div>
      ) : null}
      {dropped === "ended" || readOnly ? (
        <div className={styles.banner} role={dropped ? "alert" : undefined}>
          <p>{dropped === "ended" ? SESSION_ENDED_COPY : "This session has ended."}</p>
          <Link href="/home" className={styles.bannerLink}>
            Go to Home
          </Link>
        </div>
      ) : null}
      {dropped === "other" ? (
        <div className={styles.banner} role="alert">
          <p>Some changes couldn't be saved.</p>
        </div>
      ) : null}

      <dl className={styles.stats}>
        <div className={styles.stat}>
          <dt>
            <span className={`${styles.sw} ${styles.swFlash}`} aria-hidden="true" />
            Flashes
          </dt>
          <dd className="num">{counts.flashes}</dd>
        </div>
        <div className={styles.stat}>
          <dt>
            <span className={`${styles.sw} ${styles.swSent}`} aria-hidden="true" />
            Sends
          </dt>
          <dd className="num">{counts.sends}</dd>
        </div>
        <div className={styles.stat}>
          <dt className={styles.attemptsLabel}>Attempts</dt>
          <dd className="num">{counts.attempts}</dd>
        </div>
      </dl>

      <main className={styles.main}>
        <h2 className="sr-only">Problems</h2>
        {cards.length === 0 ? (
          <p className={styles.empty}>{readOnly ? "No problems were logged in this session." : "No problems yet. Add the first one below."}</p>
        ) : (
          <div className={styles.cards}>
            {cards.map(({ problem, created }) => {
              const project = projectById.get(problem.id);
              return (
                <ProblemCard
                  key={problem.id}
                  problem={problem}
                  grade={gradeById.get(problem.gradeId)}
                  scaleKind={gym.scaleKind}
                  state={cardState(problem, detail.attempts, { onWallSince: readOnly ? null : (onWall[problem.id] ?? null), now, createdThisSession: created })}
                  onWallSince={readOnly ? null : (onWall[problem.id] ?? null)}
                  projectSince={created ? null : (project?.firstTriedAt ?? problem.createdAt)}
                  readOnly={readOnly}
                  onStart={() => start(problem.id)}
                  onFell={() => void log(problem, "fell")}
                  onSent={() => void log(problem, "sent")}
                />
              );
            })}
          </div>
        )}

        {offeredProjects.length > 0 ? (
          <section className={styles.projects} aria-labelledby="projects-title">
            <h2 id="projects-title" className={styles.sectionTitle}>
              Open projects
            </h2>
            <ul className={styles.projectList}>
              {offeredProjects.map((p) => {
                const grade = gradeById.get(p.gradeId);
                return (
                  <li key={p.id}>
                    <button type="button" className={styles.project} onClick={() => addFromProjects(p)}>
                      {grade ? <HoldChip grade={grade} scaleKind={gym.scaleKind} label="adjacent" size="sm" /> : null}
                      <span className={styles.projectText}>
                        <span className={styles.projectName}>{problemName(p, grade, gym.scaleKind)}</span>
                        <span className={styles.projectSub}>
                          {plural(p.attemptCount, "attempt", "attempts")} since {formatShortDay(p.firstTriedAt)}
                        </span>
                      </span>
                      <span className={styles.projectAdd} aria-hidden="true">
                        <PlusIcon />
                      </span>
                      <span className="sr-only">, add to this session</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {readOnly ? null : (
          <div className={styles.endBlock}>
            {confirmEnd ? (
              <div className={styles.confirm} role="group" aria-label="End this session?">
                <p className={styles.confirmText}>End this session?</p>
                <div className={styles.confirmBtns}>
                  <Button variant="ghost" onClick={() => setConfirmEnd(false)}>
                    Keep going
                  </Button>
                  <Button variant="start" onClick={() => void end()}>
                    End session
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="ghost" block onClick={() => setConfirmEnd(true)}>
                End session
              </Button>
            )}
          </div>
        )}
      </main>

      {readOnly ? null : (
        <footer className={styles.foot}>
          {toast ? <DiscardToast key={toast.attempt.id} text={toast.text} onDiscard={() => void discard()} onExpire={() => setToast(null)} /> : null}
          <button ref={newProblemRef} type="button" className={styles.add} onClick={() => setSheet(true)}>
            <PlusIcon />
            New problem
          </button>
          {practice ? null : <SyncStatus pending={pending} />}
        </footer>
      )}

      {sheet ? <NewProblemSheet gym={gym} onAdd={(g, l) => void addProblem(g, l)} onClose={() => setSheet(false)} /> : null}
    </Screen>
  );
}

/** The top bar's back chevron to Home. */
export function HomeLink() {
  return (
    <Link href="/home" className={styles.back} aria-label="Home">
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
        <path d="M12.5 4.5L7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
