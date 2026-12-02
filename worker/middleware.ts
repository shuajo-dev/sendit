import type { Me } from "../shared/types";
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

/** Resolve the signed-in user from the session cookie. Stub until Task 4. */
export async function resolveUser(_req: Request, _env: Env): Promise<Me | null> {
  return null;
}

export function requireUser(route: Route, user: Me | null): void {
  if (route.auth === "user" && !user) {
    throw new HttpError(401, "unauthenticated", "Sign in required");
  }
}

/** Blocks writes for the demo user. Pass-through stub until Task 5. */
export function demoGuard(_req: Request, _user: Me | null): void {}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof HttpError) return errorResponse(err.status, err.code, err.message);
  console.error("Unhandled error", err);
  return errorResponse(500, "internal", "Something went wrong");
}
