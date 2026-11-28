import { useState } from "react";

import { copy } from "@/app/copy";
import { navigate } from "@/app/routing";
import { GatewayError } from "@/api/errors";
import type { Session } from "@/api/types";
import { Button } from "@/ui/Button";

import { ChatView } from "@/chat/ChatView";

import { Centered } from "./Intro";
import { RenameInput } from "./RenameInput";
import { useSession } from "./queries";
import { useSessions } from "./SessionsProvider";

/** The header title of the open session; click to rename. */
export function SessionTitle({ session }: { readonly session: Session }) {
  const { renameSession } = useSessions();
  const [renaming, setRenaming] = useState(false);
  if (renaming) {
    return (
      <RenameInput
        value={session.title}
        label={copy.sidebar.renameField}
        className="w-[min(420px,100%)] text-sm font-semibold"
        onDone={(title) => {
          setRenaming(false);
          if (title !== null) {
            void renameSession(session, title);
          }
        }}
      />
    );
  }
  return (
    <div className="flex min-w-0 items-baseline gap-2.5">
      <h1 className="min-w-0">
        <button
          type="button"
          title={copy.session.renameHint}
          className="block max-w-full truncate rounded-md px-1.5 py-0.5 text-left text-sm font-semibold hover:bg-hover"
          onClick={() => {
            setRenaming(true);
          }}
        >
          {session.title}
        </button>
      </h1>
      <span className="text-xs whitespace-nowrap text-faint tabular-nums max-[860px]:hidden">
        {copy.session.meta(session.history_revision, session.message_count)}
      </span>
    </div>
  );
}

/** The main area for one session: its conversation, or why it cannot be shown. */
export function SessionView({
  sessionId,
  offline,
  onInspect,
}: {
  readonly sessionId: string;
  readonly offline: boolean;
  readonly onInspect: () => void;
}) {
  const query = useSession(sessionId);
  const { sessions } = useSessions();
  if (query.error instanceof GatewayError && query.error.status === 404) {
    const latest = sessions.find((session) => session.id !== sessionId);
    return (
      <Centered>
        <p className="text-muted-foreground">{copy.session.notFound}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            navigate(latest === undefined ? "/" : `/sessions/${latest.id}`, { replace: true });
          }}
        >
          {copy.session.backToList}
        </Button>
      </Centered>
    );
  }
  const session = query.data;
  if (session === undefined) {
    return null;
  }
  return <ChatView session={session} offline={offline} onInspect={onInspect} />;
}
