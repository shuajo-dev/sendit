import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Me } from "../../shared/types";
import { fakeLogSource } from "../test/fakeLogSource";
import { mockFetch } from "../test/fetch";
import { App } from "./App";

// The Progression chunk fails to load: offline at the gym, or a stale hashed chunk after a deploy.
vi.mock("../screens/Progression/Progression", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

const reload = vi.hoisted(() => ({ fn: () => {} }));
vi.mock("./reload", () => ({ reloadPage: () => reload.fn() }));

const me: Me = { id: "u1", email: "josh@example.com", name: "Josh", isDemo: false };

describe("App: Progression chunk fails to load", () => {
  it("shows Progression's error inside the screen, not a blank app; Try again reloads the page", async () => {
    window.history.replaceState(null, "", "/progression/bhive");
    mockFetch({ "GET /api/me": { status: 200, body: me } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const spy = vi.fn();
    reload.fn = spy;
    render(<App source={fakeLogSource().source} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't load your progression. Check your connection and try again.");
    expect(screen.getByRole("heading", { level: 1, name: "Progression" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/home");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
