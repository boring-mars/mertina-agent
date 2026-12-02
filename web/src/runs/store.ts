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
  /** Set once following stopped; `expired` means the Gateway no longer knows the run. */
  readonly outcome: FollowResult | null;
  /**
   * Set once the session's messages were reloaded after the run ended. From then on the
   * history shows the turn, and the live view of the run is no longer needed.
   */
  readonly archived: boolean;
}

export interface RunsState {
  readonly runs: Readonly<Record<string, LiveRun>>;
  /** The run most recently started or attached in each session. */
  readonly latestBySession: Readonly<Record<string, string>>;
  /** At most one message per session waits for the current run to end. */
  readonly queued: Readonly<Record<string, string>>;
  /** Text handed back to a session's composer, for example a message that was not sent. */
  readonly returned: Readonly<Record<string, string>>;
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
