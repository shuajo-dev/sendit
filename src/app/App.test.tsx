import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Me } from "../../shared/types";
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

  it.each(["/home", "/session/abc", "/progression/bhive"])("401 at %s shows Landing at /", async (path) => {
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

  it("/practice renders without auth and stays put", async () => {
    at("/practice");
    mockFetch({ "GET /api/me": unauth });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Practice session" })).toBeTruthy();
    expect(window.location.pathname).toBe("/practice");
  });
});

describe("App auth flow", () => {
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
