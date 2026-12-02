import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { mockFetch } from "../../test/fetch";
import { InviteOnly } from "./InviteOnly";

it("shows the fixed copy and a 'Try the demo' button", () => {
  const { container } = render(<InviteOnly />);
  expect(screen.getByText("Sign-in is invite-only. You can still try the demo.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try the demo" })).toBeTruthy();
  expect(container.textContent).not.toContain("—");
});

it("'Try the demo' posts /api/auth/demo then navigates to /home", async () => {
  window.history.replaceState(null, "", "/invite-only");
  const fetch = mockFetch({ "POST /api/auth/demo": { status: 204 } });
  render(<InviteOnly />);
  await userEvent.click(screen.getByRole("button", { name: "Try the demo" }));
  expect(fetch.mock.calls[0]![0]).toBe("/api/auth/demo");
  expect(window.location.pathname).toBe("/home");
});
