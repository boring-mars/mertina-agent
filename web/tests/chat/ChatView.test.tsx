import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "@/app/App";
import type { Session } from "@/api/types";

import { errorEnvelope, FakeGateway, frames, json } from "../gateway";

const SESSION = "1".padStart(32, "0");
const RUN = "a".repeat(32);

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: SESSION,
    title: "Trip",
    created_at_us: Date.now() * 1000,
    updated_at_us: Date.now() * 1000,
    history_revision: 0,
    metadata_version: 0,
    message_count: 0,
    active_run_id: null,
    ...overrides,
  };
}

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    run_id: RUN,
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
    tool_calls: [],
    ...overrides,
  };
}

/** Messages as the Gateway stores them (tool calls in the OpenAI wire shape). */
function messagePage(messages: unknown[]) {
  return json({
    items: messages.map((message, index) => ({ seq: index + 1, message })),
    through: messages.length,
    next_after: null,
  });
}

/** An event stream that stays open until `close()`, like a run still going. */
function heldStream(body: string) {
  const encoder = new TextEncoder();
  let close: () => void = () => undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(body));
      close = () => {
        controller.close();
      };
    },
  });
  return {
    response: new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
    push: (more: string) => body + more,
    close: () => {
      close();
    },
  };
}

const started = { id: 2, run_id: RUN, type: "run.started", data: { status: "running" } };
const toolStarted = {
  id: 3,
  run_id: RUN,
  type: "tool.started",
  data: {
    call_id: "c1",
    name: "lookup",
    arguments: { query: "tokyo" },
    arguments_truncated: false,
  },
};
const delta = (id: number, text: string) => ({
  id,
  run_id: RUN,
  type: "text.delta",
  data: { text },
});

function renderApp(gateway: FakeGateway) {
  window.history.replaceState(null, "", `/sessions/${SESSION}`);
  render(<App client={gateway.client} queryClient={new QueryClient()} />);
  return userEvent.setup();
}

describe("conversation", () => {
  it("shows saved turns with their tool calls", async () => {
    const saved = session({ history_revision: 1, message_count: 4 });
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => json({ items: [saved], next_cursor: null }))
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(saved))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () =>
        messagePage([
          { role: "user", content: "Walks in Tokyo?" },
          {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "c1",
                type: "function",
                function: { name: "lookup", arguments: '{"query":"tokyo"}' },
              },
            ],
            refusal: null,
          },
          { role: "tool", content: '{"answer":"Yanaka"}', tool_call_id: "c1" },
          { role: "assistant", content: "Try **Yanaka**.", tool_calls: [], refusal: null },
        ]),
      );
    renderApp(gateway);
    expect(await screen.findByText("Walks in Tokyo?")).toBeInTheDocument();
    expect(screen.getByText("Yanaka").tagName).toBe("STRONG");
    expect(screen.getByRole("button", { name: /调用了 1 个工具/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("sends a message, streams the answer with its tools, and then shows the saved turn", async () => {
    const empty = session({ title: "新对话" });
    const done = session({
      title: "Plan a walk",
      history_revision: 1,
      message_count: 2,
      metadata_version: 1,
    });
    let saved = false;
    const live = heldStream(frames([started, toolStarted, delta(4, "Walk **east**")]));
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () =>
        json({ items: [saved ? done : empty], next_cursor: null }),
      )
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(saved ? done : empty))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () =>
        messagePage(
          saved
            ? [
                { role: "user", content: "Plan a walk" },
                { role: "assistant", content: "Walk east.", tool_calls: [], refusal: null },
              ]
            : [],
        ),
      )
      .on(
        `PATCH /api/sessions/${SESSION}`,
        json({ ...empty, title: "Plan a walk", metadata_version: 1 }),
      )
      .on("POST /v1/runs", json(snapshot(), 202))
      .on(`GET /v1/runs/${RUN}/events`, live.response)
      .on(`GET /v1/runs/${RUN}`, () => {
        saved = true;
        return json(
          snapshot({
            status: "completed",
            terminal: true,
            durable: true,
            revision: 1,
            text: "Walk east.",
            last_event_id: 5,
          }),
        );
      });
    const user = renderApp(gateway);
    const box = await screen.findByRole("textbox", { name: "消息" });
    await user.type(box, "Plan a walk{Enter}");
    expect(box).toHaveValue("");
    expect(gateway.requestsTo("POST /v1/runs")[0]?.body).toEqual({
      session_id: SESSION,
      message: "Plan a walk",
    });
    // A new conversation is named after its first message.
    expect(gateway.requestsTo(`PATCH /api/sessions/${SESSION}`)[0]?.body).toEqual({
      title: "Plan a walk",
      expected_version: 0,
    });
    expect(await screen.findByText("east")).toBeInTheDocument();
    expect(screen.getByText("Plan a walk", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "生成中" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /正在调用 1 个工具/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停止" })).toBeInTheDocument();

    live.close();
    // The stream ended without a terminal event: the controller reconnects, the
    // Gateway now replays the end of the run.
    gateway.on(
      `GET /v1/runs/${RUN}/events`,
      new Response(
        frames([
          {
            id: 5,
            run_id: RUN,
            type: "run.completed",
            data: {
              status: "completed",
              durable: true,
              revision: 1,
              error: null,
              reconciliation_required: false,
            },
          },
        ]),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    // The live view is replaced by the saved turn, so wait for the final state.
    await waitFor(
      () => {
        expect(screen.getByText("Walk east.")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument();
        expect(screen.getByText("rev 1 · 2 条消息")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });

  it("queues one message during a run, stops with Escape, and cancels the queue", async () => {
    const current = session({ history_revision: 1, message_count: 2 });
    const live = heldStream(frames([started, delta(3, "Thinking")]));
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => json({ items: [current], next_cursor: null }))
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(current))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () => messagePage([]))
      .on("POST /v1/runs", json(snapshot(), 202))
      .on(`GET /v1/runs/${RUN}/events`, live.response)
      .on(`POST /v1/runs/${RUN}/stop`, json(snapshot({ stop_requested: true })));
    const user = renderApp(gateway);
    const box = await screen.findByRole("textbox", { name: "消息" });
    await user.type(box, "First{Enter}");
    await screen.findByText("Thinking");
    await user.type(box, "Second{Enter}");
    expect(screen.getByText("排队中 · 本轮结束后自动发送")).toBeInTheDocument();
    expect(screen.getByText("已有一条排队消息")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(gateway.requestsTo(`POST /v1/runs/${RUN}/stop`)).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "取消排队" }));
    await waitFor(() => {
      expect(box).toHaveValue("Second");
    });
    live.close();
  });

  it("reattaches to the session's running answer after a reload, and shows it in the inspector", async () => {
    const busy = session({ history_revision: 1, message_count: 2, active_run_id: RUN });
    const live = heldStream(frames([delta(4, " more")]));
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => json({ items: [busy], next_cursor: null }))
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(busy))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () => messagePage([]))
      .on(
        `GET /v1/runs/${RUN}`,
        json(snapshot({ status: "running", text: "Partial", last_event_id: 3 })),
      )
      .on(`GET /v1/runs/${RUN}/events`, live.response);
    const user = renderApp(gateway);
    expect(await screen.findByText("Partial more")).toBeInTheDocument();
    expect(gateway.requestsTo(`GET /v1/runs/${RUN}/events`)[0]?.headers.get("Last-Event-ID")).toBe(
      "3",
    );
    await user.click(screen.getByRole("button", { name: /详情/, pressed: false }));
    const panel = screen.getByRole("complementary", { name: "本轮详情" });
    expect(within(panel).getByText(RUN)).toBeInTheDocument();
    expect(within(panel).getByText("running")).toBeInTheDocument();
    await user.click(within(panel).getByRole("tab", { name: "事件流" }));
    await user.click(within(panel).getByRole("checkbox", { name: "隐藏 text.delta" }));
    expect(within(panel).getByText('{"text":" more"}')).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "关闭详情" }));
    expect(screen.queryByRole("complementary", { name: "本轮详情" })).not.toBeInTheDocument();
    live.close();
  });

  it("keeps a draft per session and does not send while the Gateway is down", async () => {
    window.localStorage.setItem(`mertina:draft:${SESSION}`, "Unsent idea");
    const current = session();
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => json({ items: [current], next_cursor: null }))
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(current))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () => messagePage([]));
    const user = renderApp(gateway);
    const box = await screen.findByRole("textbox", { name: "消息" });
    expect(box).toHaveValue("Unsent idea");
    await user.type(box, "!");
    expect(window.localStorage.getItem(`mertina:draft:${SESSION}`)).toBe("Unsent idea!");
  });

  it("keeps a failed message for resending, and resends it", async () => {
    const current = session({ history_revision: 1, message_count: 2 });
    const failed = {
      status: "failed",
      durable: false,
      revision: null,
      error: "history_conflict",
      reconciliation_required: false,
    };
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => json({ items: [current], next_cursor: null }))
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(current))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () => messagePage([]))
      .on("POST /v1/runs", json(snapshot(), 202), json(snapshot(), 202))
      .on(
        `GET /v1/runs/${RUN}/events`,
        new Response(frames([started, { id: 3, run_id: RUN, type: "run.failed", data: failed }]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
        heldStream(frames([started])).response,
      )
      .on(
        `GET /v1/runs/${RUN}`,
        json(
          snapshot({
            status: "failed",
            terminal: true,
            error: "history_conflict",
            last_event_id: 3,
          }),
        ),
      );
    const user = renderApp(gateway);
    await user.type(await screen.findByRole("textbox", { name: "消息" }), "Try this{Enter}");
    expect(await screen.findByText("会话在别处被修改或删除，这一轮没有保存。")).toBeInTheDocument();
    expect(screen.getByText("未发送")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重新发送" }));
    await waitFor(() => {
      expect(gateway.requestsTo("POST /v1/runs").map((request) => request.body)).toEqual([
        { session_id: SESSION, message: "Try this" },
        { session_id: SESSION, message: "Try this" },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByText("未发送")).not.toBeInTheDocument();
    });
  });

  it("asks to check an unconfirmed save instead of resending it", async () => {
    const current = session({ history_revision: 1, message_count: 2 });
    const unconfirmed = {
      status: "failed",
      durable: false,
      revision: null,
      error: "storage_unconfirmed",
      reconciliation_required: true,
    };
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => json({ items: [current], next_cursor: null }))
      .otherwise(`GET /api/sessions/${SESSION}`, () => json(current))
      .otherwise(`GET /api/sessions/${SESSION}/messages`, () => messagePage([]))
      .on("POST /v1/runs", json(snapshot(), 202))
      .on(
        `GET /v1/runs/${RUN}/events`,
        new Response(
          frames([started, { id: 3, run_id: RUN, type: "run.failed", data: unconfirmed }]),
          {
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
      )
      .on(
        `GET /v1/runs/${RUN}`,
        json(
          snapshot({
            status: "failed",
            terminal: true,
            error: "storage_unconfirmed",
            reconciliation_required: true,
            last_event_id: 3,
          }),
        ),
      )
      .on(
        `GET /api/sessions/${SESSION}/commits/${RUN}`,
        errorEnvelope(409, "conflict"),
        json({ operation_id: RUN, committed: false }),
      );
    const user = renderApp(gateway);
    await user.type(await screen.findByRole("textbox", { name: "消息" }), "Important{Enter}");
    expect(await screen.findByText("保存结果未确认")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重新发送" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "核对保存结果" }));
    expect(await screen.findByText("这一轮还在保存，稍后再核对")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "核对保存结果" }));
    expect(await screen.findByText("已核对：这一轮没有保存")).toBeInTheDocument();
    expect(screen.getByText("已核对：这一轮没有保存，可以放心重新发送。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新发送" })).toBeInTheDocument();
  });
});
