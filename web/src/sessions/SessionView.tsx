import { Box } from "lucide-react";
import { useState } from "react";

import { copy } from "@/app/copy";
import { navigate } from "@/app/routing";
import { GatewayError } from "@/api/errors";
import type { Session } from "@/api/types";
import { Button } from "@/ui/Button";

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

function Centered({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[760px] flex-col items-center gap-5 px-4 pt-16 pb-6 text-center">
      {children}
    </div>
  );
}

export function EmptyIntro({ body }: { readonly body: string }) {
  return (
    <Centered>
      <span
        aria-hidden="true"
        className="grid size-[46px] place-items-center rounded-[14px] bg-primary-soft text-primary"
      >
        <Box className="size-[22px]" />
      </span>
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-balance">
          {copy.session.emptyTitle}
        </h2>
        <p className="mx-auto mt-1.5 max-w-[420px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </Centered>
  );
}

/** The main area for one session. The conversation itself arrives in CP4. */
export function SessionView({ sessionId }: { readonly sessionId: string }) {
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
  if (session.message_count === 0) {
    return <EmptyIntro body={copy.session.emptyBody} />;
  }
  return (
    <Centered>
      <p className="text-muted-foreground">{copy.session.historyPending}</p>
    </Centered>
  );
}
