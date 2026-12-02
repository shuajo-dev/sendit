import { vi } from "vitest";

export type Reply = { status: number; body?: unknown; raw?: string };

/** Stub global fetch with a router keyed by "METHOD /path". Unmatched calls 404. */
export function mockFetch(routes: Record<string, Reply | (() => Reply | Promise<Reply>)>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const url = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    const entry = routes[`${method} ${url}`];
    const reply = entry === undefined
      ? { status: 404, body: { error: { code: "not_found", message: "Not found" } } }
      : typeof entry === "function" ? await entry() : entry;
    const text = reply.raw ?? (reply.body === undefined ? null : JSON.stringify(reply.body));
    const headers = reply.raw === undefined && reply.body !== undefined
      ? { "Content-Type": "application/json" }
      : { "Content-Type": "text/plain" };
    return new Response(reply.status === 204 ? null : text, { status: reply.status, headers });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
