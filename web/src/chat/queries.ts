import { useQuery } from "@tanstack/react-query";

import { useClient } from "@/app/client";
import type { StoredMessage } from "@/api/types";

/** Largest page the Gateway serves. */
const MESSAGE_PAGE = 100;

export const messageKeys = {
  /** Keyed by revision too, so a turn committed elsewhere loads as soon as the list shows it. */
  session: (sessionId: string, revision: number) =>
    ["sessions", "messages", sessionId, revision] as const,
};

/**
 * All saved messages of a session. Every page after the first reads up to the first
 * page's `through`, so a turn committed while loading cannot tear the history.
 */
export function useMessages(sessionId: string, revision: number) {
  const client = useClient();
  return useQuery({
    queryKey: messageKeys.session(sessionId, revision),
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const first = await client.readMessages(sessionId, { limit: MESSAGE_PAGE });
      const items: StoredMessage[] = [...first.items];
      let after = first.next_after;
      while (after !== null) {
        const page = await client.readMessages(sessionId, {
          after,
          limit: MESSAGE_PAGE,
          through: first.through,
        });
        items.push(...page.items);
        after = page.next_after;
      }
      return { items, through: first.through };
    },
  });
}
