import { useCallback, useEffect, useState } from "react";
import type { Me } from "../../shared/types";
import { api, setOnUnauthenticated } from "../api/client";
import { Home } from "../screens/Home/Home";
import { InviteOnly } from "../screens/InviteOnly/InviteOnly";
import { Landing } from "../screens/Landing/Landing";
import { NotBuilt } from "../screens/NotBuilt/NotBuilt";
import { isProtected, navigate, parseRoute, useRoute } from "./router";

type Auth = { status: "loading" } | { status: "anon" } | { status: "authed"; me: Me };

export function App() {
  const route = useRoute();
  const [auth, setAuth] = useState<Auth>({ status: "loading" });

  const loadMe = useCallback(async () => {
    try {
      setAuth({ status: "authed", me: await api<Me>("GET", "/api/me") });
    } catch {
      setAuth({ status: "anon" });
    }
  }, []);

  useEffect(() => {
    // Any 401 (boot check or an expired session mid-use) drops to signed out.
    setOnUnauthenticated(() => {
      setAuth({ status: "anon" });
      if (isProtected(parseRoute(window.location.pathname))) navigate("/", { replace: true });
    });
    void loadMe();
    return () => setOnUnauthenticated(null);
  }, [loadMe]);

  useEffect(() => {
    if (auth.status === "authed" && route.name === "landing") navigate("/home", { replace: true });
    if (auth.status === "anon" && isProtected(route)) navigate("/", { replace: true });
  }, [auth.status, route]);

  // Open routes render without waiting on auth.
  if (route.name === "inviteOnly") return <InviteOnly onSignedIn={loadMe} />;
  if (route.name === "session" && route.practice) {
    return <NotBuilt title="Practice session" back={{ label: "Back to start", path: "/" }} />;
  }

  if (auth.status === "loading") return <Boot />;
  if (auth.status === "anon") return <Landing onSignedIn={loadMe} />;

  switch (route.name) {
    case "landing":
      return <Boot />; // redirecting to /home
    case "home":
      return <Home me={auth.me} onSignedOut={() => setAuth({ status: "anon" })} />;
    case "session":
      return <NotBuilt title="Session" back={{ label: "Back to Home", path: "/home" }} />;
    case "progression":
      return <NotBuilt title="Progression" back={{ label: "Back to Home", path: "/home" }} />;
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
