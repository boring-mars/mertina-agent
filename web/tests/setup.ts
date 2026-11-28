import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

/** Width the fake `matchMedia` reports; tests that need a phone set it lower. */
export const viewport = { width: 1280, dark: false };

function matches(query: string): boolean {
  const max = /max-width:\s*(\d+)px/.exec(query);
  if (max?.[1] !== undefined) {
    return viewport.width <= Number(max[1]);
  }
  if (query.includes("prefers-color-scheme: dark")) {
    return viewport.dark;
  }
  return false;
}

// jsdom has no matchMedia.
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: (query: string) => ({
    get matches() {
      return matches(query);
    },
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

beforeEach(() => {
  viewport.width = 1280;
  viewport.dark = false;
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

// Vitest globals are off, so Testing Library cannot register its own cleanup.
afterEach(() => {
  cleanup();
});
