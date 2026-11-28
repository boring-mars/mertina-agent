/**
 * Session actions shared by the sidebar, the header and the command palette: create,
 * rename, delete with an undo window, and "new reply" tracking for background runs.
 */

import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useClient } from "@/app/client";
import { copy } from "@/app/copy";
import { navigate, sessionPath, useRoute } from "@/app/routing";
import { useToast } from "@/app/toasts";
import { GatewayError } from "@/api/errors";
import type { Session } from "@/api/types";

import {
  forgetSession,
  listedSessions,
  sessionKeys,
  storeSession,
  useSessionList,
} from "./queries";
import { activeRuns, finishedRuns, type ActiveRuns } from "./runs";

/** How long a deleted session can be restored before the DELETE is sent. */
export const UNDO_DELETE_MS = 5_000;

interface PendingDelete {
  readonly session: Session;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface SessionsApi {
  /** Loaded sessions, most recent first, without the one waiting to be deleted. */
  readonly sessions: readonly Session[];
  readonly pendingDeleteId: string | null;
  readonly unread: ReadonlySet<string>;
  readonly createSession: () => Promise<void>;
  readonly renameSession: (session: Session, title: string) => Promise<void>;
  readonly deleteSession: (session: Session) => void;
  readonly openSession: (sessionId: string) => void;
}

const SessionsContext = createContext<SessionsApi | null>(null);

export function SessionsProvider({
  children,
  undoMs = UNDO_DELETE_MS,
}: {
  readonly children: ReactNode;
  readonly undoMs?: number;
}) {
  const client = useClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const route = useRoute();
  const list = useSessionList();
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const pendingRef = useRef<PendingDelete | null>(null);
  const [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  const previousRuns = useRef<ActiveRuns | null>(null);
  const currentId = route.name === "session" ? route.sessionId : null;

  const all = useMemo(() => listedSessions(list.data), [list.data]);
  const sessions = useMemo(
    () => all.filter((session) => session.id !== pending?.session.id),
    [all, pending],
  );

  const openSession = useCallback((sessionId: string) => {
    setUnread((current) => {
      if (!current.has(sessionId)) {
        return current;
      }
      const next = new Set(current);
      next.delete(sessionId);
      return next;
    });
    navigate(sessionPath(sessionId));
  }, []);

  // Opening a session by URL also counts as reading it. Adjusting state during render
  // (rather than in an effect) avoids rendering the stale unread mark first.
  const [seenId, setSeenId] = useState(currentId);
  if (seenId !== currentId) {
    setSeenId(currentId);
    if (currentId !== null && unread.has(currentId)) {
      const next = new Set(unread);
      next.delete(currentId);
      setUnread(next);
    }
  }

  // A run that ended in a session the user is not looking at becomes a "new reply".
  useEffect(() => {
    if (list.data === undefined) {
      return;
    }
    const previous = previousRuns.current;
    previousRuns.current = activeRuns(all);
    if (previous === null) {
      return;
    }
    const finished = finishedRuns(previous, all).filter((id) => id !== currentId);
    if (finished.length === 0) {
      return;
    }
    setUnread((current) => new Set([...current, ...finished]));
    for (const id of finished) {
      const session = all.find((item) => item.id === id);
      if (session !== undefined) {
        toast.show({
          message: copy.toast.newReply(session.title),
          action: {
            label: copy.toast.view,
            onClick: () => {
              openSession(id);
            },
          },
        });
      }
    }
  }, [all, list.data, currentId, toast, openSession]);

  const createSession = useCallback(async () => {
    // Reuse an untouched new session instead of piling up empty ones.
    const blank = sessions.find(
      (session) => session.message_count === 0 && session.title === copy.session.defaultTitle,
    );
    if (blank !== undefined) {
      openSession(blank.id);
      return;
    }
    try {
      const session = await client.createSession(copy.session.defaultTitle);
      queryClient.setQueryData(sessionKeys.detail(session.id), session);
      openSession(session.id);
      await queryClient.invalidateQueries({ queryKey: sessionKeys.list });
    } catch {
      toast.show({ message: copy.toast.failed, tone: "error" });
    }
  }, [client, queryClient, sessions, toast, openSession]);

  const renameSession = useCallback(
    async (session: Session, title: string) => {
      const trimmed = title.trim();
      if (trimmed === "" || trimmed === session.title) {
        return;
      }
      const apply = async (from: Session, to: string): Promise<Session | null> => {
        try {
          const renamed = await client.renameSession(from.id, to, from.metadata_version);
          storeSession(queryClient, renamed);
          return renamed;
        } catch (error) {
          if (error instanceof GatewayError && error.code === "conflict") {
            // Someone renamed it elsewhere; show their title rather than overwrite it.
            await queryClient.invalidateQueries({ queryKey: sessionKeys.all });
            toast.show({ message: copy.toast.renameConflict, tone: "error" });
          } else {
            toast.show({ message: copy.toast.failed, tone: "error" });
          }
          return null;
        }
      };
      const renamed = await apply(session, trimmed);
      if (renamed !== null) {
        toast.show({
          message: copy.toast.renamed,
          action: {
            label: copy.toast.undo,
            onClick: () => {
              void apply(renamed, session.title);
            },
          },
        });
      }
    },
    [client, queryClient, toast],
  );

  const commitDelete = useCallback(
    async (target: PendingDelete, options: { readonly keepalive?: boolean } = {}) => {
      clearTimeout(target.timer);
      if (pendingRef.current === target) {
        pendingRef.current = null;
      }
      try {
        await client.deleteSession(target.session.id, options);
        forgetSession(queryClient, target.session.id);
      } catch (error) {
        if (!(error instanceof GatewayError && error.status === 404)) {
          const message =
            error instanceof GatewayError && error.code === "conflict"
              ? copy.toast.deleteBusy
              : copy.toast.deleteFailed(target.session.title);
          toast.show({ message, tone: "error" });
        }
      } finally {
        setPending((current) => (current === target ? null : current));
        void queryClient.invalidateQueries({ queryKey: sessionKeys.list });
      }
    },
    [client, queryClient, toast],
  );

  const deleteSession = useCallback(
    (session: Session) => {
      if (session.active_run_id !== null) {
        toast.show({ message: copy.toast.deleteBusy, tone: "error" });
        return;
      }
      // Only one deletion waits at a time: a second one confirms the first.
      if (pendingRef.current !== null) {
        void commitDelete(pendingRef.current);
      }
      const target: PendingDelete = {
        session,
        timer: setTimeout(() => {
          void commitDelete(target);
        }, undoMs),
      };
      pendingRef.current = target;
      setPending(target);
      if (currentId === session.id) {
        const next = sessions.find((item) => item.id !== session.id);
        navigate(next === undefined ? "/" : sessionPath(next.id), { replace: true });
      }
      toast.show({
        message: copy.toast.deleted(session.title),
        durationMs: undoMs,
        action: {
          label: copy.toast.undo,
          onClick: () => {
            clearTimeout(target.timer);
            if (pendingRef.current === target) {
              pendingRef.current = null;
            }
            setPending((current) => (current === target ? null : current));
          },
        },
      });
    },
    [commitDelete, currentId, sessions, toast, undoMs],
  );

  // Leaving the page confirms a waiting deletion, as the toast promised.
  useEffect(() => {
    const flush = () => {
      if (pendingRef.current !== null) {
        void commitDelete(pendingRef.current, { keepalive: true });
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
    };
  }, [commitDelete]);

  const api = useMemo<SessionsApi>(
    () => ({
      sessions,
      pendingDeleteId: pending?.session.id ?? null,
      unread,
      createSession,
      renameSession,
      deleteSession,
      openSession,
    }),
    [sessions, pending, unread, createSession, renameSession, deleteSession, openSession],
  );

  return <SessionsContext value={api}>{children}</SessionsContext>;
}

export function useSessions(): SessionsApi {
  const api = useContext(SessionsContext);
  if (api === null) {
    throw new Error("useSessions needs a SessionsProvider");
  }
  return api;
}
