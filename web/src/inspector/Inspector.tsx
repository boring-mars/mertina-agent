import { X } from "lucide-react";
import { useState } from "react";

import { copy } from "@/app/copy";
import { useTicker } from "@/app/useTicker";
import { seconds, prettyJson } from "@/chat/format";
import type { LiveRun } from "@/runs/store";
import { cn } from "@/ui/cn";

type Tab = "run" | "events";

/** The right-hand panel: the open session's latest run, and its raw event stream. */
export function Inspector({
  run,
  onClose,
}: {
  readonly run: LiveRun | undefined;
  readonly onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("run");
  return (
    <aside
      aria-label={copy.inspector.label}
      className="flex w-[340px] shrink-0 flex-col border-l border-border bg-sidebar max-[1180px]:absolute max-[1180px]:inset-y-0 max-[1180px]:right-0 max-[1180px]:z-30 max-[1180px]:shadow-overlay max-[600px]:w-full"
    >
      <div className="flex h-[52px] items-center gap-1 border-b border-border px-3">
        <div role="tablist" aria-label={copy.inspector.label} className="flex gap-1">
          {(["run", "events"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={cn(
                "rounded-lg px-2.5 py-1 text-[12.5px] text-muted-foreground hover:bg-hover",
                tab === name && "bg-hover font-medium text-text",
              )}
              onClick={() => {
                setTab(name);
              }}
            >
              {name === "run" ? copy.inspector.runTab : copy.inspector.eventsTab}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={copy.inspector.close}
          className="ml-auto grid size-[30px] place-items-center rounded-lg text-muted-foreground hover:bg-hover hover:text-text"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      <div
        role="tabpanel"
        className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-3 text-[12.5px]"
      >
        {run === undefined ? (
          <p className="leading-relaxed text-faint">{copy.inspector.none}</p>
        ) : tab === "run" ? (
          <RunPanel run={run} />
        ) : (
          <EventsPanel run={run} />
        )}
      </div>
    </aside>
  );
}

function Card({ title, children }: { readonly title: string; readonly children: React.ReactNode }) {
  return (
    <section className="grid gap-2 rounded-xl border border-border bg-surface p-3">
      <h3 className="text-[12.5px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function RunPanel({ run }: { readonly run: LiveRun }) {
  const { state } = run;
  const now = useTicker(!state.terminal, 250);
  const rows: [string, string][] = [
    ["run_id", state.runId],
    ["status", state.status],
    ["durable", String(state.durable)],
    ["revision", state.revision === null ? "—" : String(state.revision)],
    ["error", state.error ?? "—"],
    ["last_event_id", String(state.lastEventId)],
    ["elapsed", `${seconds((run.endedAt ?? now) - run.startedAt)}s`],
  ];
  const first = state.timeline[0]?.at ?? run.startedAt;
  return (
    <>
      <Card title={copy.inspector.status}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1">
          {rows.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-faint">{key}</dt>
              <dd className="text-right font-mono text-[11.5px] break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {state.timeline.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="px-0.5 text-[11.5px] font-medium text-faint">{copy.inspector.timeline}</h3>
          <ol className="grid">
            {state.timeline
              .filter(
                (entry, index, all) =>
                  entry.type !== "text.delta" || all[index - 1]?.type !== "text.delta",
              )
              .map((entry) => (
                <li key={entry.eventId} className="grid grid-cols-[54px_1fr] gap-2 py-0.5">
                  <span className="text-right font-mono text-[11px] text-faint">
                    +{((entry.at - first) / 1000).toFixed(2)}
                  </span>
                  <span className="font-mono text-[11.5px] text-muted-foreground">
                    {entry.type}
                  </span>
                </li>
              ))}
          </ol>
        </section>
      )}
      {state.tools.length > 0 && (
        <section className="grid gap-2">
          <h3 className="px-0.5 text-[11.5px] font-medium text-faint">
            {copy.inspector.tools(state.tools.length)}
          </h3>
          {state.tools.map((tool, index) => (
            <Card key={`${tool.callId}:${index}`} title={tool.name}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1">
                <dt className="text-faint">call_id</dt>
                <dd className="text-right font-mono text-[11.5px] break-all">{tool.callId}</dd>
                <dt className="text-faint">status</dt>
                <dd className="text-right font-mono text-[11.5px]">{tool.status}</dd>
                <dt className="text-faint">duration</dt>
                <dd className="text-right font-mono text-[11.5px]">
                  {tool.durationS === null ? "—" : `${tool.durationS.toFixed(2)}s`}
                </dd>
              </dl>
              {tool.arguments !== undefined && (
                <pre className="rounded-lg bg-subtle px-2.5 py-2 font-mono text-[11.5px] break-all whitespace-pre-wrap">
                  {tool.arguments === null ? copy.tools.withheld : prettyJson(tool.arguments)}
                </pre>
              )}
            </Card>
          ))}
        </section>
      )}
    </>
  );
}

function EventsPanel({ run }: { readonly run: LiveRun }) {
  const [hideDeltas, setHideDeltas] = useState(true);
  const events = run.events.filter((event) => !hideDeltas || event.type !== "text.delta");
  return (
    <>
      <label className="flex items-center justify-between gap-2 text-muted-foreground">
        <span>{copy.inspector.hideDeltas}</span>
        <input
          type="checkbox"
          checked={hideDeltas}
          className="accent-primary"
          onChange={(event) => {
            setHideDeltas(event.target.checked);
          }}
        />
      </label>
      {events.length === 0 ? (
        <p className="text-faint">{copy.inspector.noEvents}</p>
      ) : (
        <ol className="grid gap-1.5">
          {events.map((event) => (
            <li
              key={event.eventId}
              className="grid gap-0.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px]"
            >
              <span className="flex justify-between gap-2">
                <span className="text-primary">{event.type}</span>
                <span className="text-faint">#{event.eventId}</span>
              </span>
              <span className="break-all text-muted-foreground">{JSON.stringify(event.data)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
