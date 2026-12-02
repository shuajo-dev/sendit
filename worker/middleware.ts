import type { Me } from "../shared/types";
import { SESSION_COOKIE } from "../shared/constants";
import { readCookie } from "./auth/cookies";
import { resolveAuthSession } from "./auth/session";
import { HttpError, errorResponse } from "./http";
import type { Route } from "./http";

/** Same-origin check for state-changing requests (CSRF, with SameSite=Lax). */
export function checkOrigin(req: Request): void {
  if (req.method === "GET") return;
  if (req.headers.get("Origin") !== new URL(req.url).origin) {
    throw new HttpError(403, "bad_origin", "Cross-origin request rejected");
  }
}

/** Requests that carry a body must be JSON. Bodyless requests (e.g. logout) pass. */
export function checkContentType(req: Request): void {
  if (req.method === "GET" || req.body === null) return;
  // Browsers send Content-Length: 0 for a bodyless POST, and workerd may still
  // expose an empty stream. Chunked bodies have no Content-Length and are checked.
  if (req.headers.get("Content-Length") === "0") return;
  const type = req.headers.get("Content-Type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type)) {
    throw new HttpError(415, "unsupported_media_type", "Content-Type must be application/json");
  }
}

export interface Resolved {
  user: Me | null;
  /** Set when the session was extended and the browser needs a fresh cookie. */
  renewal: { token: string; expiresAt: number } | null;
}

/** Resolve the signed-in user from the session cookie. Missing or bad cookies mean `user: null`. */
export async function resolveUser(req: Request, env: Env, now: number): Promise<Resolved> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return { user: null, renewal: null };
  const session = await resolveAuthSession(env.DB, token, now);
  if (!session) return { user: null, renewal: null };
  return {
    user: session.user,
    renewal: session.renewed ? { token, expiresAt: session.expiresAt } : null,
  };
}

export function requireUser(route: Route, user: Me | null): void {
  if (route.auth === "user" && !user) {
    throw new HttpError(401, "unauthenticated", "Sign in required");
  }
}

/** Blocks writes for the demo user unless the route opts out with `demoAllowed`. */
export function demoGuard(req: Request, user: Me | null, route: Route): void {
  if (user?.isDemo && req.method !== "GET" && !route.demoAllowed) {
    throw new HttpError(403, "demo_read_only", "The demo is read-only. Sign in to log your own climbs.");
  }
}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof HttpError) return errorResponse(err.status, err.code, err.message);
  console.error("Unhandled error", err);
  return errorResponse(500, "internal", "Something went wrong");
}
