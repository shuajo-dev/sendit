import { decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { DEMO_USER_ID, OAUTH_COOKIE_MAX_AGE_S, SESSION_COOKIE } from "../../shared/constants";
import type { Handler } from "../http";
import { regenerateDemoData } from "../demo/write";
import { isAllowed } from "./allowlist";
import { readCookie, sessionCookie } from "./cookies";
import { createAuthSession, deleteAuthSession } from "./session";

export const OAUTH_COOKIE = "sendit_oauth";
const SCOPES = ["openid", "email", "profile"];
// Path=/ (not narrower): readCookie returns the first duplicate, so one path avoids shadowing.
const OAUTH_FLAGS = "HttpOnly; Secure; SameSite=Lax; Path=/";

function oauthCookie(state: string, verifier: string): string {
  return `${OAUTH_COOKIE}=${state}.${verifier}; Max-Age=${OAUTH_COOKIE_MAX_AGE_S}; ${OAUTH_FLAGS}`;
}
function clearOauthCookie(): string {
  return `${OAUTH_COOKIE}=; Max-Age=0; ${OAUTH_FLAGS}`;
}

/** Redirect to a fixed in-app path. Targets are never taken from the request. */
function redirect(path: "/" | "/invite-only", cookies: string[]): Response {
  const headers = new Headers({ Location: path });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

/** Failure response that still clears the one-shot oauth cookie. */
function fail(status: number, code: string, message: string): Response {
  const headers = new Headers({ "Set-Cookie": clearOauthCookie() });
  return Response.json({ error: { code, message } }, { status, headers });
}

export const startGoogleLogin: Handler = async (_req, ctx) => {
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = ctx.google().createAuthorizationURL(state, verifier, SCOPES);
  return new Response(null, {
    status: 302,
    headers: { Location: url.toString(), "Set-Cookie": oauthCookie(state, verifier) },
  });
};

export const googleCallback: Handler = async (req, ctx) => {
  // User cancelled (or Google reported an error): nothing to verify, just go home.
  if (ctx.url.searchParams.has("error")) return redirect("/", [clearOauthCookie()]);

  const [cookieState, verifier] = (readCookie(req, OAUTH_COOKIE) ?? "").split(".");
  const state = ctx.url.searchParams.get("state");
  if (!cookieState || !verifier || !state || state !== cookieState) {
    return fail(400, "bad_state", "Sign-in session expired. Please try again.");
  }
  const code = ctx.url.searchParams.get("code");
  if (!code) return fail(400, "bad_state", "Sign-in session expired. Please try again.");

  let claims: { sub?: unknown; email?: unknown; email_verified?: unknown; name?: unknown };
  try {
    const tokens = await ctx.google().validateAuthorizationCode(code, verifier);
    // No signature check: the ID token arrives directly from Google's token endpoint
    // over TLS in exchange for our one-time code + PKCE verifier, so it is authentic by
    // transport (OIDC Core 3.1.3.7). Signatures matter for tokens relayed via the browser.
    claims = decodeIdToken(tokens.idToken());
  } catch (err) {
    console.error("OAuth code exchange failed", err);
    return fail(400, "oauth_failed", "Google sign-in failed. Please try again.");
  }

  const { sub, email, name } = claims;
  if (typeof sub !== "string" || !sub || typeof email !== "string" || !email) {
    return fail(400, "oauth_failed", "Google sign-in failed. Please try again.");
  }
  const verified = claims.email_verified === true;
  // Not invited: no user row, no session.
  if (!isAllowed(email, verified, ctx.env.ALLOWED_EMAILS)) {
    return redirect("/invite-only", [clearOauthCookie()]);
  }

  // The WHERE guard means a sub that collides with the seeded demo row updates
  // nothing and returns no row, so a Google login can never become the demo user.
  const row = await ctx.env.DB.prepare(
    `INSERT INTO users (id, google_sub, email, name, is_demo, created_at) VALUES (?, ?, ?, ?, 0, ?)
     ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name WHERE users.is_demo = 0
     RETURNING id`,
  )
    .bind(crypto.randomUUID(), sub, email, typeof name === "string" && name ? name : email, ctx.now)
    .first<{ id: string }>();
  if (!row || row.id === DEMO_USER_ID) {
    console.error("OAuth login refused: resolved to demo user");
    return fail(400, "oauth_failed", "Google sign-in failed. Please try again.");
  }

  const session = await createAuthSession(ctx.env.DB, row.id, ctx.now);
  return redirect("/", [sessionCookie(session.token, session.expiresAt, ctx.now), clearOauthCookie()]);
};

export const demoLogin: Handler = async (req, ctx) => {
  const existing = readCookie(req, SESSION_COOKIE);
  if (existing) await deleteAuthSession(ctx.env.DB, existing);
  // Lazy seed: an empty demo account (fresh deploy, or never visited) gets data before the session exists.
  const count = await ctx.env.DB.prepare("SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?")
    .bind(DEMO_USER_ID)
    .first<{ c: number }>();
  if (!count || count.c === 0) await regenerateDemoData(ctx.env.DB, ctx.now, "insert");
  const session = await createAuthSession(ctx.env.DB, DEMO_USER_ID, ctx.now);
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": sessionCookie(session.token, session.expiresAt, ctx.now) },
  });
};
