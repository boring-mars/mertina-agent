/**
 * Client-side routes on the History API. The Gateway answers every unknown non-API path
 * with `index.html`, so these URLs survive a reload.
 */

import { useSyncExternalStore } from "react";

export type Route =
  | { readonly name: "home" }
  | { readonly name: "session"; readonly sessionId: string }
  | { readonly name: "notFound" };

const SESSION_PATH = /^\/sessions\/([0-9a-f]{32})\/?$/;
const NAVIGATE = "mertina:navigate";

export function parseRoute(path: string): Route {
  if (path === "/" || path === "") {
    return { name: "home" };
  }
  const match = SESSION_PATH.exec(path);
  return match?.[1] === undefined ? { name: "notFound" } : { name: "session", sessionId: match[1] };
}

export function sessionPath(sessionId: string): string {
  return `/sessions/${sessionId}`;
}

export function navigate(path: string, options: { readonly replace?: boolean } = {}): void {
  if (window.location.pathname === path) {
    return;
  }
  if (options.replace === true) {
    window.history.replaceState(null, "", path);
  } else {
    window.history.pushState(null, "", path);
  }
  window.dispatchEvent(new Event(NAVIGATE));
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("popstate", listener);
  window.addEventListener(NAVIGATE, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(NAVIGATE, listener);
  };
}

function currentPath(): string {
  return window.location.pathname;
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, currentPath));
}
