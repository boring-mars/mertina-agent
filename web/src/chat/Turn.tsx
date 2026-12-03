import { Box } from "lucide-react";
import type { ReactNode } from "react";

import { copy } from "@/app/copy";
import { useTicker } from "@/app/useTicker";
import type { LiveRun } from "@/runs/store";
import { cn } from "@/ui/cn";

import { CopyButton } from "./CopyButton";
import { seconds } from "./format";
import type { HistoryItem } from "./history";
import { Markdown } from "./Markdown";
import { PhaseStrip } from "./PhaseStrip";
import { ToolCard, type ToolView } from "./ToolCard";

export function UserBubble({
  text,
  pending,
}: {
  readonly text: string;
  readonly pending?: string;
}) {
  return (
    <div className="flex flex-col items-end">
      <div
        className={cn(
          "max-w-[85%] rounded-[18px] bg-bubble px-4 py-2.5 leading-relaxed break-words whitespace-pre-wrap max-[600px]:max-w-[92%]",
          pending !== undefined &&
            "border border-dashed border-border-strong bg-transparent opacity-65",
        )}
      >
        {text}
      </div>
      {pending !== undefined && <div className="mt-1 text-[11.5px] text-faint">{pending}</div>}
    </div>
  );
}

function AssistantRow({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex items-start gap-3.5 max-[600px]:gap-2.5">
      <span
        aria-hidden="true"
        className="mt-px grid size-[26px] shrink-0 place-items-center rounded-lg bg-primary-soft text-primary max-[600px]:hidden"
      >
        <Box className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">{children}</div>
    </div>
  );
}

function Notice({
  tone,
  children,
}: {
  readonly tone: "warn" | "err" | "accent";
  readonly children: ReactNode;
}) {
  return (
    <div
      role={tone === "err" ? "alert" : "status"}
      className={cn(
        "rounded-xl px-3 py-2.5 text-[12.5px] leading-normal",
        tone === "warn" && "bg-warn-soft text-warn",
        tone === "err" && "bg-err-soft text-err",
        tone === "accent" && "bg-primary-soft text-primary",
      )}
    >
      {children}
    </div>
  );
}

/** A saved assistant turn from the history. */
export function HistoryTurn({
  item,
}: {
  readonly item: Extract<HistoryItem, { kind: "assistant" }>;
}) {
  const tools: ToolView[] = item.tools.map((tool, index) => ({
    key: `${tool.callId}:${index}`,
    name: tool.name,
    // The database keeps no tool timing or error flag, so history shows neither.
    status: "unknown",
    durationS: null,
    arguments: tool.arguments,
    result: tool.result,
  }));
  return (
    <AssistantRow>
      {tools.length > 0 && <ToolCard tools={tools} />}
      {item.text !== "" && <Markdown text={item.text} />}
      {item.refusal !== null && (
        <Notice tone="warn">
          {copy.chat.refusal}
          {item.refusal}
        </Notice>
      )}
      {item.text !== "" && (
        <div className="flex gap-3 text-xs text-faint">
          <CopyButton text={item.text} label={copy.chat.copy} />
        </div>
      )}
    </AssistantRow>
  );
}

function outcomeLabel(run: LiveRun): { text: string; tone: "ok" | "warn" | "err" } | null {
  const { state } = run;
  if (!state.terminal) {
    return null;
  }
  if (state.status === "stopped") {
    return state.durable
      ? { text: copy.chat.stoppedSaved, tone: "warn" }
      : { text: copy.chat.stoppedEarly, tone: "warn" };
  }
  if (state.status === "failed") {
    return { text: copy.chat.failed, tone: "err" };
  }
  return state.durable && state.revision !== null
    ? { text: copy.chat.saved(state.revision), tone: "ok" }
    : null;
}

function errorText(error: string): string {
  return error in copy.errors
    ? copy.errors[error as keyof typeof copy.errors]
    : copy.unknownError(error);
}

/** A ring that empties as the retry backoff runs out. */
function RetryRing({ fraction }: { readonly fraction: number }) {
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const left = Math.min(1, Math.max(0, fraction));
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 -rotate-90">
      <circle
        cx="8"
        cy="8"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      <circle
        cx="8"
        cy="8"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - left)}
      />
    </svg>
  );
}

/** The run this page is following, as it streams. */
export function LiveTurn({
  run,
  onInspect,
}: {
  readonly run: LiveRun;
  readonly onInspect: () => void;
}) {
  const { state } = run;
  const now = useTicker(!state.terminal);
  const elapsed = (run.endedAt ?? now) - run.startedAt;
  const tools: ToolView[] = state.tools.map((tool, index) => ({
    key: `${tool.callId}:${index}`,
    name: tool.name,
    status: tool.status,
    durationS: tool.durationS,
    arguments: tool.arguments,
  }));
  const outcome = outcomeLabel(run);
  const retryLeft =
    state.retry === null ? 0 : state.retry.scheduledAt + state.retry.waitS * 1000 - now;
  return (
    <AssistantRow>
      {!state.terminal && <PhaseStrip state={state} elapsedMs={elapsed} />}
      {run.connection === "reconnecting" && <Notice tone="warn">{copy.chat.reconnecting}</Notice>}
      {run.resynced && !state.terminal && <Notice tone="accent">{copy.recovery.resynced}</Notice>}
      {state.retry !== null && (
        <Notice tone="warn">
          <span className="flex items-center gap-2">
            <RetryRing
              fraction={state.retry.waitS > 0 ? retryLeft / (state.retry.waitS * 1000) : 0}
            />
            <span>
              {copy.chat.retrying(state.retry.attempt, state.retry.maxAttempts, state.retry.reason)}
              {retryLeft > 0 && ` · ${copy.chat.retryIn(seconds(retryLeft))}`}
            </span>
          </span>
        </Notice>
      )}
      {(tools.length > 0 || state.generatingTool !== null) && (
        <ToolCard tools={tools} generating={state.generatingTool} />
      )}
      {state.staleText !== null && state.text === "" && (
        <div className="text-faint line-through opacity-60">
          <Markdown text={state.staleText} />
        </div>
      )}
      {state.text !== "" && (
        <div className={cn(state.phase === "writing" && "streaming")}>
          <Markdown text={state.text} />
        </div>
      )}
      {state.textTruncated && <Notice tone="warn">{copy.chat.truncated}</Notice>}
      {state.status === "partial" && <Notice tone="warn">{copy.chat.partial}</Notice>}
      {state.terminal && state.error !== null && (
        <Notice tone={state.reconciliationRequired ? "warn" : "err"}>
          {state.reconciliationRequired ? copy.chat.unconfirmed : errorText(state.error)}
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs text-faint">
        {outcome !== null && (
          <span
            className={cn(
              outcome.tone === "ok" && "text-ok",
              outcome.tone === "warn" && "text-warn",
              outcome.tone === "err" && "text-err",
            )}
          >
            {outcome.text}
          </span>
        )}
        {state.terminal && (
          <span className="tabular-nums">{copy.chat.elapsed(seconds(elapsed))}</span>
        )}
        {state.terminal && state.text !== "" && (
          <CopyButton text={state.text} label={copy.chat.copy} />
        )}
        <button type="button" className="hover:underline" onClick={onInspect}>
          {copy.chat.details}
        </button>
      </div>
    </AssistantRow>
  );
}
