import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Node 25+ ships its own global localStorage (inert without --localstorage-file),
// which shadows jsdom's. Point the global back at jsdom's real Storage without
// reading Node's getter (reading it prints a --localstorage-file warning).
const jsdomStorage = (globalThis as { jsdom?: { window: Window } }).jsdom?.window.localStorage;
if (jsdomStorage) {
  Object.defineProperty(globalThis, "localStorage", { value: jsdomStorage, configurable: true, writable: true });
}

/** Install a matchMedia stub; jsdom has none. `dark` sets prefers-color-scheme. */
export function stubMatchMedia(dark: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: dark && query.includes("dark"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

beforeEach(() => {
  stubMatchMedia(false);
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    // Some tests make storage throw on purpose.
  }
  delete document.documentElement.dataset.theme;
});
