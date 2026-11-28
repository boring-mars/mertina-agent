import { copy } from "@/app/copy";
import type { RunPhase, RunState } from "@/runs/reducer";
import { cn } from "@/ui/cn";

import { seconds } from "./format";

const STEPS = ["queued", "thinking", "tools", "writing", "saving"] as const;
type Step = (typeof STEPS)[number];

function stepOf(phase: RunPhase): Step {
  return phase === "retrying" ? "thinking" : phase === "done" ? "saving" : phase;
}

/** Where the run is: queued → thinking → tools → writing → saving, with its clock. */
export function PhaseStrip({
  state,
  elapsedMs,
}: {
  readonly state: RunState;
  readonly elapsedMs: number;
}) {
  const now = stepOf(state.phase);
  const index = STEPS.indexOf(now);
  const usedTools = state.tools.length > 0 || state.phase === "tools";
  const warn = state.phase === "retrying" || state.stopRequested;
  const label = state.stopRequested ? copy.phaseNow.stopping : copy.phaseNow[state.phase];
  return (
    <div
      className="flex flex-wrap items-center gap-1 text-xs text-faint"
      role="status"
      aria-label={label}
    >
      {STEPS.filter((step) => step !== "tools" || usedTools).map((step, position, shown) => {
        const done = STEPS.indexOf(step) < index;
        const current = step === now;
        return (
          <span key={step} className="inline-flex items-center gap-1">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5",
                done && "text-muted-foreground",
                current && !warn && "bg-primary-soft font-medium text-primary",
                current && warn && "bg-warn-soft font-medium text-warn",
              )}
            >
              {current && (
                <span
                  aria-hidden="true"
                  className="size-1.5 animate-pulse rounded-full bg-current"
                />
              )}
              {current ? label : copy.phases[step]}
            </span>
            {position < shown.length - 1 && <span className="text-border-strong">›</span>}
          </span>
        );
      })}
      <span className="ml-auto font-mono text-[11.5px] tabular-nums">{seconds(elapsedMs)}s</span>
    </div>
  );
}
