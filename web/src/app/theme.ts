/**
 * Light and dark themes. Without a stored choice the system setting decides; choosing a
 * theme sets `data-theme` on <html>, which the tokens in `index.css` follow.
 */

import { useCallback, useSyncExternalStore } from "react";

import { readPreference, writePreference } from "./storage";

export type Theme = "light" | "dark";

const KEY = "theme";
const listeners = new Set<() => void>();

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function storedTheme(): Theme | null {
  const value = readPreference(KEY);
  return value === "light" || value === "dark" ? value : null;
}

/** Apply the stored choice before the first render, so the page does not flash. */
export function applyStoredTheme(): void {
  const theme = storedTheme();
  if (theme !== null) {
    document.documentElement.dataset.theme = theme;
  }
}

export function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme;
  return chosen === "light" || chosen === "dark" ? chosen : systemTheme();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", listener);
  };
}

export function useTheme(): { theme: Theme; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, currentTheme);
  const toggle = useCallback(() => {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    writePreference(KEY, next);
    for (const listener of listeners) {
      listener();
    }
  }, []);
  return { theme, toggle };
}
