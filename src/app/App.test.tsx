import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Me } from "../../shared/types";
import { fakeLogSource } from "../test/fakeLogSource";
import { mockFetch } from "../test/fetch";
import { App } from "./App";

const me: Me = { id: "u1", email: "josh@example.com", name: "Josh", isDemo: false };
const unauth = { status: 401, body: { error: { code: "unauthenticated", message: "Sign in" } } };
const at = (path: string) => window.history.replaceState(null, "", path);

describe("App boot", () => {
  it("shows a quiet loading state, not Landing, while /api/me is pending", () => {
    mockFetch({ "GET /api/me": () => new Promise(() => undefined) });
    render(<App />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
    expect(screen.queryByRole("heading", { name: "SendIt" })).toBeNull();
  });

  it("401 at / shows Landing", async () => {
    mockFetch({ "GET /api/me": unauth });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "SendIt" })).toBeTruthy();
    expect(window.location.pathname).toBe("/");
  });

  it("200 at / navigates to /home", async () => {
    mockFetch({ "GET /api/me": { status: 200, body: me } });
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe("/home"));
    expect(await screen.findByText(/Josh/)).toBeTruthy();
  });

  it.each(["/home", "/session/abc", "/practice", "/progression/bhive"])("401 at %s shows Landing at /", async (path) => {
    at(path);
    mockFetch({ "GET /api/me": unauth });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "SendIt" })).toBeTruthy();
    expect(window.location.pathname).toBe("/");
  });

  it("/invite-only renders without auth and stays put", async () => {
    at("/invite-only");
    mockFetch({ "GET /api/me": unauth });
    render(<App />);
    expect(await screen.findByText("Sign-in is invite-only. You can still try the demo.")).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe("/invite-only"));
  });

  it.each([
    ["a 500", () => ({ status: 500, body: { error: { code: "internal", message: "Boom" } } })],
    ["a non-JSON 502", () => ({ status: 502, raw: "<html>Bad gateway</html>" })],
  ])("%s from /api/me shows a retry state, not Landing; Try again recovers", async (_, failure) => {
    at("/home");
    let healthy = false;
    mockFetch({ "GET /api/me": () => (healthy ? { status: 200, body: me } : failure()) });
    render(<App />);
    expect(await screen.findByText("Couldn't reach SendIt.")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "SendIt" })).toBeNull();
    expect(window.location.pathname).toBe("/home");

    healthy = true;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Josh/)).toBeTruthy();
    expect(window.location.pathname).toBe("/home");
  });

  it("a network drop on /api/me shows the retry state", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "SendIt" })).toBeNull();
  });
});

describe("App auth flow", () => {
  it("demo POST succeeds but /api/me fails: shows the error and stays on /", async () => {
    let posted = false;
    mockFetch({
      "GET /api/me": () => (posted ? { status: 500, body: { error: { code: "internal", message: "Boom" } } } : unauth),
      "POST /api/auth/demo": () => { posted = true; return { status: 204 }; },
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/demo didn't start/i);
    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("heading", { level: 1, name: "SendIt" })).toBeTruthy();
  });

  it("demo sign-in from Landing lands on Home with the sample-data note", async () => {
    let signedIn = false;
    mockFetch({
      "GET /api/me": () => (signedIn ? { status: 200, body: { ...me, name: "Demo", isDemo: true } } : unauth),
      "POST /api/auth/demo": () => { signedIn = true; return { status: 204 }; },
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Try the demo" }));
    expect(await screen.findByText(/Sample data/)).toBeTruthy();
    expect(window.location.pathname).toBe("/home");
  });

  it("sign out returns to Landing", async () => {
    at("/home");
    mockFetch({ "GET /api/me": { status: 200, body: me }, "POST /api/auth/logout": { status: 204 } });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { level: 1, name: "SendIt" })).toBeTruthy();
    expect(window.location.pathname).toBe("/");
  });

  it("a 401 from any call while signed in returns to Landing", async () => {
    at("/home");
    let expired = false;
    mockFetch({
      "GET /api/me": () => (expired ? unauth : { status: 200, body: me }),
      "POST /api/auth/logout": () => { expired = true; return unauth; },
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { level: 1, name: "SendIt" })).toBeTruthy();
    expect(window.location.pathname).toBe("/");
  });
});

describe("App screens", () => {
  it("/session/:id renders the live session from the log source", async () => {
    at("/session/s1");
    mockFetch({ "GET /api/me": { status: 200, body: me } });
    const fake = fakeLogSource({
      detail: { session: { id: "s1", gymId: "bhive", startedAt: Date.now() - 60_000, endedAt: null }, problems: [], attempts: [] },
    });
    render(<App source={fake.source} />);
    expect(await screen.findByRole("heading", { level: 1, name: "BHive" })).toBeTruthy();
    expect(fake.source.getSession).toHaveBeenCalledWith("s1");
  });

  it("/practice runs a practice session at the gym in the query, reading the gyms from the log source", async () => {
    at("/practice?gym=boulderworld");
    mockFetch({ "GET /api/me": { status: 200, body: me } });
    const fake = fakeLogSource();
    render(<App source={fake.source} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Boulderworld" })).toBeTruthy();
    expect(screen.getByText("Practice mode. Nothing is saved.")).toBeTruthy();
    expect(fake.source.gyms).toHaveBeenCalledTimes(1);
    expect(fake.source.startSession).not.toHaveBeenCalled();
    expect(fake.source.getSession).not.toHaveBeenCalled();
  });

  it("demo: Try logging a session opens practice; leaving and coming back starts empty", async () => {
    at("/home");
    const fetch = mockFetch({ "GET /api/me": { status: 200, body: { ...me, name: "Demo", isDemo: true } } });
    const fake = fakeLogSource();
    const user = userEvent.setup();
    render(<App source={fake.source} />);

    await user.click(await screen.findByRole("radio", { name: /Goodclimbs/ }));
    await user.click(screen.getByRole("button", { name: "Try logging a session" }));
    expect(window.location.pathname + window.location.search).toBe("/practice?gym=goodclimbs");
    expect(await screen.findByRole("heading", { level: 1, name: "Goodclimbs" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "New problem" }));
    const sheet = await screen.findByRole("dialog", { name: "New problem" });
    await user.click(within(sheet).getByRole("button", { name: "V2" }));
    await user.click(within(sheet).getByRole("button", { name: /^Add/ }));
    expect(await screen.findByRole("article", { name: /V2/ })).toBeTruthy();

    // Leave by the back chevron, then come back.
    await user.click(screen.getByRole("link", { name: "Home" }));
    await user.click(await screen.findByRole("radio", { name: /Goodclimbs/ }));
    await user.click(screen.getByRole("button", { name: "Try logging a session" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Goodclimbs" })).toBeTruthy();
    expect(screen.getByText("No problems yet. Add the first one below.")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();

    // Nothing reached the API but the sign-in check: no session was started or written.
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["/api/me"]);
    expect(fake.source.startSession).not.toHaveBeenCalled();
    expect(fake.source.addProblem).not.toHaveBeenCalled();
  });

  it("/home renders Home with the gym picker", async () => {
    at("/home");
    mockFetch({ "GET /api/me": { status: 200, body: me } });
    const fake = fakeLogSource();
    render(<App source={fake.source} />);
    expect(await screen.findByRole("radiogroup", { name: "Gym" })).toBeTruthy();
  });

  it("a confirmed sign-in resumes the paused write queue", async () => {
    at("/home");
    mockFetch({ "GET /api/me": { status: 200, body: me } });
    const fake = fakeLogSource();
    const kick = vi.fn();
    render(<App source={{ ...fake.source, kick }} />);
    await screen.findByRole("radiogroup", { name: "Gym" });
    expect(kick).toHaveBeenCalled();
  });

  it("/progression/:gym renders Progression for the demo account, reading through the log source", async () => {
    at("/progression/goodclimbs");
    mockFetch({ "GET /api/me": { status: 200, body: { ...me, isDemo: true } } });
    const fake = fakeLogSource();
    render(<App source={fake.source} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Progression" })).toBeTruthy();
    expect(await screen.findByText("No sessions at this gym yet.")).toBeTruthy();
    expect(fake.source.progression).toHaveBeenCalledWith("goodclimbs");
  });
});
