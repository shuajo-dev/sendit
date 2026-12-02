import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SESSION_RENEW_WITHIN_MS, SESSION_TTL_MS } from "../../shared/constants";
import { clearSessionCookie, readCookie, sessionCookie } from "../../worker/auth/cookies";
import {
  createAuthSession,
  deleteAuthSession,
  hashToken,
  resolveAuthSession,
} from "../../worker/auth/session";
import { HttpError } from "../../worker/http";
import type { Route } from "../../worker/http";
import { call, createUser, makeApp } from "./helpers";

const T0 = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

const uniq = (p: string) => `${p}-${crypto.randomUUID()}@example.com`;
const sessionRows = (userId: string) =>
  env.DB.prepare("SELECT id, expires_at FROM auth_sessions WHERE user_id = ?")
    .bind(userId)
    .all<{ id: string; expires_at: number }>()
    .then((r) => r.results);

describe("session tokens", () => {
  it("stores only the SHA-256 hex of the token", async () => {
    const { id } = await createUser(uniq("hash"));
    const { token } = await createAuthSession(env.DB, id, T0);
    const rows = await sessionRows(id);
    const ids = rows.map((r) => r.id);
    expect(ids).not.toContain(token);
    expect(ids).toContain(await hashToken(token));
    expect(await hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("issues 32 random bytes as base64url, unique per call", async () => {
    const { id } = await createUser(uniq("tok"));
    const a = await createAuthSession(env.DB, id, T0);
    const b = await createAuthSession(env.DB, id, T0);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.expiresAt).toBe(T0 + SESSION_TTL_MS);
  });

  it("resolveAuthSession returns null for unknown tokens and deletes on delete", async () => {
    const { id } = await createUser(uniq("res"));
    expect(await resolveAuthSession(env.DB, "nope", T0)).toBeNull();
    const { token } = await createAuthSession(env.DB, id, T0);
    expect(await resolveAuthSession(env.DB, token, T0)).toMatchObject({ renewed: false });
    await deleteAuthSession(env.DB, token);
    expect(await resolveAuthSession(env.DB, token, T0)).toBeNull();
  });

  it("renews strictly inside the window, not at the boundary", async () => {
    const { id } = await createUser(uniq("edge"));
    const { token, expiresAt } = await createAuthSession(env.DB, id, T0);
    const atBoundary = expiresAt - SESSION_RENEW_WITHIN_MS;
    expect((await resolveAuthSession(env.DB, token, atBoundary))!.renewed).toBe(false);
    const inside = await resolveAuthSession(env.DB, token, atBoundary + 1);
    expect(inside).toMatchObject({ renewed: true, expiresAt: atBoundary + 1 + SESSION_TTL_MS });
  });

  it("treats now === expiresAt as expired", async () => {
    const { id } = await createUser(uniq("exp"));
    const { token, expiresAt } = await createAuthSession(env.DB, id, T0);
    expect(await resolveAuthSession(env.DB, token, expiresAt)).toBeNull();
    expect((await sessionRows(id)).map((r) => r.id)).not.toContain(await hashToken(token));
  });
});

describe("cookies", () => {
  it("sets HttpOnly, Secure, SameSite=Lax, Path=/ and Max-Age", () => {
    const c = sessionCookie("abc", T0 + 100_000, T0);
    expect(c).toContain("sendit_session=abc");
    for (const f of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=100"]) {
      expect(c).toContain(f);
    }
  });

  it("clears with Max-Age=0 and the same flags", () => {
    expect(clearSessionCookie()).toBe(
      "sendit_session=; Max-Age=0; HttpOnly; Secure; SameSite=Lax; Path=/",
    );
  });

  it("readCookie handles multiple cookies, whitespace, missing and malformed headers", () => {
    const req = (cookie?: string) =>
      new Request("http://localhost/", { headers: cookie === undefined ? {} : { Cookie: cookie } });
    expect(readCookie(req(), "a")).toBeNull();
    expect(readCookie(req("a=1"), "a")).toBe("1");
    expect(readCookie(req("x=0;   a=1 ;y=2"), "a")).toBe("1");
    expect(readCookie(req("a=1; a=2"), "a")).toBe("1");
    expect(readCookie(req("ab=1; b=2"), "b")).toBe("2");
    expect(readCookie(req("a=b=c"), "a")).toBe("b=c");
    expect(readCookie(req("garbage;;==; ;a"), "a")).toBeNull();
    expect(readCookie(req("a=%E0%A4%A"), "a")).toBe("%E0%A4%A");
  });
});

describe("GET /api/me", () => {
  it("returns the signed-in user", async () => {
    const email = uniq("me");
    const { id, cookie } = await createUser(email);
    const res = await call(makeApp(), "GET", "/api/me", { cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, email, name: "Test Climber", isDemo: false });
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });

  it("reports isDemo as a boolean true for demo users", async () => {
    const { id, cookie } = await createUser(uniq("demo"));
    await env.DB.prepare("UPDATE users SET is_demo = 1 WHERE id = ?").bind(id).run();
    const body = (await (await call(makeApp(), "GET", "/api/me", { cookie })).json()) as { isDemo: unknown };
    expect(body.isDemo).toBe(true);
  });

  it("401s with no cookie, a garbage cookie, or a malformed header", async () => {
    for (const cookie of [undefined, "sendit_session=garbage", "sendit_session=", "%%%;;=="]) {
      const res = await call(makeApp(), "GET", "/api/me", { cookie });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: { code: "unauthenticated", message: "Sign in required" } });
    }
  });

  it("401s and lazily deletes an expired session", async () => {
    const { id, cookie } = await createUser(uniq("old"), T0);
    const res = await call(makeApp({ now: () => T0 + SESSION_TTL_MS + 1 }), "GET", "/api/me", { cookie });
    expect(res.status).toBe(401);
    expect(await sessionRows(id)).toHaveLength(0);
  });

  it("slides the expiry and re-sets the cookie after 16 days", async () => {
    const { id, cookie } = await createUser(uniq("slide"), T0);
    const now = T0 + 16 * DAY;
    const res = await call(makeApp({ now: () => now }), "GET", "/api/me", { cookie });
    expect(res.status).toBe(200);
    const set = res.headers.get("Set-Cookie")!;
    expect(set).toContain("sendit_session=" + cookie.split("=")[1]);
    expect(set).toContain(`Max-Age=${SESSION_TTL_MS / 1000}`);
    expect(set).toContain("HttpOnly");
    expect((await sessionRows(id))[0].expires_at).toBe(now + SESSION_TTL_MS);
  });

  it("does not touch the cookie after 1 day", async () => {
    const { id, cookie } = await createUser(uniq("fresh"), T0);
    const res = await call(makeApp({ now: () => T0 + DAY }), "GET", "/api/me", { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("Set-Cookie")).toBeNull();
    expect((await sessionRows(id))[0].expires_at).toBe(T0 + SESSION_TTL_MS);
  });
});

describe("POST /api/auth/logout", () => {
  it("deletes the row, clears the cookie, returns 204", async () => {
    const { id, cookie } = await createUser(uniq("out"));
    const res = await call(makeApp(), "POST", "/api/auth/logout", { cookie });
    expect(res.status).toBe(204);
    expect(res.headers.get("Set-Cookie")).toBe(clearSessionCookie());
    expect(await sessionRows(id)).toHaveLength(0);
    expect((await call(makeApp(), "GET", "/api/me", { cookie })).status).toBe(401);
  });

  it("is idempotent with a missing, garbage or expired cookie", async () => {
    const { cookie } = await createUser(uniq("idem"), T0);
    const late = makeApp({ now: () => T0 + SESSION_TTL_MS + 1 });
    for (const c of [undefined, "sendit_session=garbage", cookie]) {
      const res = await call(late, "POST", "/api/auth/logout", { cookie: c });
      expect(res.status).toBe(204);
      expect(res.headers.get("Set-Cookie")).toBe(clearSessionCookie());
    }
  });

  it("does not add a renewal cookie when logging out inside the renewal window", async () => {
    const { cookie } = await createUser(uniq("both"), T0);
    const res = await call(makeApp({ now: () => T0 + 16 * DAY }), "POST", "/api/auth/logout", { cookie });
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie()).toEqual([clearSessionCookie()]);
  });

  it("still enforces the origin check", async () => {
    const res = await call(makeApp(), "POST", "/api/auth/logout", { origin: "http://evil.test" });
    expect(res.status).toBe(403);
  });
});

describe("renewal cookie on error responses", () => {
  const boom = (err: Error): Route[] => [
    { method: "GET", path: "/api/boom", auth: "user", handler: async () => { throw err; } },
  ];

  for (const [label, err, status] of [
    ["HttpError 400", new HttpError(400, "bad_request", "nope"), 400],
    ["plain Error", new Error("kaboom"), 500],
  ] as const) {
    it(`still sends the renewed cookie when the handler throws ${label}`, async () => {
      const { id, cookie } = await createUser(uniq("err"), T0);
      const now = T0 + 16 * DAY;
      const res = await call(makeApp({ now: () => now }, boom(err)), "GET", "/api/boom", { cookie });
      expect(res.status).toBe(status);
      const set = res.headers.get("Set-Cookie")!;
      expect(set).toContain("sendit_session=" + cookie.split("=")[1]);
      expect(set).toContain(`Max-Age=${SESSION_TTL_MS / 1000}`);
      expect((await sessionRows(id))[0].expires_at).toBe(now + SESSION_TTL_MS);
    });
  }
});
