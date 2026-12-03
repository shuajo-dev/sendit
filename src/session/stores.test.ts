import { describe, expect, it } from "vitest";
import { deviceStores, memoryStores } from "./stores";

describe("session stores", () => {
  it("device stores persist to localStorage", () => {
    deviceStores.onWall.start("s1", "p1", 1000);
    deviceStores.added.addProject("s1", "p2", 2000);
    expect(JSON.parse(localStorage.getItem("sendit_onwall")!)).toEqual({ p1: { sessionId: "s1", t: 1000 } });
    expect(JSON.parse(localStorage.getItem("sendit_session_projects")!)).toEqual({ s1: { p2: 2000 } });
    deviceStores.onWall.clear("p1");
    deviceStores.added.forgetSession("s1");
  });

  it("memory stores behave the same but never touch localStorage", () => {
    const { onWall, added } = memoryStores();
    onWall.start("s1", "p1", 1000);
    expect(onWall.get("s1", "p1")).toBe(1000);
    expect(onWall.get("other", "p1")).toBeNull(); // another session's entry is stale and cleared
    expect(onWall.get("s1", "p1")).toBeNull();
    added.addProject("s1", "p2", 2000);
    expect(added.addedProjects("s1")).toEqual({ p2: 2000 });
    added.forgetSession("s1");
    expect(added.addedProjects("s1")).toEqual({});
    expect(localStorage.length).toBe(0);
  });

  it("each memory store is its own: a new one starts empty", () => {
    const a = memoryStores();
    a.onWall.start("s1", "p1", 1000);
    a.added.addProject("s1", "p2", 2000);
    const b = memoryStores();
    expect(b.onWall.get("s1", "p1")).toBeNull();
    expect(b.added.addedProjects("s1")).toEqual({});
  });
});
