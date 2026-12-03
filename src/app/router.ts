import { useMemo, useSyncExternalStore } from "react";

export type Route =
  | { name: "landing" }
  | { name: "inviteOnly" }
  | { name: "home" }
  | { name: "session"; id: string; practice?: boolean }
  | { name: "progression"; gymId?: string };

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Map a pathname to a route. Unknown paths fall back to Landing. */
export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  switch (path) {
    case "/":
      return { name: "landing" };
    case "/invite-only":
      return { name: "inviteOnly" };
    case "/home":
      return { name: "home" };
    case "/practice":
      return { name: "session", id: "practice", practice: true };
    case "/progression":
      return { name: "progression" };
  }
  const session = /^\/session\/([^/]+)$/.exec(path);
  if (session) return { name: "session", id: decode(session[1]!) };
  const progression = /^\/progression\/([^/]+)$/.exec(path);
  if (progression) return { name: "progression", gymId: decode(progression[1]!) };
  return { name: "landing" };
}

/**
 * Routes that need a signed-in user. Practice is one: it reads the gyms from
 * the API, which needs a user, and only the demo Home links to it.
 */
export function isProtected(route: Route): boolean {
  return route.name === "home" || route.name === "session" || route.name === "progression";
}

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (path === window.location.pathname && !opts.replace) return;
  if (opts.replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

const pathname = () => window.location.pathname;

export function useRoute(): Route {
  const path = useSyncExternalStore(subscribe, pathname, () => "/");
  return useMemo(() => parseRoute(path), [path]);
}
