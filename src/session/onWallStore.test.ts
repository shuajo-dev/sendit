import { describe, expect, it, vi } from "vitest";
import { cardState } from "./derive";

const problem = { id: "p1", gymId: "bhive", gradeId: "bhive-blue", label: null, createdAt: 0 };

describe("onWallStore", () => {
  it("survives a reload: a fresh module instance reads the same storage", async () => {
    vi.resetModules();
    const first = await import("./onWallStore");
    first.start("p1", 1000);
    expect(localStorage.getItem("sendit_onwall")).not.toBeNull();

    vi.resetModules();
    const reloaded = await import("./onWallStore");
    expect(reloaded.get("p1")).toBe(1000);
    // The card timer is computed from the wall clock, not from ticks counted before the reload.
    expect(cardState(problem, [], { onWallSince: reloaded.get("p1"), now: 25_000, createdThisSession: true }).timerMs).toBe(24_000);
  });

  it("clear removes only that problem", async () => {
    const s = await import("./onWallStore");
    s.start("p1", 1000);
    s.start("p2", 2000);
    s.clear("p1");
    expect(s.get("p1")).toBeNull();
    expect(s.get("p2")).toBe(2000);
  });

  it("works in memory when localStorage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("denied"); });
    vi.resetModules();
    const s = await import("./onWallStore");
    s.start("p9", 5000);
    expect(s.get("p9")).toBe(5000);
  });
});
