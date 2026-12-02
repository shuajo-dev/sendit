import { useSyncExternalStore } from "react";

export type Theme = "chalk" | "night";
export const THEME_KEY = "sendit_theme";

const isTheme = (v: unknown): v is Theme => v === "chalk" || v === "night";

function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isTheme(v) ? v : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "chalk";
  } catch {
    return "chalk";
  }
}

/** The stored choice, else the system preference. Never throws. */
export function getTheme(): Theme {
  return storedTheme() ?? systemTheme();
}

const listeners = new Set<() => void>();

function apply(t: Theme): void {
  document.documentElement.dataset.theme = t;
  listeners.forEach((l) => l());
}

/** Apply a theme and remember it on this device (best effort). */
export function setTheme(t: Theme): void {
  apply(t);
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    // Storage unavailable (private mode, blocked): the theme still applies for this visit.
  }
}

/**
 * Ensure <html> carries a theme (index.html normally sets it before paint) and
 * follow system changes until the user picks one. Returns an unsubscribe.
 */
export function initTheme(): () => void {
  if (!isTheme(document.documentElement.dataset.theme)) apply(getTheme());
  let mq: MediaQueryList;
  try {
    mq = window.matchMedia("(prefers-color-scheme: dark)");
  } catch {
    return () => undefined;
  }
  const onChange = () => {
    if (storedTheme() === null) apply(systemTheme());
  };
  mq.addEventListener?.("change", onChange);
  return () => mq.removeEventListener?.("change", onChange);
}

function current(): Theme {
  const t = document.documentElement.dataset.theme;
  return isTheme(t) ? t : getTheme();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => "chalk");
}

export const THEME_NAMES: Record<Theme, string> = { chalk: "Chalk wall", night: "Night wall" };
