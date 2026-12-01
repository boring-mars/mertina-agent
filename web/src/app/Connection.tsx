import { AlertTriangle, RefreshCw } from "lucide-react";

import type { ConnectionStatus } from "@/sessions/queries";
import { cn } from "@/ui/cn";

import { copy } from "./copy";

const LABEL: Record<ConnectionStatus, string> = {
  connecting: copy.gateway.connecting,
  online: copy.gateway.online,
  offline: copy.gateway.offline,
  storage: copy.gateway.storageChip,
  error: copy.gateway.errorChip,
};

/** The sidebar footer row: Gateway address and whether it answers. */
export function ConnectionRow({ status }: { readonly status: ConnectionStatus }) {
  const ok = status === "online";
  return (
    <div className="flex items-center gap-2 text-muted-foreground" role="status">
      <span
        aria-hidden="true"
        className={cn("size-[7px] shrink-0 rounded-full", ok ? "bg-ok" : "bg-warn")}
      />
      <span className="truncate font-mono text-[11.5px]">{window.location.host}</span>
      <span className={cn("ml-auto shrink-0", ok ? "text-ok" : "text-warn")}>{LABEL[status]}</span>
    </div>
  );
}

/** The header chip shown only while something is wrong with the Gateway. */
export function ConnectionChip({
  status,
  onRetry,
}: {
  readonly status: ConnectionStatus;
  readonly onRetry: () => void;
}) {
  if (status === "online") {
    return null;
  }
  if (status === "connecting") {
    return (
      <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-warn-soft px-2.5 text-xs font-medium whitespace-nowrap text-warn">
        <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
        {copy.gateway.connecting}
      </span>
    );
  }
  return (
    <span
      className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-warn-soft px-2.5 text-xs font-medium whitespace-nowrap text-warn"
      title={status === "offline" ? copy.gateway.offlineHint : undefined}
    >
      <AlertTriangle className="size-3.5" aria-hidden="true" />
      <span className="max-[860px]:hidden">
        {status === "offline" ? copy.gateway.offlineChip : LABEL[status]}
      </span>
      <button type="button" className="underline underline-offset-2" onClick={onRetry}>
        {copy.gateway.retry}
      </button>
    </span>
  );
}
