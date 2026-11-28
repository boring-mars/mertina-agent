/**
 * Turn the stored message list into display turns.
 *
 * The database keeps one turn as flat messages: user, then assistant messages that may
 * call tools, the tool results, and the final assistant text. The chat shows that as one
 * user bubble and one assistant block with its tool cards, like a live run.
 */

import type { ChatMessage, StoredMessage } from "@/api/types";

export interface HistoryTool {
  readonly callId: string;
  readonly name: string;
  /** Arguments as the model wrote them; usually, but not always, JSON. */
  readonly arguments: string;
  /** The tool's result text, or `null` if the turn ended before it returned. */
  readonly result: string | null;
}

export type HistoryItem =
  | { readonly kind: "user"; readonly key: string; readonly text: string }
  | {
      readonly kind: "assistant";
      readonly key: string;
      readonly text: string;
      readonly tools: readonly HistoryTool[];
      readonly refusal: string | null;
    };

interface AssistantDraft {
  kind: "assistant";
  key: string;
  texts: string[];
  tools: { callId: string; name: string; arguments: string; result: string | null }[];
  refusal: string | null;
}

export function buildHistory(messages: readonly StoredMessage[]): HistoryItem[] {
  const items: (HistoryItem | AssistantDraft)[] = [];
  let assistant: AssistantDraft | null = null;
  const current = (seq: number): AssistantDraft => {
    if (assistant === null) {
      assistant = { kind: "assistant", key: `a${seq}`, texts: [], tools: [], refusal: null };
      items.push(assistant);
    }
    return assistant;
  };
  for (const { seq, message } of messages) {
    apply(message, seq);
  }
  return items.map((item) =>
    item.kind === "assistant" && "texts" in item
      ? {
          kind: "assistant",
          key: item.key,
          text: item.texts.join("\n\n"),
          tools: item.tools,
          refusal: item.refusal,
        }
      : item,
  );

  function apply(message: ChatMessage, seq: number): void {
    switch (message.role) {
      case "user":
        items.push({ kind: "user", key: `u${seq}`, text: message.content });
        assistant = null;
        return;
      case "assistant": {
        const target = current(seq);
        for (const call of message.tool_calls) {
          target.tools.push({
            callId: call.id,
            name: call.name,
            arguments: call.arguments,
            result: null,
          });
        }
        if (message.content !== null && message.content.trim() !== "") {
          target.texts.push(message.content);
        }
        if (message.refusal !== null) {
          target.refusal = message.refusal;
        }
        return;
      }
      case "tool": {
        const target = current(seq);
        // A call ID can repeat within a turn; the earliest call still waiting gets the result.
        const tool = target.tools.find(
          (item) => item.callId === message.tool_call_id && item.result === null,
        );
        if (tool !== undefined) {
          tool.result = message.content;
        }
        return;
      }
      default:
        return;
    }
  }
}
