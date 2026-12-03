import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { MouseEvent } from "react";
import type { ClimbSession, Gym, Me } from "../../../shared/types";
import { api } from "../../api/client";
import { navigate } from "../../app/router";
import type { LogSource } from "../../data/LogSource";
import { Button } from "../../components/Button";
import { HoldChip } from "../../components/HoldChip";
import { Link } from "../../components/Link";
import { Screen, TopBar } from "../../components/Screen";
import { formatDay, formatDuration, formatTime } from "../../session/format";
import styles from "./Home.module.css";

const RECENT_MAX = 5;
const START_ERROR = "Couldn't start the session. Check your connection and try again.";
const UNSAVED_ERROR = "Some changes from your last session haven't saved yet. Check your connection and try again.";
/** How long Start waits for queued writes before giving up. */
export const DRAIN_TIMEOUT_MS = 10_000;

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; gyms: Gym[]; open: ClimbSession | null; recent: ClimbSession[] };

/** How a gym grades, in words: the chips beside it are a preview, not the label. */
function scaleText(gym: Gym): string {
  switch (gym.scaleKind) {
    case "color":
      return "Colour tags";
    case "v":
      return "V scale";
    case "slices":
      return "Slices, 1 to 8";
  }
}

/**
 * The launch pad: resume the open session, or pick a gym and start one; look
 * back at recent sessions; go to Progression. Starting is sent straight to the
 * server (not queued), so a failure shows here and the climber can retry.
 * Because a new session ends the open one on the server, Start first waits for
 * queued writes to reach it: otherwise they would arrive after the old session
 * closed and be refused (409) with nobody left on screen to hear about it.
 * The demo account is read-only: it sees its sample sessions, and in Start's
 * place a practice session at the picked gym that saves nothing.
 */
export function Home({
  me,
  source,
  onSignedOut,
  drainTimeoutMs = DRAIN_TIMEOUT_MS,
}: {
  me: Me;
  source: LogSource;
  onSignedOut?: () => void;
  drainTimeoutMs?: number;
}) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [gymId, setGymId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  /** Writes still queued while Start waits for them; null when not waiting. */
  const [saving, setSaving] = useState<number | null>(null);
  /** False once Home unmounts, so a start still waiting on the drain never fires after the climber left. */
  const mounted = useRef(true);
  const [signingOut, setSigningOut] = useState(false);
  const startTitle = useId();
  const recentTitle = useId();

  const fetchHome = useCallback(async () => {
    setLoad({ status: "loading" });
    try {
      const [gyms, open, recent] = await Promise.all([source.gyms(), source.openSession(), source.recentSessions()]);
      setLoad({ status: "ready", gyms, open, recent });
      setGymId((g) => g ?? open?.gymId ?? recent[0]?.gymId ?? gyms[0]?.id ?? null);
    } catch {
      setLoad({ status: "error" });
    }
  }, [source]);

  useEffect(() => {
    void fetchHome();
  }, [fetchHome]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => source.onPendingChange((n) => setSaving((s) => (s === null ? null : n))), [source]);

  /** True once the queue is empty, false if it is still busy after the timeout. */
  async function drained(): Promise<boolean> {
    if (source.pendingCount() === 0) return true;
    setSaving(source.pendingCount());
    source.kick();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), drainTimeoutMs)));
    try {
      return await Promise.race([source.whenIdle().then(() => true as const), timeout]);
    } finally {
      clearTimeout(timer);
      setSaving(null);
    }
  }

  async function start() {
    if (!gymId || starting) return;
    setStarting(true);
    setStartError(null);
    const ok = await drained();
    // Left Home meanwhile (Resume, a recent session, Sign out): starting now would end the session they chose.
    if (!mounted.current) return;
    if (!ok) {
      setStartError(UNSAVED_ERROR);
      setStarting(false);
      return;
    }
    try {
      const s = await source.startSession(gymId);
      navigate(`/session/${encodeURIComponent(s.id)}`);
    } catch {
      setStartError(START_ERROR);
      setStarting(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await api<void>("POST", "/api/auth/logout");
    } catch {
      // The cookie is gone or the session expired; either way we're signed out here.
    }
    onSignedOut?.();
    navigate("/");
  }

  // While a start is in flight (draining or posting), leaving Home is off: the start would land after.
  const busy = starting;
  const hold = busy
    ? { "aria-disabled": true as const, tabIndex: -1, onClick: (e: MouseEvent<HTMLAnchorElement>) => e.preventDefault() }
    : {};

  const ready = load.status === "ready" ? load : null;
  const gymById = new Map((ready?.gyms ?? []).map((g) => [g.id, g]));
  const gymName = (id: string) => gymById.get(id)?.name ?? "Unknown gym";
  const past = (ready?.recent ?? []).filter((s) => s.endedAt !== null && s.id !== ready?.open?.id).slice(0, RECENT_MAX);

  return (
    <Screen>
      <TopBar title="Home" heading />
      <main className={styles.main}>
        <p className={styles.who}>
          Signed in as <strong>{me.name}</strong>
        </p>
        {me.isDemo ? (
          <p className={styles.sample}>
            <span className={styles.tag}>Sample data</span>
            This demo account shows generated sessions, not a real climber's log. It is read-only.
          </p>
        ) : null}

        {load.status === "loading" ? (
          <div role="status" className={styles.loading}>
            <span className="sr-only">Loading your sessions</span>
          </div>
        ) : null}

        {load.status === "error" ? (
          <div className={styles.loadError}>
            <p role="alert">Couldn't load your sessions. Check your connection and try again.</p>
            <Button variant="ghost" block onClick={() => void fetchHome()}>
              Try again
            </Button>
          </div>
        ) : null}

        {ready?.open ? (
          <Link href={`/session/${encodeURIComponent(ready.open.id)}`} className={styles.resume} {...hold}>
            <span className={styles.rowText}>
              <span className={styles.resumeTitle}>Resume session</span>
              <span className={styles.rowSub}>
                {gymName(ready.open.gymId)} · started {formatTime(ready.open.startedAt)}
              </span>
            </span>
            <Chevron />
          </Link>
        ) : null}

        {ready && me.isDemo ? (
          <section className={styles.section} aria-labelledby={startTitle}>
            <h2 id={startTitle} className={styles.sectionTitle}>
              Practice a session
            </h2>
            <div role="radiogroup" aria-label="Gym" className={styles.gyms}>
              {ready.gyms.map((g) => (
                <GymOption key={g.id} gym={g} checked={g.id === gymId} onPick={() => setGymId(g.id)} />
              ))}
            </div>
            <p className={styles.note}>Log a pretend session in this browser. Nothing is saved.</p>
            <Button variant="start" block disabled={!gymId} onClick={() => gymId && navigate(`/practice?gym=${encodeURIComponent(gymId)}`)}>
              Try logging a session
            </Button>
          </section>
        ) : null}

        {ready && !me.isDemo ? (
          <section className={styles.section} aria-labelledby={startTitle}>
            <h2 id={startTitle} className={styles.sectionTitle}>
              {ready.open ? "Or start a new session" : "Start a session"}
            </h2>
            <div role="radiogroup" aria-label="Gym" className={styles.gyms}>
              {ready.gyms.map((g) => (
                <GymOption key={g.id} gym={g} checked={g.id === gymId} onPick={() => setGymId(g.id)} />
              ))}
            </div>
            {ready.open ? <p className={styles.note}>Starting a new session ends the one in progress.</p> : null}
            {saving !== null ? (
              <p className={styles.note} role="status">
                Saving <span className="num">{saving}</span> {saving === 1 ? "change" : "changes"}…
              </p>
            ) : null}
            {startError ? (
              <p className={styles.error} role="alert">
                {startError}
              </p>
            ) : null}
            {/* Starting ends the open session, so while one is open Start steps down to ghost and Resume leads. */}
            <Button variant={ready.open ? "ghost" : "start"} block onClick={() => void start()} disabled={!gymId || starting}>
              Start session
            </Button>
          </section>
        ) : null}

        {ready ? (
          <section className={styles.section} aria-labelledby={recentTitle}>
            <h2 id={recentTitle} className={styles.sectionTitle}>
              Recent sessions
            </h2>
            {past.length === 0 ? (
              <p className={styles.empty}>No finished sessions yet.</p>
            ) : (
              <ul className={styles.list} aria-label="Recent sessions">
                {past.map((s) => (
                  <li key={s.id}>
                    <Link href={`/session/${encodeURIComponent(s.id)}`} className={styles.row} {...hold}>
                      <span className={styles.rowText}>
                        <span className={styles.rowName}>{gymName(s.gymId)}</span>
                        <span className={styles.rowSub}>
                          {formatDay(s.startedAt)} · {formatDuration(s.endedAt! - s.startedAt)}
                        </span>
                      </span>
                      <Chevron />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/progression" className={`${styles.row} ${styles.progression}`} {...hold}>
              <span className={styles.rowText}>
                <span className={styles.rowName}>Progression</span>
                <span className={styles.rowSub}>Sends and flashes per grade, session over session</span>
              </span>
              <Chevron />
            </Link>
          </section>
        ) : null}

        <div className={styles.actions}>
          <Button variant="ghost" block onClick={signOut} disabled={signingOut || busy}>
            Sign out
          </Button>
        </div>
      </main>
    </Screen>
  );
}

/** One gym in the picker: a native radio, the gym's name, its scale in words and a preview of its holds. */
function GymOption({ gym, checked, onPick }: { gym: Gym; checked: boolean; onPick: () => void }) {
  const preview = gym.grades.filter((g) => g.sortOrder !== null).slice(0, gym.scaleKind === "color" ? 7 : 4);
  return (
    <label className={checked ? `${styles.gym} ${styles.gymOn}` : styles.gym}>
      <input type="radio" name="gym" value={gym.id} checked={checked} onChange={onPick} className={styles.radio} />
      <span className={styles.rowText}>
        <span className={styles.rowName}>{gym.name}</span>
        <span className={styles.rowSub}>{scaleText(gym)}</span>
      </span>
      <span className={styles.preview} aria-hidden="true">
        {preview.map((g) => (
          <HoldChip key={g.id} grade={g} scaleKind={gym.scaleKind} size="sm" label="adjacent" />
        ))}
      </span>
    </label>
  );
}

function Chevron() {
  return (
    <svg className={styles.chevron} viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M7.5 4.5L13 10l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
