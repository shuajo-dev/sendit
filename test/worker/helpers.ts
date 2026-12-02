import { env } from "cloudflare:workers";
import { createApp } from "../../worker/app";
import type { AppDeps, Route } from "../../worker/http";
import { routes } from "../../worker/routes";

export type App = ReturnType<typeof createApp>;

export function makeApp(overrides: Partial<AppDeps> = {}, table: Route[] = routes): App {
  return createApp({ now: () => 1_700_000_000_000, google: () => undefined, ...overrides }, table);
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
