import { useSyncExternalStore } from "react";

/** Below this width the sidebar overlays the page instead of sitting beside it. */
export const NARROW_QUERY = "(max-width: 860px)";

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => {
        media.removeEventListener("change", listener);
      };
    },
    () => window.matchMedia(query).matches,
  );
}
