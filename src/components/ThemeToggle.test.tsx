import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { THEME_KEY } from "../app/theme";
import { ThemeToggle } from "./ThemeToggle";

it("flips <html data-theme> between chalk and night and persists it", async () => {
  document.documentElement.dataset.theme = "chalk";
  render(<ThemeToggle />);

  await userEvent.click(screen.getByRole("button", { name: "Switch to Night wall" }));
  expect(document.documentElement.dataset.theme).toBe("night");
  expect(localStorage.getItem(THEME_KEY)).toBe("night");

  await userEvent.click(screen.getByRole("button", { name: "Switch to Chalk wall" }));
  expect(document.documentElement.dataset.theme).toBe("chalk");
  expect(localStorage.getItem(THEME_KEY)).toBe("chalk");
});

it("works when localStorage is unavailable", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  document.documentElement.dataset.theme = "night";
  render(<ThemeToggle />);
  await userEvent.click(screen.getByRole("button", { name: "Switch to Chalk wall" }));
  expect(document.documentElement.dataset.theme).toBe("chalk");
});
