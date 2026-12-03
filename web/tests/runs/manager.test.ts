import { describe, expect, it, vi } from "vitest";

import { GatewayUnreachableError } from "@/api/errors";
import { RunManager, type RunNotice } from "@/runs/manager";
import { createRunsStore, setPending, setQueued } from "@/runs/store";

import { errorEnvelope, eventStream, FakeGateway, frames, json } from "../gateway";

const SESSION = "s".repeat(32);
const RUN = "a".repeat(32);
const NEXT = "b".repeat(32);

function snapshot(runId: string, overrides: Record<string, unknown> = {}) {
  return {
    run_id: runId,
    session_id: SESSION,
    status: "pending",
    text: "",
    text_truncated: false,
    error: null,
    durable: false,
    terminal: false,
    stop_requested: false,
    reconciliation_required: false,
    revision: null,
    last_event_id: 1,
    accepted_at_us: 0,
    finished_at_us: null,
    tool_calls: [],
    ...overrides,
  };
}

function events(runId: string, terminal: Record<string, unknown>, text = "Hi") {
  return eventStream([
    frames([
      { id: 2, run_id: runId, type: "run.started", data: { status: "running" } },
      { id: 3, run_id: runId, type: "text.delta", data: { text } },
      { id: 4, run_id: runId, type: `run.${String(terminal.status)}`, data: terminal },
    ]),
  ]);
}

const completed = {
  status: "completed",
  durable: true,
  revision: 1,
  error: null,
  reconciliation_required: false,
};

function setup(gateway: FakeGateway) {
  const store = createRunsStore();
  const notices: RunNotice[] = [];
  const settled: string[] = [];
  const manager = new RunManager({
    client: gateway.client,
    store,
    onSettled: (sessionId) => {
      settled.push(sessionId);
      return Promise.resolve();
    },
    onNotice: (notice) => notices.push(notice),
    now: () => 1_000,
  });
  return { manager, store, notices, settled };
}

const archived = (store: ReturnType<typeof createRunsStore>, runId: string) =>
  vi.waitFor(() => {
    expect(store.getState().runs[runId]?.archived).toBe(true);
  });

describe("RunManager", () => {
  it("sends a message, follows the run, settles the text and retires the live view", async () => {
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202))
      .on(`GET /v1/runs/${RUN}/events`, events(RUN, completed))
      .on(
        `GET /v1/runs/${RUN}`,
        json(
          snapshot(RUN, {
            status: "completed",
            terminal: true,
            durable: true,
            revision: 1,
            text: "Hi!",
            last_event_id: 4,
          }),
        ),
      );
    const { manager, store, settled } = setup(gateway);
    await manager.send(SESSION, "Hello");
    expect(gateway.requests[0]?.body).toEqual({ session_id: SESSION, message: "Hello" });
    await archived(store, RUN);
    const run = store.getState().runs[RUN];
    expect(run).toMatchObject({ userMessage: "Hello", outcome: "terminal", connection: "ended" });
    // The final snapshot settles the saved text.
    expect(run?.state).toMatchObject({ status: "completed", text: "Hi!", revision: 1 });
    expect(run?.events.map((event) => event.type)).toEqual([
      "run.started",
      "text.delta",
      "run.completed",
    ]);
    expect(store.getState().latestBySession[SESSION]).toBe(RUN);
    expect(settled).toEqual([SESSION]);
    expect(manager.activeRun(SESSION)).toBeNull();
  });

  it("queues a message while a run is going and sends it after a saved turn", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202), json(snapshot(NEXT), 202))
      .on(`GET /v1/runs/${RUN}/events`, events(RUN, completed))
      .on(
        `GET /v1/runs/${RUN}`,
        json(
          snapshot(RUN, {
            status: "completed",
            terminal: true,
            durable: true,
            revision: 1,
            last_event_id: 4,
          }),
        ),
      )
      .on(`GET /v1/runs/${NEXT}/events`, events(NEXT, { ...completed, revision: 2 }))
      .on(
        `GET /v1/runs/${NEXT}`,
        json(
          snapshot(NEXT, {
            status: "completed",
            terminal: true,
            durable: true,
            revision: 2,
            last_event_id: 4,
          }),
        ),
      );
    const store = createRunsStore();
    const manager = new RunManager({
      client: gateway.client,
      store,
      onSettled: () => held,
    });
    await manager.send(SESSION, "First");
    await manager.send(SESSION, "Second");
    expect(store.getState().queued[SESSION]).toBe("Second");
    expect(gateway.requestsTo("POST /v1/runs")).toHaveLength(1);
    release();
    await archived(store, NEXT);
    expect(gateway.requestsTo("POST /v1/runs").map((request) => request.body)).toEqual([
      { session_id: SESSION, message: "First" },
      { session_id: SESSION, message: "Second" },
    ]);
    expect(store.getState().queued[SESSION]).toBeUndefined();
  });

  it("keeps a failed, unsaved message for resending and hands back the queued one", async () => {
    const failed = {
      status: "failed",
      durable: false,
      revision: null,
      error: "run_failed",
      reconciliation_required: false,
    };
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202))
      .on(`GET /v1/runs/${RUN}/events`, events(RUN, failed))
      .on(
        `GET /v1/runs/${RUN}`,
        json(
          snapshot(RUN, {
            status: "failed",
            terminal: true,
            error: "run_failed",
            last_event_id: 4,
          }),
        ),
      );
    const { manager, store, notices } = setup(gateway);
    await manager.send(SESSION, "First");
    setQueued(store, SESSION, "Second");
    await archived(store, RUN);
    await vi.waitFor(() => {
      expect(store.getState().returned[SESSION]).toBe("Second");
    });
    expect(store.getState().pending[SESSION]).toEqual({
      kind: "unsent",
      runId: RUN,
      text: "First",
      error: "run_failed",
    });
    expect(store.getState().queued[SESSION]).toBeUndefined();
    expect(notices).toEqual([]);
    expect(gateway.requestsTo("POST /v1/runs")).toHaveLength(1);
  });

  it("resends a failed message, which clears the failure", async () => {
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(NEXT), 202))
      .on(`GET /v1/runs/${NEXT}/events`, events(NEXT, completed))
      .on(
        `GET /v1/runs/${NEXT}`,
        json(
          snapshot(NEXT, {
            status: "completed",
            terminal: true,
            durable: true,
            revision: 1,
            last_event_id: 4,
          }),
        ),
      );
    const { manager, store } = setup(gateway);
    setPending(store, SESSION, {
      kind: "failed_saved",
      runId: RUN,
      text: "Again",
      error: "model_failed",
    });
    await manager.resend(SESSION);
    expect(gateway.requests[0]?.body).toEqual({ session_id: SESSION, message: "Again" });
    expect(store.getState().pending[SESSION]).toBeUndefined();
    await archived(store, NEXT);
  });

  it("moves a failed message back to the box", () => {
    const { manager, store } = setup(new FakeGateway());
    setPending(store, SESSION, {
      kind: "unsent",
      runId: RUN,
      text: "Edit me",
      error: "run_failed",
    });
    manager.edit(SESSION);
    expect(store.getState().pending[SESSION]).toBeUndefined();
    expect(store.getState().returned[SESSION]).toBe("Edit me");
  });

  it("records a model failure as saved, and an unconfirmed save as needing a check", async () => {
    const modelFailed = {
      status: "failed",
      durable: true,
      revision: 1,
      error: "model_failed",
      reconciliation_required: false,
    };
    const unconfirmed = {
      status: "failed",
      durable: false,
      revision: null,
      error: "storage_unconfirmed",
      reconciliation_required: true,
    };
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202), json(snapshot(NEXT), 202))
      .on(`GET /v1/runs/${RUN}/events`, events(RUN, modelFailed))
      .on(
        `GET /v1/runs/${RUN}`,
        json(
          snapshot(RUN, {
            status: "failed",
            terminal: true,
            durable: true,
            revision: 1,
            error: "model_failed",
            last_event_id: 4,
          }),
        ),
      )
      .on(`GET /v1/runs/${NEXT}/events`, events(NEXT, unconfirmed))
      .on(
        `GET /v1/runs/${NEXT}`,
        json(
          snapshot(NEXT, {
            status: "failed",
            terminal: true,
            error: "storage_unconfirmed",
            reconciliation_required: true,
            last_event_id: 4,
          }),
        ),
      );
    const { manager, store } = setup(gateway);
    await manager.send(SESSION, "One");
    await archived(store, RUN);
    expect(store.getState().pending[SESSION]).toMatchObject({ kind: "failed_saved", text: "One" });
    await manager.send(SESSION, "Two");
    await archived(store, NEXT);
    expect(store.getState().pending[SESSION]).toMatchObject({
      kind: "unconfirmed",
      runId: NEXT,
      text: "Two",
    });
    // Resending an unconfirmed turn could store it twice, so it is refused.
    await manager.resend(SESSION);
    expect(gateway.requestsTo("POST /v1/runs")).toHaveLength(2);
  });

  it.each([
    [
      "saved",
      json({
        operation_id: RUN,
        committed: true,
        revision: 4,
        first_seq: 7,
        last_seq: 8,
        status: "completed",
      }),
      { kind: "saved", revision: 4 },
      undefined,
    ],
    [
      "not saved",
      json({ operation_id: RUN, committed: false }),
      { kind: "not_saved" },
      { kind: "unsent", runId: RUN, text: "Hello", error: "not_committed" },
    ],
    [
      "still undecided",
      errorEnvelope(409, "conflict"),
      { kind: "undecided" },
      { kind: "unconfirmed", runId: RUN, text: "Hello", error: "storage_unconfirmed" },
    ],
  ])("checks an unconfirmed turn's receipt: %s", async (_name, reply, result, after) => {
    const gateway = new FakeGateway().on(`GET /api/sessions/${SESSION}/commits/${RUN}`, reply);
    const { manager, store, settled } = setup(gateway);
    setPending(store, SESSION, {
      kind: "unconfirmed",
      runId: RUN,
      text: "Hello",
      error: "storage_unconfirmed",
    });
    expect(await manager.checkCommit(SESSION)).toEqual(result);
    expect(store.getState().pending[SESSION]).toEqual(after);
    expect(settled).toEqual(result.kind === "saved" ? [SESSION] : []);
  });

  it("lets a receipt check failure reach the caller", async () => {
    const gateway = new FakeGateway().on(
      `GET /api/sessions/${SESSION}/commits/${RUN}`,
      errorEnvelope(503, "storage_unavailable"),
    );
    const { manager, store } = setup(gateway);
    setPending(store, SESSION, {
      kind: "unconfirmed",
      runId: RUN,
      text: null,
      error: "storage_unconfirmed",
    });
    await expect(manager.checkCommit(SESSION)).rejects.toMatchObject({
      code: "storage_unavailable",
    });
    expect(store.getState().pending[SESSION]?.kind).toBe("unconfirmed");
  });

  it("hands back a message stopped before it ran", async () => {
    const stopped = {
      status: "stopped",
      durable: false,
      revision: null,
      error: null,
      reconciliation_required: false,
    };
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202))
      .on(`GET /v1/runs/${RUN}/events`, events(RUN, stopped))
      .on(
        `GET /v1/runs/${RUN}`,
        json(snapshot(RUN, { status: "stopped", terminal: true, last_event_id: 4 })),
      );
    const { manager, store, notices } = setup(gateway);
    await manager.send(SESSION, "Too soon");
    await archived(store, RUN);
    expect(store.getState().returned[SESSION]).toBe("Too soon");
    expect(store.getState().pending[SESSION]).toBeUndefined();
    expect(notices).toEqual([{ kind: "not_sent", sessionId: SESSION }]);
  });

  it("gives the message back when the run cannot start", async () => {
    const gateway = new FakeGateway().on("POST /v1/runs", errorEnvelope(409, "conflict"));
    const { manager, store, notices } = setup(gateway);
    await manager.send(SESSION, "Hello");
    expect(store.getState().returned[SESSION]).toBe("Hello");
    expect(notices[0]).toMatchObject({ kind: "start_failed", sessionId: SESSION });
    expect(store.getState().runs).toEqual({});
  });

  it("reattaches to a run found after a reload, from its snapshot", async () => {
    const running = snapshot(RUN, {
      status: "running",
      text: "Hel",
      last_event_id: 3,
      tool_calls: [],
    });
    const gateway = new FakeGateway()
      .on(
        `GET /v1/runs/${RUN}`,
        json(running),
        json(
          snapshot(RUN, {
            status: "completed",
            terminal: true,
            durable: true,
            revision: 1,
            text: "Hello",
            last_event_id: 5,
          }),
        ),
      )
      .on(
        `GET /v1/runs/${RUN}/events`,
        eventStream([
          frames([
            { id: 4, run_id: RUN, type: "text.delta", data: { text: "lo" } },
            { id: 5, run_id: RUN, type: "run.completed", data: completed },
          ]),
        ]),
      );
    const { manager, store } = setup(gateway);
    await Promise.all([manager.attach(RUN), manager.attach(RUN)]);
    await archived(store, RUN);
    expect(gateway.requestsTo(`GET /v1/runs/${RUN}/events`)[0]?.headers.get("Last-Event-ID")).toBe(
      "3",
    );
    expect(store.getState().runs[RUN]).toMatchObject({
      userMessage: null,
      state: { text: "Hello" },
    });
    // A second attach for the same run neither refetched nor followed it twice.
    expect(gateway.requestsTo(`GET /v1/runs/${RUN}/events`)).toHaveLength(1);
  });

  it("ignores a run that already expired", async () => {
    const gateway = new FakeGateway().on(`GET /v1/runs/${RUN}`, errorEnvelope(404, "not_found"));
    const { manager, store } = setup(gateway);
    await manager.attach(RUN);
    expect(store.getState().runs).toEqual({});
  });

  it("reports a run it lost track of, and settles the session anyway", async () => {
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202))
      .on(`GET /v1/runs/${RUN}/events`, errorEnvelope(403, "forbidden_origin"));
    const { manager, store, notices, settled } = setup(gateway);
    await manager.send(SESSION, "Hello");
    await archived(store, RUN);
    expect(notices[0]).toMatchObject({ kind: "follow_failed" });
    expect(settled).toEqual([SESSION]);
    expect(store.getState().runs[RUN]?.outcome).toBe("expired");
  });

  it("asks the Gateway to stop a run", async () => {
    const gateway = new FakeGateway().on(
      `POST /v1/runs/${RUN}/stop`,
      json(snapshot(RUN, { stop_requested: true })),
    );
    const { manager } = setup(gateway);
    await manager.stop(RUN);
    expect(gateway.requestsTo(`POST /v1/runs/${RUN}/stop`)).toHaveLength(1);
  });

  it("stops following when disposed, leaving the run to the Gateway", async () => {
    const gateway = new FakeGateway()
      .on("POST /v1/runs", json(snapshot(RUN), 202))
      .on(`GET /v1/runs/${RUN}/events`, new GatewayUnreachableError("down"));
    const { manager, store, settled } = setup(gateway);
    await manager.send(SESSION, "Hello");
    manager.dispose();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.getState().runs[RUN]?.archived).toBe(false);
    expect(settled).toEqual([]);
  });
});
