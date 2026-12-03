import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isProtected, navigate, parseRoute, useRoute } from "./router";

describe("parseRoute", () => {
  it.each([
    ["/", { name: "landing" }],
    ["/invite-only", { name: "inviteOnly" }],
    ["/home", { name: "home" }],
    ["/home/", { name: "home" }],
    ["/session/abc-123", { name: "session", id: "abc-123" }],
    ["/practice", { name: "session", id: "practice", practice: true }],
    ["/progression", { name: "progression" }],
    ["/progression/bhive", { name: "progression", gymId: "bhive" }],
    ["/nowhere", { name: "landing" }],
  ])("%s", (path, route) => {
    expect(parseRoute(path)).toEqual(route);
  });

  it("decodes path segments", () => {
    expect(parseRoute("/session/a%20b")).toEqual({ name: "session", id: "a b" });
  });
});

describe("isProtected", () => {
  it("guards home, sessions, practice and progression but not invite-only", () => {
    expect(isProtected(parseRoute("/home"))).toBe(true);
    expect(isProtected(parseRoute("/session/x"))).toBe(true);
    expect(isProtected(parseRoute("/progression/bhive"))).toBe(true);
    // Practice reads the gyms from the API, which needs a signed-in user.
    expect(isProtected(parseRoute("/practice"))).toBe(true);
    expect(isProtected(parseRoute("/invite-only"))).toBe(false);
    expect(isProtected(parseRoute("/"))).toBe(false);
  });
});

describe("navigate + useRoute", () => {
  it("pushes history and re-renders subscribers", () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current).toEqual({ name: "landing" });
    act(() => navigate("/home"));
    expect(window.location.pathname).toBe("/home");
    expect(result.current).toEqual({ name: "home" });
    act(() => window.history.back());
  });

  it("replace does not add a history entry", () => {
    const before = window.history.length;
    act(() => navigate("/home", { replace: true }));
    expect(window.history.length).toBe(before);
    expect(window.location.pathname).toBe("/home");
  });
});
