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

    const user = await resolveUser(req, env);
    requireUser(match.route, user);
    demoGuard(req, user);

    const ctx: Ctx = { env, user, params: match.params, now: deps.now(), url };
    return match.route.handler(req, ctx);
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
