/**
 * Start, reattach to, follow and stop runs, writing their display state to the store.
 *
 * The manager is plain TypeScript. React supplies `onSettled`, which reloads the
 * session's messages once a run ends, so the saved turn replaces the live view.
 */

import type { GatewayClient } from "@/api/client";
import { GatewayError } from "@/api/errors";
import type { CommitReceipt, RunSnapshot } from "@/api/types";

import { followRun, type FollowResult } from "./controller";
import { applySnapshot, initialRunState, reduceRun } from "./reducer";
import {
  appendEvent,
  setPending,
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

export type CommitCheck =
  | { readonly kind: "saved"; readonly revision: number }
  | { readonly kind: "not_saved" }
  | { readonly kind: "undecided" };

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
    const pending = this.#store.getState().pending[sessionId];
    let snapshot: RunSnapshot;
    try {
      snapshot = await this.#client.startRun(sessionId, message);
    } catch (error) {
      setReturned(this.#store, sessionId, message);
      this.#onNotice({ kind: "start_failed", sessionId, error });
      return;
    }
    // A new turn supersedes a failed one; an unconfirmed one stays until it is checked.
    if (pending !== undefined && pending.kind !== "unconfirmed") {
      setPending(this.#store, sessionId, null);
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
      resynced: false,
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
              resynced: true,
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

  /** Remember a turn that needs the user, or hand back a message stopped before it ran. */
  #recordOutcome(run: LiveRun): void {
    const { state, userMessage } = run;
    const sessionId = state.sessionId;
    const turn = { runId: state.runId, text: userMessage, error: state.error };
    if (state.reconciliationRequired) {
      setPending(this.#store, sessionId, { ...turn, kind: "unconfirmed" });
    } else if (state.status === "failed") {
      setPending(this.#store, sessionId, {
        ...turn,
        kind: state.durable ? "failed_saved" : "unsent",
      });
    } else if (!state.durable && userMessage !== null) {
      // Stopped before anything ran: the message goes back to the box to edit or resend.
      setReturned(this.#store, sessionId, userMessage);
      this.#onNotice({ kind: "not_sent", sessionId });
    }
  }

  /** Send a failed turn's message again. */
  async resend(sessionId: string): Promise<void> {
    const turn = this.#store.getState().pending[sessionId];
    if (turn?.text == null || turn.kind === "unconfirmed") {
      return;
    }
    await this.send(sessionId, turn.text);
  }

  /** Move a failed turn's message back into the message box. */
  edit(sessionId: string): void {
    const turn = this.#store.getState().pending[sessionId];
    if (turn === undefined) {
      return;
    }
    setPending(this.#store, sessionId, null);
    if (turn.text !== null) {
      setReturned(this.#store, sessionId, turn.text);
    }
  }

  /**
   * Ask the Gateway whether an unconfirmed turn was saved, from its commit receipt.
   *
   * `saved` reloads the history; `not_saved` turns the pending turn into an unsent one
   * that can be resent; `undecided` means the run may still commit (409), so the user
   * should check again later.
   */
  async checkCommit(sessionId: string): Promise<CommitCheck> {
    const turn = this.#store.getState().pending[sessionId];
    if (turn === undefined) {
      return { kind: "not_saved" };
    }
    let receipt: CommitReceipt;
    try {
      receipt = await this.#client.getCommit(sessionId, turn.runId);
    } catch (error) {
      if (error instanceof GatewayError && error.code === "conflict") {
        return { kind: "undecided" };
      }
      throw error;
    }
    if (receipt.committed) {
      setPending(this.#store, sessionId, null);
      await this.#onSettled(sessionId);
      return { kind: "saved", revision: receipt.revision };
    }
    setPending(this.#store, sessionId, { ...turn, kind: "unsent", error: "not_committed" });
    return { kind: "not_saved" };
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
    const { state } = run;
    const saved = state.durable && !state.reconciliationRequired;
    if (run.outcome === "terminal") {
      this.#recordOutcome(run);
    }
    const queued = this.#store.getState().queued[sessionId];
    if (queued === undefined) {
      return;
    }
    setQueued(this.#store, sessionId, null);
    if (saved && state.status !== "failed") {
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
