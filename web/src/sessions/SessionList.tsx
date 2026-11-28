import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";

import { copy } from "@/app/copy";
import { sessionPath } from "@/app/routing";
import type { Session } from "@/api/types";
import { cn } from "@/ui/cn";

import { RenameInput } from "./RenameInput";
import { useSessions } from "./SessionsProvider";
import { groupSessions, relativeTime } from "./time";

export function SessionList({
  currentId,
  now,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  readonly currentId: string | null;
  readonly now: Date;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: () => void;
}) {
  const { sessions } = useSessions();
  return (
    <nav
      aria-label={copy.sidebar.label}
      className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-2 pt-1 pb-3"
    >
      {groupSessions(sessions, now).map(({ group, sessions: items }) => (
        <section key={group} aria-label={copy.groups[group]} className="flex flex-col gap-px">
          <h2 className="px-2 py-1 text-[11.5px] font-medium tracking-wide text-faint">
            {copy.groups[group]}
          </h2>
          <ul className="flex flex-col gap-px">
            {items.map((session) => (
              <SessionItem
                key={session.id}
                session={session}
                current={session.id === currentId}
                now={now}
              />
            ))}
          </ul>
        </section>
      ))}
      {hasMore && (
        <button
          type="button"
          className="mx-2 rounded-lg py-1.5 text-xs text-muted-foreground hover:bg-hover"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? copy.sidebar.loading : copy.sidebar.loadMore}
        </button>
      )}
    </nav>
  );
}

function SessionItem({
  session,
  current,
  now,
}: {
  readonly session: Session;
  readonly current: boolean;
  readonly now: Date;
}) {
  const { unread, openSession, renameSession, deleteSession } = useSessions();
  const [renaming, setRenaming] = useState(false);
  const running = session.active_run_id !== null;
  const isUnread = !running && unread.has(session.id);

  if (renaming) {
    return (
      <li className="px-1 py-0.5">
        <RenameInput
          value={session.title}
          label={copy.sidebar.renameField}
          className="w-full text-[13px]"
          onDone={(title) => {
            setRenaming(false);
            if (title !== null) {
              void renameSession(session, title);
            }
          }}
        />
      </li>
    );
  }

  return (
    <li
      className={cn(
        "group relative flex items-center rounded-[9px] hover:bg-hover",
        current && "bg-hover",
      )}
    >
      <a
        href={sessionPath(session.id)}
        aria-current={current ? "page" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 py-[7px] pr-2 pl-2.5"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
            return;
          }
          event.preventDefault();
          openSession(session.id);
        }}
        onKeyDown={(event) => {
          if (event.key === "F2") {
            event.preventDefault();
            setRenaming(true);
          }
        }}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-2 shrink-0 rounded-full",
            running && "animate-pulse bg-primary",
            isUnread && "bg-primary",
          )}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span
            className={cn(
              "truncate text-[13px] text-muted-foreground",
              current && "font-medium text-text",
            )}
          >
            {session.title}
          </span>
          <span
            className={cn(
              "truncate text-[11.5px] text-faint",
              running && "text-primary",
              isUnread && "font-medium text-text",
            )}
          >
            {running
              ? copy.status.running
              : isUnread
                ? copy.status.unread
                : relativeTime(session.updated_at_us, now)}
          </span>
        </span>
      </a>
      <span className="mr-1 hidden gap-0.5 group-focus-within:flex group-hover:flex">
        <button
          type="button"
          aria-label={copy.sidebar.rename}
          title={copy.sidebar.rename}
          className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-border hover:text-text"
          onClick={() => {
            setRenaming(true);
          }}
        >
          <Pencil className="size-3" />
        </button>
        <button
          type="button"
          aria-label={copy.sidebar.delete}
          title={running ? copy.sidebar.deleteBlocked : copy.sidebar.delete}
          disabled={running}
          className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-border hover:text-text disabled:opacity-40"
          onClick={() => {
            deleteSession(session);
          }}
        >
          <Trash2 className="size-3" />
        </button>
      </span>
    </li>
  );
}
