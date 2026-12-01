import { createContext, useContext, type ReactNode } from "react";

import { GatewayClient } from "@/api/client";

const ClientContext = createContext<GatewayClient | null>(null);

export function ClientProvider({
  client,
  children,
}: {
  readonly client: GatewayClient;
  readonly children: ReactNode;
}) {
  return <ClientContext value={client}>{children}</ClientContext>;
}

export function useClient(): GatewayClient {
  const client = useContext(ClientContext);
  if (client === null) {
    throw new Error("useClient needs a ClientProvider");
  }
  return client;
}
