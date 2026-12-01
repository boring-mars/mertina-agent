/** Detect background runs that finished between two polls of the session list. */

import type { Session } from "@/api/types";

/** Session ID → the run it had at the last poll (`null` when idle). */
export type ActiveRuns = ReadonlyMap<string, string | null>;

export function activeRuns(sessions: readonly Session[]): ActiveRuns {
  return new Map(sessions.map((session) => [session.id, session.active_run_id]));
}

/**
 * Sessions whose run ended since `previous`: they had a run then, and now have none or a
 * different one. Sessions that were not loaded before, or are gone now, are left out, so
 * the first poll and deletions never count as new replies.
 */
export function finishedRuns(previous: ActiveRuns, sessions: readonly Session[]): string[] {
  return sessions
    .filter((session) => {
      const before = previous.get(session.id);
      return before !== undefined && before !== null && session.active_run_id !== before;
    })
    .map((session) => session.id);
}
