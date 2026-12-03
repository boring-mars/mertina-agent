import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { useClient } from "@/app/client";
import { copy } from "@/app/copy";
import type { Session } from "@/api/types";
import { useRunManager, useRuns, useSessionRun } from "@/runs/RunsProvider";
import { setQueued, setReturned } from "@/runs/store";
import { storeSession } from "@/sessions/queries";
import { EmptyIntro } from "@/sessions/Intro";
import { Button } from "@/ui/Button";
import { useQueryClient } from "@tanstack/react-query";

import { Composer } from "./Composer";
import { PendingTurnView } from "./PendingTurn";
import { buildHistory } from "./history";
import { useMessages } from "./queries";
import { HistoryTurn, LiveTurn, UserBubble } from "./Turn";

/** How close to the bottom (px) still counts as "following" the conversation. */
const FOLLOW_SLACK = 120;
const TITLE_CHARS = 20;

/** The conversation of one session: saved turns, the live run, and the message box. */
export function ChatView({
  session,
  offline,
  onInspect,
}: {
  readonly session: Session;
  readonly offline: boolean;
  readonly onInspect: () => void;
}) {
  const client = useClient();
  const queryClient = useQueryClient();
  const manager = useRunManager();
  const messages = useMessages(session.id, session.history_revision);
  const run = useSessionRun(session.id);
  const queued = useRuns((state) => state.queued[session.id]);
  const pending = useRuns((state) => state.pending[session.id]);
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  // A run found on the session (another tab, or before a reload) is followed here too.
  const activeRunId = session.active_run_id;
  useEffect(() => {
    if (activeRunId !== null) {
      manager.attach(activeRunId).catch(() => undefined);
    }
  }, [manager, activeRunId]);

  const history = useMemo(() => buildHistory(messages.data?.items ?? []), [messages.data]);
  const live = run !== undefined && !run.archived ? run : null;
  const active = live !== null && !live.state.terminal ? live : null;

  // Keep the newest content in view while the reader is at the bottom.
  const content = `${pending?.kind ?? ""}:${String(history.length)}:${live?.state.text.length ?? 0}:${live?.state.tools.length ?? 0}:${live?.state.phase ?? ""}:${queued ?? ""}`;
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element !== null && following.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [content]);

  const send = (text: string) => {
    if (session.message_count === 0 && session.title === copy.session.defaultTitle) {
      // Name a new conversation after its first message.
      const title = text.length > TITLE_CHARS ? `${text.slice(0, TITLE_CHARS)}…` : text;
      client.renameSession(session.id, title.replace(/\s+/g, " "), session.metadata_version).then(
        (renamed) => {
          storeSession(queryClient, renamed);
        },
        () => undefined,
      );
    }
    following.current = true;
    void manager.send(session.id, text);
  };

  const empty =
    history.length === 0 && live === null && pending === undefined && session.message_count === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        className="flex-1 overflow-y-auto px-4"
        onScroll={(event) => {
          const element = event.currentTarget;
          following.current =
            element.scrollHeight - element.scrollTop - element.clientHeight < FOLLOW_SLACK;
        }}
      >
        {empty ? (
          <EmptyIntro body={copy.session.emptyBody} />
        ) : (
          <div className="mx-auto flex max-w-[760px] flex-col gap-7 pt-7 pb-6">
            {messages.isError && (
              <div className="flex items-center gap-3 text-sm text-err">
                {copy.chat.loadFailed}
                <Button variant="outline" size="sm" onClick={() => void messages.refetch()}>
                  {copy.chat.retry}
                </Button>
              </div>
            )}
            {messages.isPending && session.message_count > 0 && (
              <p className="text-sm text-faint">{copy.chat.loading}</p>
            )}
            {history.map((item) =>
              item.kind === "user" ? (
                <UserBubble key={item.key} text={item.text} />
              ) : (
                <HistoryTurn key={item.key} item={item} />
              ),
            )}
            {pending !== undefined && (
              <PendingTurnView session={session} turn={pending} busy={active !== null} />
            )}
            {live !== null && live.userMessage !== null && <UserBubble text={live.userMessage} />}
            {live !== null && <LiveTurn run={live} onInspect={onInspect} />}
            {queued !== undefined && (
              <div className="flex flex-col items-end gap-1">
                <div className="w-full">
                  <UserBubble text={queued} pending={copy.composer.queued} />
                </div>
                <button
                  type="button"
                  className="text-[11.5px] text-primary hover:underline"
                  onClick={() => {
                    // Back into the message box, to edit or send later.
                    setQueued(manager.store, session.id, null);
                    setReturned(manager.store, session.id, queued);
                  }}
                >
                  {copy.composer.unqueue}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <Composer key={session.id} session={session} run={active} offline={offline} onSend={send} />
    </div>
  );
}
