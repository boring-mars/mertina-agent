/**
 * Display state of the runs this page follows, kept in a Zustand store.
 *
 * Only the run manager writes here, and only through the reducer: components read the
 * result and never assemble events themselves.
 */

import { createStore, type StoreApi } from "zustand/vanilla";

import type { JsonRecord } from "@/api/decode";

import type { ConnectionState, FollowResult } from "./controller";
import type { RunState } from "./reducer";

/** One received event, for the inspector's event stream. */
export interface EventLogEntry {
  readonly eventId: number;
  readonly type: string;
  readonly data: JsonRecord;
  /** Client time (ms) the event arrived. */
  readonly at: number;
}

export interface LiveRun {
  readonly state: RunState;
  /** The message this page sent; `null` for a run it reattached to after a reload. */
  readonly userMessage: string | null;
  /** Client time (ms) this page started following the run. */
  readonly startedAt: number;
  /** Client time (ms) of the terminal event or snapshot. */
  readonly endedAt: number | null;
  readonly connection: ConnectionState | "ended";
  readonly events: readonly EventLogEntry[];
  /** The event buffer overflowed at least once and the view was rebuilt from a snapshot. */
  readonly resynced: boolean;
  /** Set once following stopped; `expired` means the Gateway no longer knows the run. */
  readonly outcome: FollowResult | null;
  /**
   * Set once the session's messages were reloaded after the run ended. From then on the
   * history shows the turn, and the live view of the run is no longer needed.
   */
  readonly archived: boolean;
}

/**
 * A turn that ended badly and still needs the user: shown under the history until it is
 * resent, edited, checked or replaced by the next message.
 *
 * - `unsent`: nothing was written (`run_failed`, `history_conflict`, or a receipt check
 *   that found no commit). The message can be sent again.
 * - `failed_saved`: the turn was saved, but the model failed (`model_failed`); the
 *   history holds an explanation. The message can be sent again.
 * - `unconfirmed`: the database did not confirm the commit (`reconciliation_required`).
 *   Resending could duplicate the turn, so the user checks the receipt first.
 */
export interface PendingTurn {
  readonly kind: "unsent" | "failed_saved" | "unconfirmed";
  readonly runId: string;
  /** The message, when this page sent it; `null` after a reload. */
  readonly text: string | null;
  readonly error: string | null;
}

export interface RunsState {
  readonly runs: Readonly<Record<string, LiveRun>>;
  /** The run most recently started or attached in each session. */
  readonly latestBySession: Readonly<Record<string, string>>;
  /** At most one message per session waits for the current run to end. */
  readonly queued: Readonly<Record<string, string>>;
  /** Text handed back to a session's composer, for example a message that was not sent. */
  readonly returned: Readonly<Record<string, string>>;
  readonly pending: Readonly<Record<string, PendingTurn>>;
}

/** The event log keeps the most recent entries only. */
export const MAX_EVENT_LOG = 500;

export type RunsStore = StoreApi<RunsState>;

export function createRunsStore(): RunsStore {
  return createStore<RunsState>(() => ({
    runs: {},
    latestBySession: {},
    queued: {},
    returned: {},
    pending: {},
  }));
}

export function updateRun(store: RunsStore, runId: string, update: (run: LiveRun) => LiveRun) {
  store.setState((current) => {
    const run = current.runs[runId];
    return run === undefined ? current : { runs: { ...current.runs, [runId]: update(run) } };
  });
}

export function appendEvent(run: LiveRun, entry: EventLogEntry): readonly EventLogEntry[] {
  const events = [...run.events, entry];
  return events.length > MAX_EVENT_LOG ? events.slice(-MAX_EVENT_LOG) : events;
}

function without(record: Readonly<Record<string, string>>, key: string) {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

export function setQueued(store: RunsStore, sessionId: string, text: string | null): void {
  store.setState((current) => ({
    queued:
      text === null ? without(current.queued, sessionId) : { ...current.queued, [sessionId]: text },
  }));
}

export function setReturned(store: RunsStore, sessionId: string, text: string | null): void {
  store.setState((current) => ({
    returned:
      text === null
        ? without(current.returned, sessionId)
        : { ...current.returned, [sessionId]: text },
  }));
}

export function setPending(store: RunsStore, sessionId: string, turn: PendingTurn | null): void {
  store.setState((current) => {
    if (turn !== null) {
      return { pending: { ...current.pending, [sessionId]: turn } };
    }
    const { [sessionId]: _removed, ...rest } = current.pending;
    return { pending: rest };
  });
}
