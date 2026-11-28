/**
 * Start, reattach to, follow and stop runs, writing their display state to the store.
 *
 * The manager is plain TypeScript. React supplies `onSettled`, which reloads the
 * session's messages once a run ends, so the saved turn replaces the live view.
 */

import type { GatewayClient } from "@/api/client";
import { GatewayError } from "@/api/errors";
import type { RunSnapshot } from "@/api/types";

import { followRun, type FollowResult } from "./controller";
import { applySnapshot, initialRunState, reduceRun } from "./reducer";
import {
  appendEvent,
  setQueued,
  setReturned,
  updateRun,
  type LiveRun,
  type RunsStore,
} from "./store";

export interface RunManagerOptions {
  readonly client: GatewayClient;
  readonly store: RunsStore;
  /** Reload whatever shows the session's saved history; resolves once it has. */
  readonly onSettled: (sessionId: string) => Promise<void>;
  /** Report a message that was not sent, or a run that failed to start. */
  readonly onNotice?: (notice: RunNotice) => void;
  readonly now?: () => number;
}

export type RunNotice =
  | { readonly kind: "not_sent"; readonly sessionId: string }
  | { readonly kind: "start_failed"; readonly sessionId: string; readonly error: unknown }
  | { readonly kind: "follow_failed"; readonly sessionId: string; readonly error: unknown };

export class RunManager {
  readonly #client: GatewayClient;
  readonly #store: RunsStore;
  readonly #onSettled: (sessionId: string) => Promise<void>;
  readonly #onNotice: (notice: RunNotice) => void;
  readonly #now: () => number;
  readonly #following = new Map<string, AbortController>();
  readonly #attaching = new Set<string>();

  constructor(options: RunManagerOptions) {
    this.#client = options.client;
    this.#store = options.store;
    this.#onSettled = options.onSettled;
    this.#onNotice = options.onNotice ?? (() => undefined);
    this.#now = options.now ?? (() => Date.now());
  }

  get store(): RunsStore {
    return this.#store;
  }

  /** Send a message as a new run, or queue it while the session's run is still going. */
  async send(sessionId: string, message: string): Promise<void> {
    if (this.activeRun(sessionId) !== null) {
      setQueued(this.#store, sessionId, message);
      return;
    }
    let snapshot: RunSnapshot;
    try {
      snapshot = await this.#client.startRun(sessionId, message);
    } catch (error) {
      setReturned(this.#store, sessionId, message);
      this.#onNotice({ kind: "start_failed", sessionId, error });
      return;
    }
    this.#register(snapshot, message);
    void this.#follow(snapshot.run_id);
  }

  /** Follow a run this page did not start, such as one found after a reload. */
  async attach(runId: string): Promise<void> {
    if (this.#store.getState().runs[runId] !== undefined || this.#attaching.has(runId)) {
      return;
    }
    this.#attaching.add(runId);
    try {
      const snapshot = await this.#client.getRun(runId);
      if (this.#store.getState().runs[runId] === undefined) {
        this.#register(snapshot, null);
        void this.#follow(runId);
      }
    } catch (error) {
      // An expired run has nothing to show; its turn is already in the history.
      if (!(error instanceof GatewayError && error.status === 404)) {
        throw error;
      }
    } finally {
      this.#attaching.delete(runId);
    }
  }

  async stop(runId: string): Promise<void> {
    await this.#client.stopRun(runId);
  }

  /** The session's run that has not ended yet, if any. */
  activeRun(sessionId: string): LiveRun | null {
    const { latestBySession, runs } = this.#store.getState();
    const runId = latestBySession[sessionId];
    const run = runId === undefined ? undefined : runs[runId];
    return run !== undefined && !run.state.terminal && run.outcome === null ? run : null;
  }

  /** Stop following every run; the runs themselves keep going on the Gateway. */
  dispose(): void {
    for (const controller of this.#following.values()) {
      controller.abort();
    }
    this.#following.clear();
  }

  #register(snapshot: RunSnapshot, userMessage: string | null): void {
    const run: LiveRun = {
      state: initialRunState(snapshot),
      userMessage,
      // The Gateway's acceptance time keeps the clock right after a reload; it runs on
      // this machine, so the two clocks agree.
      startedAt:
        snapshot.accepted_at_us === undefined || snapshot.accepted_at_us === 0
          ? this.#now()
          : Math.min(this.#now(), snapshot.accepted_at_us / 1000),
      endedAt: snapshot.terminal ? this.#now() : null,
      connection: "connecting",
      events: [],
      outcome: null,
      archived: false,
    };
    this.#store.setState((current) => ({
      runs: { ...current.runs, [snapshot.run_id]: run },
      latestBySession: { ...current.latestBySession, [snapshot.session_id]: snapshot.run_id },
    }));
  }

  async #follow(runId: string): Promise<void> {
    const run = this.#store.getState().runs[runId];
    if (run === undefined || this.#following.has(runId)) {
      return;
    }
    const sessionId = run.state.sessionId;
    const controller = new AbortController();
    this.#following.set(runId, controller);
    let outcome: FollowResult = "terminal";
    try {
      if (!run.state.terminal) {
        outcome = await followRun({
          client: this.#client,
          runId,
          after: run.state.lastEventId,
          signal: controller.signal,
          onEvent: (event, envelope) => {
            const at = this.#now();
            updateRun(this.#store, runId, (current) => {
              const state = reduceRun(current.state, event, at);
              return {
                ...current,
                state,
                endedAt: state.terminal && current.endedAt === null ? at : current.endedAt,
                events: appendEvent(current, {
                  eventId: envelope.id,
                  type: envelope.type,
                  data: envelope.data,
                  at,
                }),
              };
            });
          },
          onSnapshot: (snapshot) => {
            updateRun(this.#store, runId, (current) => ({
              ...current,
              state: applySnapshot(current.state, snapshot),
            }));
          },
          onConnection: (connection) => {
            updateRun(this.#store, runId, (current) => ({ ...current, connection }));
          },
        });
      }
      if (outcome === "aborted") {
        return;
      }
      if (outcome === "terminal") {
        // The saved text can differ from what streamed (an explanation after a failure,
        // trimmed text after a stop); the final snapshot settles it.
        await this.#settleFromSnapshot(runId);
      }
    } catch (error) {
      this.#onNotice({ kind: "follow_failed", sessionId, error });
      outcome = "expired";
    } finally {
      this.#following.delete(runId);
    }
    updateRun(this.#store, runId, (current) => ({
      ...current,
      outcome,
      connection: "ended",
      endedAt: current.endedAt ?? this.#now(),
    }));
    await this.#settle(runId);
  }

  async #settleFromSnapshot(runId: string): Promise<void> {
    try {
      const snapshot = await this.#client.getRun(runId);
      updateRun(this.#store, runId, (current) => ({
        ...current,
        state: applySnapshot(current.state, snapshot),
      }));
    } catch {
      // The history reload below shows the saved turn either way.
    }
  }

  /** Reload the history, retire the live view, then hand back or send what was waiting. */
  async #settle(runId: string): Promise<void> {
    const run = this.#store.getState().runs[runId];
    if (run === undefined) {
      return;
    }
    const sessionId = run.state.sessionId;
    try {
      await this.#onSettled(sessionId);
    } finally {
      updateRun(this.#store, runId, (current) => ({ ...current, archived: true }));
    }
    const saved = run.state.durable;
    if (!saved && run.userMessage !== null && run.outcome === "terminal") {
      // Nothing was written: give the message back instead of losing it.
      setReturned(this.#store, sessionId, run.userMessage);
      this.#onNotice({ kind: "not_sent", sessionId });
    }
    const queued = this.#store.getState().queued[sessionId];
    if (queued === undefined) {
      return;
    }
    setQueued(this.#store, sessionId, null);
    if (saved && run.state.status !== "failed") {
      await this.send(sessionId, queued);
    } else {
      // After a failure the next message may no longer make sense: let the user decide.
      const returned = this.#store.getState().returned[sessionId];
      setReturned(
        this.#store,
        sessionId,
        returned === undefined ? queued : `${returned}\n\n${queued}`,
      );
    }
  }
}
