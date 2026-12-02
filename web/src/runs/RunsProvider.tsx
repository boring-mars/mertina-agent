import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";

import { useClient } from "@/app/client";
import { copy } from "@/app/copy";
import { useToast } from "@/app/toasts";
import { GatewayError, GatewayUnreachableError } from "@/api/errors";
import { sessionKeys } from "@/sessions/queries";

import { RunManager, type RunNotice } from "./manager";
import { createRunsStore, type LiveRun, type RunsState } from "./store";

const RunsContext = createContext<RunManager | null>(null);

function noticeText(notice: RunNotice): string {
  if (notice.kind === "not_sent") {
    return copy.run.notSent;
  }
  if (notice.kind === "follow_failed") {
    return copy.run.followFailed;
  }
  const { error } = notice;
  if (error instanceof GatewayError && error.code === "conflict") {
    return copy.run.sessionBusy;
  }
  if (error instanceof GatewayError && error.code === "unavailable") {
    return copy.run.gatewayBusy;
  }
  if (error instanceof GatewayUnreachableError) {
    return copy.run.unreachable;
  }
  return copy.run.startFailed;
}

export function RunsProvider({ children }: { readonly children: ReactNode }) {
  const client = useClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [manager] = useState(
    () =>
      new RunManager({
        client,
        store: createRunsStore(),
        onSettled: async () => {
          await queryClient.invalidateQueries({ queryKey: sessionKeys.all });
        },
        onNotice: (notice) => {
          toast.show({ message: noticeText(notice), tone: "error" });
        },
      }),
  );
  useEffect(
    () => () => {
      manager.dispose();
    },
    [manager],
  );
  return <RunsContext value={manager}>{children}</RunsContext>;
}

export function useRunManager(): RunManager {
  const manager = useContext(RunsContext);
  if (manager === null) {
    throw new Error("useRunManager needs a RunsProvider");
  }
  return manager;
}

export function useRuns<T>(select: (state: RunsState) => T): T {
  return useStore(useRunManager().store, select);
}

/** The run most recently started or attached in a session, if this page has one. */
export function useSessionRun(sessionId: string): LiveRun | undefined {
  return useRuns((state) => {
    const runId = state.latestBySession[sessionId];
    return runId === undefined ? undefined : state.runs[runId];
  });
}
