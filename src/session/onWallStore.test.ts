import { describe, expect, it, vi } from "vitest";
import { cardState } from "./derive";

const problem = { id: "p1", gymId: "bhive", gradeId: "bhive-blue", label: null, createdAt: 0 };

describe("onWallStore", () => {
  it("survives a reload: a fresh module instance reads the same storage", async () => {
    vi.resetModules();
    const first = await import("./onWallStore");
    first.start("s1", "p1", 1000);
    expect(localStorage.getItem("sendit_onwall")).not.toBeNull();

    vi.resetModules();
    const reloaded = await import("./onWallStore");
    expect(reloaded.get("s1", "p1")).toBe(1000);
    // The card timer is computed from the wall clock, not from ticks counted before the reload.
    expect(cardState(problem, [], { onWallSince: reloaded.get("s1", "p1"), now: 25_000, createdThisSession: true }).timerMs).toBe(24_000);
  });

  it("ignores and clears an entry left by another session", async () => {
    const s = await import("./onWallStore");
    s.start("old-session", "p1", 1000);
    expect(s.get("new-session", "p1")).toBeNull();
    // Cleared, so it cannot come back even for the session that wrote it.
    expect(s.get("old-session", "p1")).toBeNull();
    expect(JSON.parse(localStorage.getItem("sendit_onwall")!)).toEqual({});
  });

  it("treats an old-format entry (a bare number) as stale", async () => {
    localStorage.setItem("sendit_onwall", JSON.stringify({ p1: 1000 }));
    vi.resetModules();
    const s = await import("./onWallStore");
    expect(s.get("s1", "p1")).toBeNull();
    expect(JSON.parse(localStorage.getItem("sendit_onwall")!)).toEqual({});
  });

  it("clear removes only that problem", async () => {
    const s = await import("./onWallStore");
    s.start("s1", "p1", 1000);
    s.start("s1", "p2", 2000);
    s.clear("p1");
    expect(s.get("s1", "p1")).toBeNull();
    expect(s.get("s1", "p2")).toBe(2000);
  });

  it("works in memory when localStorage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("denied"); });
    vi.resetModules();
    const s = await import("./onWallStore");
    s.start("s1", "p9", 5000);
    expect(s.get("s1", "p9")).toBe(5000);
  });
});
