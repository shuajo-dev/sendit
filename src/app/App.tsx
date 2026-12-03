import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import type { Me } from "../../shared/types";
import { ApiError, api, setOnUnauthenticated } from "../api/client";
import { apiLogSource } from "../data/apiLogSource";
import type { LogSource } from "../data/LogSource";
import { ConnectionError } from "../screens/ConnectionError/ConnectionError";
import { Home } from "../screens/Home/Home";
import { InviteOnly } from "../screens/InviteOnly/InviteOnly";
import { Landing } from "../screens/Landing/Landing";
import { LiveSession } from "../screens/LiveSession/LiveSession";
import { Practice } from "../screens/Practice/Practice";
import { ProgressionUnavailable } from "../screens/Progression/ProgressionUnavailable";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { isProtected, navigate, parseRoute, useRoute } from "./router";

// Progression carries Chart.js; load it only when someone opens it, so Landing and the live screen stay light.
const Progression = lazy(() => import("../screens/Progression/Progression").then((m) => ({ default: m.Progression })));

type Auth = { status: "loading" } | { status: "anon" } | { status: "error" } | { status: "authed"; me: Me };

/** What GET /api/me told us: a user, no session (401), or nothing usable. */
type MeOutcome = "signedIn" | "anon" | "error";

/** `source` is the signed-in log; tests pass a fake. */
export function App({ source: injected }: { source?: LogSource } = {}) {
  const route = useRoute();
  const [auth, setAuth] = useState<Auth>({ status: "loading" });
  // Created on first signed-in use, so a restored queue never sends before /api/me says who we are.
  const source = useCallback((): LogSource => injected ?? apiLogSource(), [injected]);

  // Only a 401 means "signed out". A 500 or a network drop is an error, never
  // a reason to show Landing; the caller decides how to surface it.
  const loadMe = useCallback(async (): Promise<MeOutcome> => {
    try {
      setAuth({ status: "authed", me: await api<Me>("GET", "/api/me") });
      // Signed in (again): writes paused by a 401 can go now.
      source().kick();
      return "signedIn";
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setAuth({ status: "anon" });
        return "anon";
      }
      return "error";
    }
  }, [source]);

  const boot = useCallback(async () => {
    setAuth({ status: "loading" });
    if ((await loadMe()) === "error") setAuth({ status: "error" });
  }, [loadMe]);

  // After a demo or other sign-in: reject unless /api/me confirms the user,
  // so the screen shows its error instead of navigating into a bounce.
  const confirmSignedIn = useCallback(async () => {
    if ((await loadMe()) !== "signedIn") throw new Error("Signed in, but the account didn't load");
  }, [loadMe]);

  useEffect(() => {
    // Any 401 (boot check or an expired session mid-use) drops to signed out.
    setOnUnauthenticated(() => {
      setAuth({ status: "anon" });
      if (isProtected(parseRoute(window.location.pathname))) navigate("/", { replace: true });
    });
    void boot();
    return () => setOnUnauthenticated(null);
  }, [boot]);

  useEffect(() => {
    if (auth.status === "authed" && route.name === "landing") navigate("/home", { replace: true });
    if (auth.status === "anon" && isProtected(route)) navigate("/", { replace: true });
  }, [auth.status, route]);

  // Open routes render without waiting on auth.
  if (route.name === "inviteOnly") return <InviteOnly onSignedIn={confirmSignedIn} />;

  if (auth.status === "loading") return <Boot />;
  if (auth.status === "error") return <ConnectionError onRetry={() => void boot()} />;
  if (auth.status === "anon") return <Landing onSignedIn={confirmSignedIn} />;

  switch (route.name) {
    case "landing":
      return <Boot />; // redirecting to /home
    case "home":
      return <Home me={auth.me} source={source()} onSignedOut={() => setAuth({ status: "anon" })} />;
    case "session":
      // Practice reads the gyms once through the signed-in source, then runs on its own in-memory log.
      if (route.practice) return <Practice loadGyms={() => source().gyms()} />;
      return <LiveSession key={route.id} source={source()} sessionId={route.id} />;
    case "progression":
      return (
        // A failed chunk (offline, or gone after a deploy) shows the screen's error, not a blank app.
        <ErrorBoundary fallback={<ProgressionUnavailable />}>
          <Suspense fallback={<Boot />}>
            <Progression source={source()} gymId={route.gymId} />
          </Suspense>
        </ErrorBoundary>
      );
  }
}

/** Quiet boot: the bare wall while /api/me answers, never a flash of Landing. */
function Boot() {
  return (
    <div role="status">
      <span className="sr-only">Loading SendIt</span>
    </div>
  );
}
