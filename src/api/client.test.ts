import { afterEach, describe, expect, it, vi } from "vitest";
import { mockFetch } from "../test/fetch";
import { ApiError, api, setOnUnauthenticated } from "./client";

afterEach(() => setOnUnauthenticated(null));

describe("api()", () => {
  it("GETs JSON with no body and no Content-Type", async () => {
    const fetch = mockFetch({ "GET /api/gyms": { status: 200, body: [{ id: "bhive" }] } });
    await expect(api("GET", "/api/gyms")).resolves.toEqual([{ id: "bhive" }]);
    const init = fetch.mock.calls[0]![1]!;
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).has("Content-Type")).toBe(false);
  });

  it("sends a JSON body with Content-Type only when given one", async () => {
    const fetch = mockFetch({ "POST /api/things": { status: 200, body: { ok: true } } });
    await api("POST", "/api/things", { a: 1 });
    const init = fetch.mock.calls[0]![1]!;
    expect(init.body).toBe('{"a":1}');
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });

  it("returns undefined for 204 on a bodyless POST", async () => {
    const fetch = mockFetch({ "POST /api/auth/demo": { status: 204 } });
    await expect(api("POST", "/api/auth/demo")).resolves.toBeUndefined();
    expect(fetch.mock.calls[0]![1]!.body).toBeUndefined();
  });

  it("parses error bodies into ApiError", async () => {
    mockFetch({ "GET /api/x": { status: 403, body: { error: { code: "demo_read_only", message: "Demo is read-only" } } } });
    const err = await api("GET", "/api/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 403, code: "demo_read_only", message: "Demo is read-only" });
  });

  it("gives code 'unknown' for a non-JSON error body", async () => {
    mockFetch({ "GET /api/x": { status: 502, raw: "<html>Bad gateway</html>" } });
    const err = await api("GET", "/api/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 502, code: "unknown" });
  });

  it("on 401 calls onUnauthenticated once and throws", async () => {
    const onUnauth = vi.fn();
    setOnUnauthenticated(onUnauth);
    mockFetch({ "GET /api/me": { status: 401, body: { error: { code: "unauthenticated", message: "Sign in" } } } });
    await expect(api("GET", "/api/me")).rejects.toMatchObject({ status: 401, code: "unauthenticated" });
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });

  it("does not call onUnauthenticated for other errors", async () => {
    const onUnauth = vi.fn();
    setOnUnauthenticated(onUnauth);
    mockFetch({ "GET /api/x": { status: 500, body: { error: { code: "internal", message: "Oops" } } } });
    await api("GET", "/api/x").catch(() => undefined);
    expect(onUnauth).not.toHaveBeenCalled();
  });

  it("turns a network failure into ApiError code 'network'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(api("GET", "/api/me")).rejects.toMatchObject({ status: 0, code: "network" });
  });
});
