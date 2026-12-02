import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Me } from "../../../shared/types";
import { mockFetch } from "../../test/fetch";
import { Home } from "./Home";

const me: Me = { id: "u1", email: "josh@example.com", name: "Josh", isDemo: false };

it("shows the user's name and a theme toggle, without a sample-data note", () => {
  render(<Home me={me} />);
  expect(screen.getByText(/Josh/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Switch to (Night|Chalk) wall/ })).toBeTruthy();
  expect(screen.queryByText(/Sample data/)).toBeNull();
});

it("labels demo data as sample data", () => {
  render(<Home me={{ ...me, name: "Demo", isDemo: true }} />);
  expect(screen.getByText(/Sample data/)).toBeTruthy();
});

it("'Sign out' posts logout, clears the user, then navigates to /", async () => {
  window.history.replaceState(null, "", "/home");
  const fetch = mockFetch({ "POST /api/auth/logout": { status: 204 } });
  const onSignedOut = vi.fn();
  render(<Home me={me} onSignedOut={onSignedOut} />);
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(fetch.mock.calls[0]![0]).toBe("/api/auth/logout");
  expect(fetch.mock.calls[0]![1]!.method).toBe("POST");
  expect(onSignedOut).toHaveBeenCalledTimes(1);
  expect(window.location.pathname).toBe("/");
});
