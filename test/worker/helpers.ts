import { env } from "cloudflare:workers";
import { createApp } from "../../worker/app";
import type { AppDeps, Route } from "../../worker/http";
import { createAuthSession } from "../../worker/auth/session";
import { routes } from "../../worker/routes";
import { SESSION_COOKIE } from "../../shared/constants";

export type App = ReturnType<typeof createApp>;

export function makeApp(overrides: Partial<AppDeps> = {}, table: Route[] = routes): App {
  const noGoogle = (): never => {
    throw new Error("Google client not stubbed in this test");
  };
  return createApp({ now: () => 1_700_000_000_000, google: noGoogle, ...overrides }, table);
}

export interface CallOpts {
  body?: unknown;
  cookie?: string;
  origin?: string;
}

export function call(app: App, method: string, path: string, opts: CallOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { Origin: opts.origin ?? "http://localhost" };
  if (opts.cookie) headers.Cookie = opts.cookie;
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  return app.fetch(new Request(`http://localhost${path}`, { method, headers, body }), env);
}

/** Inserts a user plus a live auth session; returns a Cookie header value for `call`. */
export async function createUser(
  email: string,
  now = 1_700_000_000_000,
): Promise<{ id: string; cookie: string }> {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO users (id, google_sub, email, name, is_demo, created_at) VALUES (?, ?, ?, ?, 0, ?)",
  )
    .bind(id, crypto.randomUUID(), email, "Test Climber", now)
    .run();
  const { token } = await createAuthSession(env.DB, id, now);
  return { id, cookie: `${SESSION_COOKIE}=${token}` };
}
