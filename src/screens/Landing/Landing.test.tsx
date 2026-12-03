import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { mockFetch } from "../../test/fetch";
import { Landing } from "./Landing";

const LEDE = "Log each attempt at the wall. Track sends and flashes by grade at every gym you climb.";
const FINE = "Sign-in is invite-only. The demo runs on sample data.";

describe("Landing", () => {
  it("shows the wordmark, fixed lede and fine print", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { level: 1, name: "SendIt" })).toBeTruthy();
    expect(screen.getByText(LEDE)).toBeTruthy();
    expect(screen.getByText(FINE)).toBeTruthy();
  });

  it("credits Josh with a link to shuajo.dev", () => {
    render(<Landing />);
    expect(screen.getByRole("contentinfo").textContent).toBe("Made with ♥ by Josh · shuajo.dev");
    expect(screen.getByRole("link", { name: "shuajo.dev" }).getAttribute("href")).toBe("https://shuajo.dev");
  });

  it("'Sign in with Google' is a plain link to /api/auth/google", () => {
    render(<Landing />);
    const link = screen.getByRole("link", { name: "Sign in with Google" });
    expect(link.getAttribute("href")).toBe("/api/auth/google");
  });

  it("'Try the demo' posts /api/auth/demo, signs in, then navigates to /home", async () => {
    const fetch = mockFetch({ "POST /api/auth/demo": { status: 204 } });
    const onSignedIn = vi.fn(async () => {
      expect(window.location.pathname).toBe("/");
    });
    render(<Landing onSignedIn={onSignedIn} />);
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe("/api/auth/demo");
    expect(fetch.mock.calls[0]![1]!.method).toBe("POST");
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe("/home");
  });

  it("shows an error and stays put when the demo fails", async () => {
    mockFetch({ "POST /api/auth/demo": { status: 500, body: { error: { code: "internal", message: "x" } } } });
    render(<Landing />);
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/demo didn't start/i);
    expect(window.location.pathname).toBe("/");
  });

  it("shows the error and stays put when loading the demo user fails after sign-in", async () => {
    mockFetch({ "POST /api/auth/demo": { status: 204 } });
    const onSignedIn = vi.fn(async () => {
      throw new Error("me failed");
    });
    render(<Landing onSignedIn={onSignedIn} />);
    await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/demo didn't start/i);
    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("button", { name: "Try the demo" })).toHaveProperty("disabled", false);
  });

  it("has no site address in the top bar", () => {
    render(<Landing />);
    expect(screen.queryByText("sendit.shuajo.dev")).toBeNull();
  });

  it("has a theme toggle", () => {
    render(<Landing />);
    expect(screen.getByRole("button", { name: /Switch to (Night|Chalk) wall/ })).toBeTruthy();
  });

  it("product copy has no em dashes", () => {
    const { container } = render(<Landing />);
    expect(container.textContent).not.toContain("—");
  });
});
