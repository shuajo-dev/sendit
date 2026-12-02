import { describe, expect, it, vi } from "vitest";
import { stubMatchMedia } from "../test/setup";
import { THEME_KEY, getTheme, setTheme } from "./theme";

describe("getTheme", () => {
  it("returns the stored theme", () => {
    localStorage.setItem(THEME_KEY, "night");
    expect(getTheme()).toBe("night");
  });

  it("ignores an unknown stored value and follows the system", () => {
    localStorage.setItem(THEME_KEY, "sepia");
    stubMatchMedia(true);
    expect(getTheme()).toBe("night");
  });

  it("falls back to prefers-color-scheme when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    stubMatchMedia(true);
    expect(getTheme()).toBe("night");
    stubMatchMedia(false);
    expect(getTheme()).toBe("chalk");
  });
});

describe("setTheme", () => {
  it("sets data-theme on <html> and persists it", () => {
    setTheme("night");
    expect(document.documentElement.dataset.theme).toBe("night");
    expect(localStorage.getItem(THEME_KEY)).toBe("night");
  });

  it("still applies the theme when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => setTheme("night")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("night");
  });
});
