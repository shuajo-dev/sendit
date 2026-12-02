import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import { HttpError, json } from "../../worker/http";
import type { Route } from "../../worker/http";
import { call, makeApp } from "./helpers";

const table: Route[] = [
  { method: "GET", path: "/api/things/open", auth: "public", handler: async () => json({ which: "open" }) },
  { method: "GET", path: "/api/things/:id", auth: "public", handler: async (_r, ctx) => json({ id: ctx.params.id }) },
  { method: "POST", path: "/api/things", auth: "public", handler: async () => json({ ok: true }, 201) },
  { method: "GET", path: "/api/bad", auth: "public", handler: async () => { throw new HttpError(400, "invalid_body", "name is required"); } },
  { method: "GET", path: "/api/boom", auth: "public", handler: async () => { throw new Error("secret db password"); } },
  { method: "GET", path: "/api/private", auth: "user", handler: async () => json({ ok: true }) },
];
const app = makeApp({}, table);

afterEach(() => vi.restoreAllMocks());

describe("router", () => {
  it("returns a structured 404 for unknown paths", async () => {
    const res = await call(app, "GET", "/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found" } });
  });

  it("passes path params to the handler", async () => {
    const res = await call(app, "GET", "/api/things/abc");
    expect(await res.json()).toEqual({ id: "abc" });
  });

  it("matches first in table order", async () => {
    const res = await call(app, "GET", "/api/things/open");
    expect(await res.json()).toEqual({ which: "open" });
  });

  it("returns 405 for a known path with the wrong method", async () => {
    const res = await call(app, "DELETE", "/api/things");
    expect(res.status).toBe(405);
    expect(((await res.json()) as any).error.code).toBe("method_not_allowed");
  });

  it("serves the real health route", async () => {
    const res = await call(makeApp(), "GET", "/api/health");
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("error boundary", () => {
  it("renders HttpError in the standard shape", async () => {
    const res = await call(app, "GET", "/api/bad");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "invalid_body", message: "name is required" } });
  });

  it("hides internals of unexpected errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call(app, "GET", "/api/boom");
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: { code: "internal", message: "Something went wrong" } });
    expect(text).not.toContain("secret");
    expect(spy).toHaveBeenCalled();
  });
});

describe("request checks", () => {
  it("rejects a POST from a foreign origin", async () => {
    const res = await call(app, "POST", "/api/things", { body: {}, origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("bad_origin");
  });

  it("rejects a POST with no Origin header", async () => {
    const req = new Request("http://localhost/api/things", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const res = await app.fetch(req, env);
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("bad_origin");
  });

  it("allows a GET with a foreign origin", async () => {
    const res = await call(app, "GET", "/api/things/abc", { origin: "https://evil.example" });
    expect(res.status).toBe(200);
  });

  it("rejects a body that is not JSON", async () => {
    const req = new Request("http://localhost/api/things", {
      method: "POST",
      headers: { Origin: "http://localhost", "Content-Type": "text/plain" },
      body: "hi",
    });
    const res = await app.fetch(req, env);
    expect(res.status).toBe(415);
    expect(((await res.json()) as any).error.code).toBe("unsupported_media_type");
  });

  it("accepts JSON with a charset and a bodyless POST", async () => {
    const withCharset = new Request("http://localhost/api/things", {
      method: "POST",
      headers: { Origin: "http://localhost", "Content-Type": "application/json; charset=utf-8" },
      body: "{}",
    });
    expect((await app.fetch(withCharset, env)).status).toBe(201);
    expect((await call(app, "POST", "/api/things")).status).toBe(201);
  });

  it("treats Content-Length: 0 without a content type as bodyless", async () => {
    const req = new Request("http://localhost/api/things", {
      method: "POST",
      headers: { Origin: "http://localhost", "Content-Length": "0" },
    });
    expect((await app.fetch(req, env)).status).toBe(201);
  });

  it("checks origin before reporting 405", async () => {
    const res = await call(app, "DELETE", "/api/things", { origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });

  it("requires a user on auth: user routes", async () => {
    const res = await call(app, "GET", "/api/private");
    expect(res.status).toBe(401);
    expect(((await res.json()) as any).error.code).toBe("unauthenticated");
  });
});
