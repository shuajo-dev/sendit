import { useCallback, useEffect, useState } from "react";
import type { Gym } from "../../../shared/types";
import { Button } from "../../components/Button";
import { Screen, TopBar } from "../../components/Screen";
import { createPracticeLogSource } from "../../data/practiceLogSource";
import type { LogSource } from "../../data/LogSource";
import { memoryStores } from "../../session/stores";
import type { SessionStores } from "../../session/stores";
import { HomeLink, LiveSession } from "../LiveSession/LiveSession";
import styles from "../LiveSession/LiveSession.module.css";

export { PRACTICE_BANNER } from "../LiveSession/LiveSession";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; source: LogSource; stores: SessionStores; sessionId: string };

/** The gym named by `?gym=`, or the first gym when it is missing or unknown. */
function pickGym(gyms: Gym[]): Gym | undefined {
  const id = new URLSearchParams(window.location.search).get("gym");
  return gyms.find((g) => g.id === id) ?? gyms[0];
}

/**
 * A browser-only session for demo visitors: the live screen over a practice
 * log source and in-memory stores. The gyms are read once (the only network
 * call), then a practice source is built from them; it and the stores live as
 * long as this screen. Leaving or reloading starts empty, and nothing is
 * written to the server or to localStorage.
 */
export function Practice({ loadGyms }: { loadGyms: () => Promise<Gym[]> }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const gyms = await loadGyms();
        const gym = pickGym(gyms);
        if (!gym) throw new Error("No gyms");
        const source = createPracticeLogSource(gyms, Date.now);
        const session = await source.startSession(gym.id);
        if (live) setState({ status: "ready", source, stores: memoryStores(), sessionId: session.id });
      } catch {
        if (live) setState({ status: "error" });
      }
    })();
    return () => {
      live = false;
    };
    // Only `attempt` (a retry after an error) re-runs this: callers pass a fresh
    // loadGyms each render, and the gyms are read once per visit.
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  if (state.status === "ready") {
    return <LiveSession source={state.source} sessionId={state.sessionId} stores={state.stores} practice />;
  }

  return (
    <Screen>
      <TopBar title="Practice" heading={state.status === "error"} lead={<HomeLink />} />
      {state.status === "loading" ? (
        <div role="status" className={styles.quiet}>
          <span className="sr-only">Loading practice session</span>
        </div>
      ) : (
        <main className={styles.main}>
          <p className={styles.alert} role="alert">
            Couldn't load the gyms. Check your connection and try again.
          </p>
          <Button variant="ghost" block onClick={retry}>
            Try again
          </Button>
        </main>
      )}
    </Screen>
  );
}
