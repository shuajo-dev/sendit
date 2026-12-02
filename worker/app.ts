import { SESSION_COOKIE } from "../shared/constants";
import { sessionCookie } from "./auth/cookies";
import { errorResponse } from "./http";
import type { AppDeps, Ctx, Route } from "./http";
import { checkContentType, checkOrigin, demoGuard, requireUser, resolveUser, toErrorResponse } from "./middleware";
import { compileRoutes, matchRoute } from "./router";

export function createApp(deps: AppDeps, routes: Route[]) {
  const compiled = compileRoutes(routes);

  async function handle(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    // Request-level checks run before matching so a 405/404 never hides them.
    checkOrigin(req);
    checkContentType(req);
    const match = matchRoute(compiled, req.method, url);
    if (match.kind === "none") return errorResponse(404, "not_found", "Not found");
    if (match.kind === "wrong_method") return errorResponse(405, "method_not_allowed", "Method not allowed");

    const now = deps.now();
    const { user, renewal } = await resolveUser(req, env, now);
    requireUser(match.route, user);
    demoGuard(req, user);

    const ctx: Ctx = { env, user, params: match.params, now, url };
    const res = await match.route.handler(req, ctx);
    if (!renewal || res.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`))) return res;
    // Response headers may be immutable (e.g. fetched responses), so copy before appending.
    const out = new Response(res.body, res);
    out.headers.append("Set-Cookie", sessionCookie(renewal.token, renewal.expiresAt, now));
    return out;
  }

  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      try {
        return await handle(req, env);
      } catch (err) {
        return toErrorResponse(err);
      }
    },
    // Cron work arrives in a later task.
    async scheduled(_env: Env): Promise<void> {},
  };
}
