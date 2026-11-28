import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { copy } from "@/app/copy";
import { readPreference, writePreference } from "@/app/storage";
import { useToast } from "@/app/toasts";
import type { Session } from "@/api/types";
import { useRunManager, useRuns } from "@/runs/RunsProvider";
import { setQueued, setReturned, type LiveRun } from "@/runs/store";
import { cn } from "@/ui/cn";

const draftKey = (sessionId: string) => `draft:${sessionId}`;
const MAX_HEIGHT = 200;

/**
 * The message box. Enter sends, Shift+Enter adds a line, and Escape stops a running turn.
 * While a turn runs, Enter queues the text instead (one message at most), and the send
 * button becomes a stop button. Drafts are kept per session in this browser.
 */
export function Composer({
  session,
  run,
  offline,
  onSend,
}: {
  readonly session: Session;
  readonly run: LiveRun | null;
  readonly offline: boolean;
  readonly onSend: (text: string) => void;
}) {
  const manager = useRunManager();
  const toast = useToast();
  const queued = useRuns((state) => state.queued[session.id]);
  const [text, setText] = useState(() => {
    const returned = manager.store.getState().returned[session.id];
    const draft = readPreference(draftKey(session.id)) ?? "";
    return returned === undefined ? draft : [returned, draft].filter(Boolean).join("\n\n");
  });
  const input = useRef<HTMLTextAreaElement>(null);
  const running = run !== null;

  // Text handed back by the run manager (a message that was not sent) lands here.
  useEffect(() => {
    const take = () => {
      const returned = manager.store.getState().returned[session.id];
      if (returned !== undefined) {
        setReturned(manager.store, session.id, null);
        return returned;
      }
      return null;
    };
    take();
    return manager.store.subscribe(() => {
      const returned = take();
      if (returned !== null) {
        setText((current) => (current.trim() === "" ? returned : `${returned}\n\n${current}`));
        input.current?.focus();
      }
    });
  }, [manager, session.id]);

  useEffect(() => {
    writePreference(draftKey(session.id), text === "" ? null : text);
  }, [session.id, text]);

  useEffect(() => {
    const element = input.current;
    if (element !== null) {
      element.style.height = "auto";
      element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
    }
  }, [text]);

  const stop = () => {
    if (run !== null && !run.state.stopRequested) {
      manager.stop(run.state.runId).catch(() => {
        toast.show({ message: copy.toast.failed, tone: "error" });
      });
    }
  };

  const primary = () => {
    const message = text.trim();
    if (running) {
      if (message === "") {
        stop();
      } else if (queued === undefined) {
        setQueued(manager.store, session.id, message);
        setText("");
        toast.show({ message: copy.composer.queuedToast });
      }
      return;
    }
    if (message === "" || offline) {
      return;
    }
    setText("");
    onSend(message);
  };

  const hint = offline
    ? copy.composer.offline
    : running
      ? queued === undefined
        ? copy.composer.hintRunning
        : copy.composer.hintQueued
      : copy.composer.hint;
  const showStop = running && (text.trim() === "" || queued !== undefined);

  return (
    <div className="px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
      <div className="mx-auto max-w-[760px] rounded-[18px] border border-border-strong bg-surface shadow-card focus-within:border-primary">
        <textarea
          ref={input}
          rows={1}
          aria-label={copy.composer.label}
          placeholder={
            session.message_count > 0 ? copy.composer.placeholderNext : copy.composer.placeholder
          }
          value={text}
          className="block max-h-[200px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 leading-relaxed outline-none"
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              primary();
            } else if (event.key === "Escape" && running) {
              event.preventDefault();
              stop();
            }
          }}
        />
        <div className="flex items-center gap-2 px-3 pb-2.5">
          <span className="ml-auto text-xs text-faint max-[600px]:hidden">{hint}</span>
          {showStop ? (
            <button
              type="button"
              aria-label={copy.composer.stop}
              title={copy.composer.stop}
              disabled={run.state.stopRequested}
              className="grid size-8 place-items-center rounded-full bg-text text-canvas disabled:opacity-50"
              onClick={stop}
            >
              <Square className="size-3 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              aria-label={running ? copy.composer.queue : copy.composer.send}
              title={running ? copy.composer.queue : copy.composer.send}
              disabled={text.trim() === "" || (offline && !running)}
              className={cn(
                "grid size-8 place-items-center rounded-full bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-40",
              )}
              onClick={primary}
            >
              <ArrowUp className="size-4" strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
