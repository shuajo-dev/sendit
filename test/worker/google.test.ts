import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_USER_ID, SESSION_COOKIE } from "../../shared/constants";
import type { GoogleClient, Route } from "../../worker/http";
import { json } from "../../worker/http";
import { routes } from "../../worker/routes";
import { call, createUser, makeApp } from "./helpers";

const OAUTH = "sendit_oauth";
const mutableEnv = env as { ALLOWED_EMAILS: string };

function b64url(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function jwt(claims: Record<string, unknown>): string {
  return `${b64url({ alg: "none" })}.${b64url(claims)}.sig`;
}

interface Stub extends GoogleClient {
  codes: { code: string; verifier: string }[];
  urls: { state: string; verifier: string; scopes: string[] }[];
}
function stubGoogle(claims: Record<string, unknown> | Error): Stub {
  return {
    codes: [],
    urls: [],
    createAuthorizationURL(state, verifier, scopes) {
      this.urls.push({ state, verifier, scopes });
      return new URL(`https://accounts.example/auth?state=${state}`);
    },
    async validateAuthorizationCode(code, verifier) {
      this.codes.push({ code, verifier });
      if (claims instanceof Error) throw claims;
      return { idToken: () => jwt(claims) };
    },
  } as Stub;
}

function cookieValue(res: Response, name: string): string | undefined {
  const c = res.headers.getSetCookie().find((h) => h.startsWith(`${name}=`));
  return c?.split(";")[0].slice(name.length + 1);
}
function setCookie(res: Response, name: string): string {
  const c = res.headers.getSetCookie().find((h) => h.startsWith(`${name}=`));
  if (!c) throw new Error(`no ${name} cookie`);
  return c;
}
async function userCount(sub: string): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE google_sub = ?").bind(sub).first<{ n: number }>();
  return r!.n;
}
async function login(google: Stub) {
  const app = makeApp({ google: () => google });
  const start = await call(app, "GET", "/api/auth/google");
  const state = google.urls.at(-1)!.state;
  const oauth = `${OAUTH}=${cookieValue(start, OAUTH)}`;
  const res = await call(app, "GET", `/api/auth/google/callback?code=abc&state=${state}`, { cookie: oauth });
  return { app, start, res };
}

const claims = (over: Record<string, unknown> = {}) => ({
  sub: "sub-1",
  email: "Climber@Example.com",
  email_verified: true,
  name: "Cleo",
  ...over,
});

beforeEach(() => {
  mutableEnv.ALLOWED_EMAILS = "climber@example.com, other@example.com";
});
afterEach(() => {
  mutableEnv.ALLOWED_EMAILS = "";
  vi.restoreAllMocks();
});

describe("GET /api/auth/google", () => {
  it("redirects to Google and sets the oauth cookie", async () => {
    const g = stubGoogle(claims());
    const res = await call(makeApp({ google: () => g }), "GET", "/api/auth/google");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toMatch(/^https:\/\/accounts\.example\/auth\?state=/);
    expect(g.urls[0].scopes).toEqual(["openid", "email", "profile"]);
    const c = setCookie(res, OAUTH);
    expect(c).toContain("HttpOnly");
    expect(c).toContain("Secure");
    expect(c).toContain("SameSite=Lax");
    expect(c).toContain("Path=/");
    expect(c).toContain("Max-Age=600");
    expect(cookieValue(res, OAUTH)).toBe(`${g.urls[0].state}.${g.urls[0].verifier}`);
  });
});

describe("GET /api/auth/google/callback", () => {
  it("logs in an allowed, verified user and always clears the oauth cookie", async () => {
    const g = stubGoogle(claims());
    const { res, start } = await login(g);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
    expect(g.codes[0]).toEqual({ code: "abc", verifier: g.urls[0].verifier });
    expect(setCookie(res, OAUTH)).toContain("Max-Age=0");
    expect(res.headers.getSetCookie().length).toBe(2);
    const session = setCookie(res, SESSION_COOKIE);
    expect(session).toContain("HttpOnly");
    expect(start.status).toBe(302);

    const row = await env.DB.prepare("SELECT email, name, is_demo FROM users WHERE google_sub = 'sub-1'").first();
    expect(row).toEqual({ email: "Climber@Example.com", name: "Cleo", is_demo: 0 });

    const me = await call(makeApp(), "GET", "/api/me", { cookie: `${SESSION_COOKIE}=${cookieValue(res, SESSION_COOKIE)}` });
    expect(me.status).toBe(200);
  });

  it("keeps the same user id on a second login and updates name/email", async () => {
    const first = await login(stubGoogle(claims({ sub: "sub-2" })));
    expect(first.res.status).toBe(302);
    const id1 = (await env.DB.prepare("SELECT id FROM users WHERE google_sub = 'sub-2'").first<{ id: string }>())!.id;
    const second = await login(stubGoogle(claims({ sub: "sub-2", name: "New Name", email: "other@example.com" })));
    expect(second.res.headers.get("Location")).toBe("/");
    const row = await env.DB.prepare("SELECT id, email, name FROM users WHERE google_sub = 'sub-2'").first();
    expect(row).toEqual({ id: id1, email: "other@example.com", name: "New Name" });
    expect(await userCount("sub-2")).toBe(1);
  });

  it("falls back to the email when the name claim is missing", async () => {
    await login(stubGoogle(claims({ sub: "sub-3", name: undefined })));
    const row = await env.DB.prepare("SELECT name FROM users WHERE google_sub = 'sub-3'").first();
    expect(row).toEqual({ name: "Climber@Example.com" });
  });

  it("sends a non-allowlisted email to /invite-only with no user and no session", async () => {
    const { res } = await login(stubGoogle(claims({ sub: "sub-4", email: "stranger@example.com" })));
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/invite-only");
    expect(await userCount("sub-4")).toBe(0);
    expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined();
    expect(setCookie(res, OAUTH)).toContain("Max-Age=0");
  });

  it("treats an unverified email like a non-allowed one", async () => {
    const { res } = await login(stubGoogle(claims({ sub: "sub-5", email_verified: false })));
    expect(res.headers.get("Location")).toBe("/invite-only");
    expect(await userCount("sub-5")).toBe(0);
    expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined();
  });

  it("rejects a state that does not match the cookie", async () => {
    const g = stubGoogle(claims({ sub: "sub-6" }));
    const app = makeApp({ google: () => g });
    await call(app, "GET", "/api/auth/google");
    const res = await call(app, "GET", "/api/auth/google/callback?code=abc&state=forged", {
      cookie: `${OAUTH}=${g.urls[0].state}.${g.urls[0].verifier}`,
    });
    expect(res.status).toBe(400);
    expect((await res.json()) as unknown).toMatchObject({ error: { code: "bad_state" } });
    expect(g.codes).toHaveLength(0);
    expect(await userCount("sub-6")).toBe(0);
    expect(setCookie(res, OAUTH)).toContain("Max-Age=0");
  });

  it("rejects a callback with no oauth cookie", async () => {
    const g = stubGoogle(claims());
    const res = await call(makeApp({ google: () => g }), "GET", "/api/auth/google/callback?code=abc&state=x");
    expect(res.status).toBe(400);
    expect((await res.json()) as unknown).toMatchObject({ error: { code: "bad_state" } });
    expect(g.codes).toHaveLength(0);
  });

  it("rejects a valid state with a missing code", async () => {
    const g = stubGoogle(claims());
    const app = makeApp({ google: () => g });
    await call(app, "GET", "/api/auth/google");
    const { state, verifier } = g.urls[0];
    const res = await call(app, "GET", `/api/auth/google/callback?state=${state}`, { cookie: `${OAUTH}=${state}.${verifier}` });
    expect(res.status).toBe(400);
    expect((await res.json()) as unknown).toMatchObject({ error: { code: "bad_state" } });
  });

  it("redirects to / and clears the cookie when the user cancelled at Google", async () => {
    const res = await call(makeApp({ google: () => stubGoogle(claims()) }), "GET", "/api/auth/google/callback?error=access_denied");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
    expect(setCookie(res, OAUTH)).toContain("Max-Age=0");
  });

  it("returns 400 oauth_failed when the code exchange throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { res } = await login(stubGoogle(new Error("invalid_grant")));
    expect(res.status).toBe(400);
    expect((await res.json()) as unknown).toMatchObject({ error: { code: "oauth_failed" } });
    expect(setCookie(res, OAUTH)).toContain("Max-Age=0");
    expect(spy).toHaveBeenCalled();
  });

  it("returns 400 oauth_failed when sub or email is missing", async () => {
    const a = await login(stubGoogle(claims({ sub: undefined })));
    expect(a.res.status).toBe(400);
    const b = await login(stubGoogle(claims({ sub: "sub-7", email: undefined })));
    expect(b.res.status).toBe(400);
    expect((await b.res.json()) as unknown).toMatchObject({ error: { code: "oauth_failed" } });
    expect(await userCount("sub-7")).toBe(0);
  });

  it("fails closed, leaving the demo user untouched, when sub collides with the demo user", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const demoBefore = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(DEMO_USER_ID).first();
    // The seeded demo row has google_sub = 'demo'.
    const { res } = await login(stubGoogle(claims({ sub: "demo" })));
    expect(res.status).toBe(400);
    expect((await res.json()) as unknown).toMatchObject({ error: { code: "oauth_failed" } });
    expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined();
    expect(setCookie(res, OAUTH)).toContain("Max-Age=0");
    const demoAfter = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(DEMO_USER_ID).first();
    expect(demoAfter).toEqual(demoBefore);
    expect(await userCount("demo")).toBe(1);
  });
});

describe("POST /api/auth/demo and the demo guard", () => {
  async function demoCookie(app = makeApp()) {
    const res = await call(app, "POST", "/api/auth/demo");
    return { res, cookie: `${SESSION_COOKIE}=${cookieValue(res, SESSION_COOKIE)}` };
  }
  const stubTable: Route[] = [
    ...routes,
    { method: "POST", path: "/api/stub-write", auth: "user", handler: async () => json({ ok: true }, 201) },
    { method: "GET", path: "/api/probe", auth: "user", handler: async () => json({ ok: true }) },
  ];

  it("creates a demo session", async () => {
    const { res, cookie } = await demoCookie();
    expect(res.status).toBe(204);
    expect(setCookie(res, SESSION_COOKIE)).toContain("HttpOnly");
    const me = await call(makeApp(), "GET", "/api/me", { cookie });
    expect(await me.json()).toMatchObject({ id: DEMO_USER_ID, isDemo: true });
  });

  it("deletes an existing session before creating the demo one", async () => {
    const { cookie: old } = await createUser("old@example.com");
    const res = await call(makeApp(), "POST", "/api/auth/demo", { cookie: old });
    expect(res.status).toBe(204);
    const me = await call(makeApp(), "GET", "/api/me", { cookie: old });
    expect(me.status).toBe(401);
  });

  it("blocks demo writes with 403 demo_read_only", async () => {
    const app = makeApp({}, stubTable);
    const { cookie } = await demoCookie(app);
    const res = await call(app, "POST", "/api/stub-write", { cookie, body: {} });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "demo_read_only", message: expect.any(String) } });
  });

  it("allows demo reads", async () => {
    const app = makeApp({}, stubTable);
    const { cookie } = await demoCookie(app);
    expect((await call(app, "GET", "/api/probe", { cookie })).status).toBe(200);
  });

  it("lets a real user write", async () => {
    const app = makeApp({}, stubTable);
    const { cookie } = await createUser("real@example.com");
    expect((await call(app, "POST", "/api/stub-write", { cookie, body: {} })).status).toBe(201);
  });

  it("exempts logout and demo login for demo users", async () => {
    const app = makeApp({}, stubTable);
    const { cookie } = await demoCookie(app);
    expect((await call(app, "POST", "/api/auth/demo", { cookie })).status).toBe(204);
    const { cookie: c2 } = await demoCookie(app);
    expect((await call(app, "POST", "/api/auth/logout", { cookie: c2 })).status).toBe(204);
  });
});
