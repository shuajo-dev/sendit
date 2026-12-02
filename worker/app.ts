import { SESSION_COOKIE } from "../shared/constants";
import { sessionCookie } from "./auth/cookies";
import { regenerateDemoData } from "./demo/write";
import { errorResponse } from "./http";
import type { AppDeps, Ctx, GoogleClient, Route } from "./http";
import { checkContentType, checkOrigin, demoGuard, requireUser, resolveUser, toErrorResponse } from "./middleware";
import { compileRoutes, matchRoute } from "./router";

export function createApp(deps: AppDeps, routes: Route[]) {
  const compiled = compileRoutes(routes);

  interface Pending {
    now: number;
    renewal: { token: string; expiresAt: number } | null;
  }

  async function handle(req: Request, env: Env, pending: Pending): Promise<Response> {
    const url = new URL(req.url);
    // Request-level checks run before matching so a 405/404 never hides them.
    checkOrigin(req);
    checkContentType(req);
    const match = matchRoute(compiled, req.method, url);
    if (match.kind === "none") return errorResponse(404, "not_found", "Not found");
    if (match.kind === "wrong_method") return errorResponse(405, "method_not_allowed", "Method not allowed");

    const now = deps.now();
    pending.now = now;
    const { user, renewal } = await resolveUser(req, env, now);
    // Recorded before anything can throw: the DB row is already extended, so the
    // browser must get the matching cookie even on an error response.
    pending.renewal = renewal;
    requireUser(match.route, user);
    demoGuard(req, user, match.route);

    let client: GoogleClient | undefined;
    const google = () => (client ??= deps.google(env));
    const ctx: Ctx = { env, user, params: match.params, now, url, google };
    return match.route.handler(req, ctx);
  }

  /** Appends the renewal cookie unless the response already sets the session cookie. */
  function withRenewal(res: Response, { renewal, now }: Pending): Response {
    if (!renewal || res.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`))) return res;
    // Response headers may be immutable (e.g. fetched responses), so copy before appending.
    const out = new Response(res.body, res);
    out.headers.append("Set-Cookie", sessionCookie(renewal.token, renewal.expiresAt, now));
    return out;
  }

  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      const pending: Pending = { now: 0, renewal: null };
      try {
        return withRenewal(await handle(req, env, pending), pending);
      } catch (err) {
        return withRenewal(toErrorResponse(err), pending);
      }
    },
    /** Weekly cron: regenerate the demo account so its relative dates stay fresh. */
    async scheduled(env: Env): Promise<void> {
      await regenerateDemoData(env.DB, deps.now());
    },
  };
}
