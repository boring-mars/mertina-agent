import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { GatewayClient } from "@/api/client";
import { RunsProvider } from "@/runs/RunsProvider";
import { SessionsProvider } from "@/sessions/SessionsProvider";

import { AppShell } from "./AppShell";
import { ClientProvider } from "./client";
import { ToastProvider } from "./toasts";

export interface AppProps {
  readonly client?: GatewayClient;
  readonly queryClient?: QueryClient;
  /** Undo window for deleting a session, in milliseconds. */
  readonly undoMs?: number;
}

const defaultClient = new GatewayClient();

export function App({ client = defaultClient, queryClient, undoMs }: AppProps) {
  const [queries] = useState(() => queryClient ?? new QueryClient());
  return (
    <ClientProvider client={client}>
      <QueryClientProvider client={queries}>
        <ToastProvider>
          <SessionsProvider {...(undoMs === undefined ? {} : { undoMs })}>
            <RunsProvider>
              <AppShell />
            </RunsProvider>
          </SessionsProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ClientProvider>
  );
}
