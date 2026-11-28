import { useState } from "react";

import { copy } from "@/app/copy";
import { useToast } from "@/app/toasts";
import type { Session } from "@/api/types";
import { useRunManager } from "@/runs/RunsProvider";
import type { PendingTurn } from "@/runs/store";
import { cn } from "@/ui/cn";

import { UserBubble } from "./Turn";

function errorText(error: string | null): string {
  if (error === null) {
    return copy.chat.failed;
  }
  if (error === "not_committed") {
    return copy.recovery.notCommitted;
  }
  return error in copy.errors
    ? copy.errors[error as keyof typeof copy.errors]
    : copy.unknownError(error);
}

function Action({
  children,
  primary,
  disabled,
  onClick,
}: {
  readonly children: string;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={cn(
        "h-[26px] rounded-[7px] border border-current px-2.5 text-xs font-medium whitespace-nowrap disabled:opacity-50",
        primary === true && "border-primary bg-primary text-primary-foreground",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A turn that failed or whose save is unconfirmed, with what the user can do about it. */
export function PendingTurnView({
  session,
  turn,
  busy,
}: {
  readonly session: Session;
  readonly turn: PendingTurn;
  /** A run is going in this session, so nothing can be sent now. */
  readonly busy: boolean;
}) {
  const manager = useRunManager();
  const toast = useToast();
  const [checking, setChecking] = useState(false);

  const check = () => {
    setChecking(true);
    manager
      .checkCommit(session.id)
      .then(
        (result) => {
          const message =
            result.kind === "saved"
              ? copy.recovery.checkedSaved(result.revision)
              : result.kind === "not_saved"
                ? copy.recovery.checkedNotSaved
                : copy.recovery.undecided;
          toast.show({ message, tone: result.kind === "undecided" ? "error" : "default" });
        },
        () => {
          toast.show({ message: copy.recovery.checkFailed, tone: "error" });
        },
      )
      .finally(() => {
        setChecking(false);
      });
  };

  const unconfirmed = turn.kind === "unconfirmed";
  return (
    <div className="flex flex-col gap-2.5" data-pending={turn.kind}>
      {turn.text !== null && turn.kind !== "failed_saved" && (
        <UserBubble
          text={turn.text}
          {...(turn.kind === "unsent" ? { pending: copy.recovery.unsentLabel } : {})}
        />
      )}
      <div
        role={unconfirmed ? "status" : "alert"}
        className={cn(
          "flex flex-wrap items-start gap-2.5 rounded-xl px-3 py-2.5 text-[12.5px] leading-normal",
          unconfirmed ? "bg-warn-soft text-warn" : "bg-err-soft text-err",
        )}
      >
        <div className="min-w-0 flex-1">
          {unconfirmed ? (
            <>
              <b className="font-semibold">{copy.recovery.unconfirmedTitle}</b>
              <p className="mt-0.5 text-muted-foreground">{copy.recovery.unconfirmedBody}</p>
            </>
          ) : (
            errorText(turn.error)
          )}
        </div>
        <div className="flex shrink-0 gap-1.5">
          {unconfirmed ? (
            <Action primary disabled={checking} onClick={check}>
              {checking ? copy.recovery.checking : copy.recovery.check}
            </Action>
          ) : turn.text !== null ? (
            <>
              <Action
                primary
                disabled={busy}
                onClick={() => {
                  void manager.resend(session.id);
                }}
              >
                {copy.recovery.resend}
              </Action>
              {turn.kind === "unsent" && (
                <Action
                  onClick={() => {
                    manager.edit(session.id);
                  }}
                >
                  {copy.recovery.edit}
                </Action>
              )}
            </>
          ) : (
            <Action
              onClick={() => {
                manager.edit(session.id);
              }}
            >
              {copy.recovery.dismiss}
            </Action>
          )}
        </div>
      </div>
    </div>
  );
}
