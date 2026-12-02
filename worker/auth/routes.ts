import { SESSION_COOKIE } from "../../shared/constants";
import { json } from "../http";
import type { Route } from "../http";
import { clearSessionCookie, readCookie } from "./cookies";
import { demoLogin, googleCallback, startGoogleLogin } from "./google";
import { deleteAuthSession } from "./session";

export const authRoutes: Route[] = [
  {
    method: "GET",
    path: "/api/me",
    auth: "user",
    handler: async (_req, ctx) => json(ctx.user),
  },
  {
    // Public and idempotent: logging out with a stale or missing cookie still succeeds.
    method: "POST",
    path: "/api/auth/logout",
    auth: "public",
    demoAllowed: true,
    handler: async (req, ctx) => {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await deleteAuthSession(ctx.env.DB, token);
      return new Response(null, { status: 204, headers: { "Set-Cookie": clearSessionCookie() } });
    },
  },
  { method: "GET", path: "/api/auth/google", auth: "public", handler: startGoogleLogin },
  { method: "GET", path: "/api/auth/google/callback", auth: "public", handler: googleCallback },
  { method: "POST", path: "/api/auth/demo", auth: "public", demoAllowed: true, handler: demoLogin },
];
