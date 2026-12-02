import { describe, expect, it } from "vitest";

import type { ChatMessage } from "@/api/types";
import { buildHistory } from "@/chat/history";

function stored(messages: ChatMessage[]) {
  return messages.map((message, index) => ({ seq: index + 1, message }));
}

const assistant = (
  content: string | null,
  calls: { id: string; name: string; arguments: string }[] = [],
): ChatMessage => ({ role: "assistant", content, tool_calls: calls, refusal: null });
const tool = (id: string, content: string): ChatMessage => ({
  role: "tool",
  content,
  tool_call_id: id,
});

describe("buildHistory", () => {
  it("joins a turn's tool calls, their results and its text into one block", () => {
    const items = buildHistory(
      stored([
        { role: "user", content: "Compare" },
        assistant(null, [
          { id: "a", name: "lookup", arguments: '{"q":1}' },
          { id: "b", name: "lookup", arguments: '{"q":2}' },
        ]),
        tool("b", "second"),
        tool("a", "first"),
        assistant("Done."),
        { role: "user", content: "Thanks" },
        assistant("You're welcome."),
      ]),
    );
    expect(items).toEqual([
      { kind: "user", key: "u1", text: "Compare" },
      {
        kind: "assistant",
        key: "a2",
        text: "Done.",
        refusal: null,
        tools: [
          { callId: "a", name: "lookup", arguments: '{"q":1}', result: "first" },
          { callId: "b", name: "lookup", arguments: '{"q":2}', result: "second" },
        ],
      },
      { kind: "user", key: "u6", text: "Thanks" },
      { kind: "assistant", key: "a7", text: "You're welcome.", refusal: null, tools: [] },
    ]);
  });

  it("gives a reused call ID's results to the calls in order", () => {
    const [, turn] = buildHistory(
      stored([
        { role: "user", content: "x" },
        assistant(null, [{ id: "c", name: "lookup", arguments: "{}" }]),
        tool("c", "one"),
        assistant(null, [{ id: "c", name: "lookup", arguments: "{}" }]),
        tool("c", "two"),
      ]),
    );
    expect(turn?.kind === "assistant" && turn.tools.map((item) => item.result)).toEqual([
      "one",
      "two",
    ]);
  });

  it("keeps text from several assistant messages, a missing result and a refusal", () => {
    const [, turn] = buildHistory(
      stored([
        { role: "user", content: "x" },
        assistant("Let me check.", [{ id: "c", name: "lookup", arguments: "{" }]),
        { role: "assistant", content: "  ", tool_calls: [], refusal: "No." },
        assistant("Final."),
      ]),
    );
    expect(turn).toMatchObject({
      text: "Let me check.\n\nFinal.",
      refusal: "No.",
      tools: [{ callId: "c", arguments: "{", result: null }],
    });
  });

  it("skips system messages and handles history that starts without a user message", () => {
    expect(
      buildHistory(stored([{ role: "system", content: "rules" }, assistant("Hello")])),
    ).toEqual([{ kind: "assistant", key: "a2", text: "Hello", refusal: null, tools: [] }]);
  });
});
