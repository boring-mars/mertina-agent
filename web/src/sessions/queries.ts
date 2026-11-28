/**
 * Session data from the Gateway, cached with TanStack Query.
 *
 * The list is polled: quickly while any session has a run (so background progress and new
 * replies show up), slowly otherwise, and every few seconds while the Gateway is down so
 * the page reconnects on its own. Every list page also refreshes the per-session cache,
 * so the open session's title and counts stay in step with the sidebar.
 */

import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";

import { useClient } from "@/app/client";
import { GatewayError, GatewayUnreachableError } from "@/api/errors";
import type { Session, SessionCursor, SessionPage } from "@/api/types";

export const PAGE_SIZE = 50;
export const POLL_ACTIVE_MS = 2_000;
export const POLL_IDLE_MS = 5_000;
export const POLL_OFFLINE_MS = 5_000;

export const sessionKeys = {
  all: ["sessions"] as const,
  list: ["sessions", "list"] as const,
  detail: (sessionId: string) => ["sessions", "detail", sessionId] as const,
};

type ListData = InfiniteData<SessionPage, SessionCursor | null>;

export function listedSessions(data: InfiniteData<SessionPage> | undefined): Session[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

export function useSessionList() {
  const client = useClient();
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: sessionKeys.list,
    queryFn: async ({ pageParam }) => {
      const page = await client.listSessions({ limit: PAGE_SIZE, cursor: pageParam });
      for (const session of page.items) {
        queryClient.setQueryData(sessionKeys.detail(session.id), session);
      }
      return page;
    },
    initialPageParam: null as SessionCursor | null,
    getNextPageParam: (last) => last.next_cursor,
    retry: false,
    refetchInterval: (query) => {
      if (query.state.error !== null) {
        return POLL_OFFLINE_MS;
      }
      const active = listedSessions(query.state.data).some(
        (session) => session.active_run_id !== null,
      );
      return active ? POLL_ACTIVE_MS : POLL_IDLE_MS;
    },
  });
}

export function useSession(sessionId: string) {
  const client = useClient();
  return useQuery({
    queryKey: sessionKeys.detail(sessionId),
    queryFn: () => client.getSession(sessionId),
    retry: (failures, error) =>
      !(error instanceof GatewayError && error.status === 404) && failures < 2,
  });
}

/** Replace one session in every cached list page and in its detail entry. */
export function storeSession(queryClient: QueryClient, session: Session): void {
  queryClient.setQueryData(sessionKeys.detail(session.id), session);
  queryClient.setQueryData<ListData>(sessionKeys.list, (data) =>
    data === undefined
      ? data
      : {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === session.id ? session : item)),
          })),
        },
  );
}

/** Drop a deleted session from the caches. */
export function forgetSession(queryClient: QueryClient, sessionId: string): void {
  queryClient.removeQueries({ queryKey: sessionKeys.detail(sessionId) });
  queryClient.setQueryData<ListData>(sessionKeys.list, (data) =>
    data === undefined
      ? data
      : {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== sessionId),
          })),
        },
  );
}

export type ConnectionStatus = "connecting" | "online" | "offline" | "storage" | "error";

/** How the Gateway is doing, judged by the last session-list request. */
export function connectionStatus(error: Error | null, hasData: boolean): ConnectionStatus {
  if (error === null) {
    return hasData ? "online" : "connecting";
  }
  if (error instanceof GatewayUnreachableError) {
    return "offline";
  }
  if (error instanceof GatewayError && error.code === "storage_unavailable") {
    return "storage";
  }
  return "error";
}
