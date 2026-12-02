import type { Route } from "./http";

interface Compiled {
  route: Route;
  pattern: URLPattern;
}

export type Match =
  | { kind: "found"; route: Route; params: Record<string, string> }
  | { kind: "wrong_method" }
  | { kind: "none" };

export function compileRoutes(routes: Route[]): Compiled[] {
  return routes.map((route) => ({ route, pattern: new URLPattern({ pathname: route.path }) }));
}

/** First match in table order wins; a path match with no method match is 405. */
export function matchRoute(compiled: Compiled[], method: string, url: URL): Match {
  let pathMatched = false;
  for (const { route, pattern } of compiled) {
    const result = pattern.exec({ pathname: url.pathname });
    if (!result) continue;
    if (route.method === method) {
      return { kind: "found", route, params: result.pathname.groups as Record<string, string> };
    }
    pathMatched = true;
  }
  return pathMatched ? { kind: "wrong_method" } : { kind: "none" };
}
