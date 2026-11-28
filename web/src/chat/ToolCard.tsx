import { Check, ChevronDown, LoaderCircle, X } from "lucide-react";
import { useState } from "react";

import { copy } from "@/app/copy";
import { cn } from "@/ui/cn";

import { argumentSummary, prettyJson } from "./format";

export interface ToolView {
  readonly key: string;
  readonly name: string;
  readonly status: "running" | "ok" | "error" | "unknown";
  readonly durationS: number | null;
  /** Parsed arguments, raw argument text, `null` when withheld, `undefined` when unknown. */
  readonly arguments: unknown;
  readonly result?: string | null;
}

function StatusIcon({ status }: { readonly status: ToolView["status"] }) {
  if (status === "running") {
    return <LoaderCircle className="size-3.5 animate-spin text-primary" aria-hidden="true" />;
  }
  if (status === "error") {
    return <X className="size-3.5 text-err" aria-hidden="true" />;
  }
  return <Check className="size-3.5 text-ok" aria-hidden="true" />;
}

/**
 * The tool calls of one turn. Open while any call runs; collapsed once all succeeded;
 * a failed call keeps it open, so the error stays visible. The user can toggle it.
 */
export function ToolCard({
  tools,
  generating,
}: {
  readonly tools: readonly ToolView[];
  /** The tool the model is still writing a call for. */
  readonly generating?: string | null;
}) {
  const running = tools.filter((tool) => tool.status === "running").length;
  const errors = tools.filter((tool) => tool.status === "error").length;
  const automatic = running > 0 || errors > 0 || (generating ?? null) !== null;
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? automatic;
  const longest = Math.max(0, ...tools.map((tool) => tool.durationS ?? 0));

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface" data-open={open}>
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-muted-foreground hover:bg-subtle"
        onClick={() => {
          setChoice(!open);
        }}
      >
        {running > 0 || generating ? (
          <LoaderCircle className="size-3.5 animate-spin text-primary" aria-hidden="true" />
        ) : errors > 0 ? (
          <X className="size-3.5 text-err" aria-hidden="true" />
        ) : (
          <Check className="size-3.5 text-ok" aria-hidden="true" />
        )}
        <span>
          {tools.length === 0 && generating
            ? copy.tools.preparing(generating)
            : copy.tools.summary(tools.length, running)}
          {errors > 0 && <span className="text-err"> · {copy.tools.errors(errors)}</span>}
          {running === 0 && longest > 0 && (
            <span className="font-mono text-[11.5px] text-faint"> · {longest.toFixed(2)}s</span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("ml-auto size-3.5 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <ul className="border-t border-border">
          {tools.map((tool) => (
            <ToolRow key={tool.key} tool={tool} />
          ))}
          {tools.length > 0 && generating && (
            <li className="px-3 py-2 text-[12.5px] text-faint">
              {copy.tools.preparing(generating)}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function ToolRow({ tool }: { readonly tool: ToolView }) {
  const [expanded, setExpanded] = useState(false);
  const summary =
    tool.arguments === null
      ? copy.tools.withheld
      : tool.arguments === undefined
        ? ""
        : argumentSummary(tool.arguments);
  return (
    <li className="border-border text-[12.5px] [&+&]:border-t">
      <button
        type="button"
        aria-expanded={expanded}
        className="grid w-full grid-cols-[auto_auto_1fr_auto] items-center gap-2.5 px-3 py-2 text-left hover:bg-subtle"
        onClick={() => {
          setExpanded(!expanded);
        }}
      >
        <StatusIcon status={tool.status} />
        <span
          className={cn(
            "rounded-[5px] px-1.5 py-px font-mono text-[11.5px]",
            tool.status === "running" && "bg-primary-soft text-primary",
            tool.status === "ok" && "bg-ok-soft text-ok",
            tool.status === "error" && "bg-err-soft text-err",
            tool.status === "unknown" && "bg-subtle text-muted-foreground",
          )}
        >
          {tool.name}
        </span>
        <span className="truncate font-mono text-[11.5px] text-faint">{summary}</span>
        <span className="font-mono text-[11.5px] text-faint">
          {tool.status === "running"
            ? copy.tools.running
            : tool.durationS === null
              ? ""
              : `${tool.durationS.toFixed(2)}s`}
        </span>
      </button>
      {expanded && (
        <div className="grid gap-2 px-3 pb-3">
          {tool.arguments !== undefined && (
            <Detail label={copy.tools.arguments}>
              {tool.arguments === null ? copy.tools.withheld : prettyJson(tool.arguments)}
            </Detail>
          )}
          {tool.result !== undefined && (
            <Detail label={copy.tools.result}>
              {tool.result === null ? copy.tools.noResult : prettyJson(tool.result)}
            </Detail>
          )}
        </div>
      )}
    </li>
  );
}

function Detail({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-[11.5px] text-faint">{label}</span>
      <pre className="max-h-64 overflow-auto rounded-lg bg-subtle px-2.5 py-2 font-mono text-[11.5px] leading-normal break-all whitespace-pre-wrap text-muted-foreground">
        {children}
      </pre>
    </div>
  );
}
