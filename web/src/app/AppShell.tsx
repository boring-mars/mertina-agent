import { PanelLeft, PanelRight, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { CommandPalette, type PaletteCommand } from "@/sessions/CommandPalette";
import { connectionStatus, useSession, useSessionList } from "@/sessions/queries";
import { SessionList } from "@/sessions/SessionList";
import { useSessions } from "@/sessions/SessionsProvider";
import { EmptyIntro } from "@/sessions/Intro";
import { SessionTitle, SessionView } from "@/sessions/SessionView";
import { Inspector } from "@/inspector/Inspector";
import { useSessionRun } from "@/runs/RunsProvider";
import { cn } from "@/ui/cn";

import { ConnectionChip, ConnectionRow } from "./Connection";
import { copy } from "./copy";
import { Logo } from "./Logo";
import { NARROW_QUERY, useMediaQuery } from "./media";
import { navigate, sessionPath, useRoute } from "./routing";
import { useTheme } from "./theme";
import { ThemeToggle } from "./ThemeToggle";
import { useToast } from "./toasts";
import { useNow } from "./useNow";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";

function IconButton({
  label,
  onClick,
  children,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-[30px] shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-hover hover:text-text"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function HeaderTitle({ sessionId }: { readonly sessionId: string }) {
  const { data } = useSession(sessionId);
  return data === undefined ? null : <SessionTitle session={data} />;
}

function InspectorPane({
  sessionId,
  onClose,
}: {
  readonly sessionId: string | null;
  readonly onClose: () => void;
}) {
  const run = useSessionRun(sessionId ?? "");
  return <Inspector run={sessionId === null ? undefined : run} onClose={onClose} />;
}

export function AppShell() {
  const route = useRoute();
  const narrow = useMediaQuery(NARROW_QUERY);
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia(NARROW_QUERY).matches);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const list = useSessionList();
  const { sessions, createSession } = useSessions();
  const { toggle: toggleTheme } = useTheme();
  const toast = useToast();
  const now = useNow();
  const status = connectionStatus(list.error, list.data !== undefined);
  const previousStatus = useRef(status);
  const currentId = route.name === "session" ? route.sessionId : null;

  // Tell the user when the Gateway comes back after an outage.
  useEffect(() => {
    const before = previousStatus.current;
    previousStatus.current = status;
    if (status === "online" && before !== "online" && before !== "connecting") {
      toast.show({ message: copy.gateway.reconnected });
    }
  }, [status, toast]);

  // The home page opens the most recent session.
  const latest = sessions[0];
  useEffect(() => {
    if (route.name === "home" && latest !== undefined) {
      navigate(sessionPath(latest.id), { replace: true });
    }
  }, [route.name, latest]);

  // On a narrow screen the sidebar is an overlay: close it after choosing a session and
  // when the window becomes narrow; open it again when the window becomes wide. Adjusted
  // during render, as React recommends for state that follows other values.
  const [seen, setSeen] = useState({ narrow, currentId });
  if (seen.narrow !== narrow || seen.currentId !== currentId) {
    setSeen({ narrow, currentId });
    if (narrow) {
      setSidebarOpen(false);
    } else if (seen.narrow) {
      setSidebarOpen(true);
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (mod && event.shiftKey && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void createSession();
      } else if (mod && event.key === ".") {
        event.preventDefault();
        setInspectorOpen((open) => !open);
      } else if (event.key === "Escape" && narrow) {
        setSidebarOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [createSession, narrow]);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        label: copy.sidebar.newSession,
        shortcut: `⇧${MOD}O`,
        run: () => {
          void createSession();
        },
      },
      { label: copy.theme.toggle, run: toggleTheme },
      {
        label: copy.inspector.label,
        shortcut: `${MOD}.`,
        run: () => {
          setInspectorOpen((open) => !open);
        },
      },
    ],
    [createSession, toggleTheme],
  );

  return (
    <div className="relative flex h-full overflow-hidden">
      <aside
        aria-label={copy.sidebar.label}
        className={cn(
          "flex w-[264px] shrink-0 flex-col border-r border-border bg-sidebar transition-[margin,transform] duration-200",
          narrow ? "absolute inset-y-0 left-0 z-30 shadow-overlay" : !sidebarOpen && "-ml-[264px]",
          narrow && !sidebarOpen && "-translate-x-[105%] shadow-none",
        )}
        inert={!sidebarOpen}
      >
        <div className="flex h-[52px] items-center justify-between gap-2 pr-2.5 pl-3.5">
          <div className="flex min-w-0 items-center gap-2 font-semibold tracking-tight">
            <Logo />
            <span>{copy.appName}</span>
            <span className="rounded-[5px] bg-subtle px-1.5 py-px text-[11px] font-medium text-muted-foreground">
              {copy.localTag}
            </span>
          </div>
          <IconButton
            label={copy.sidebar.close}
            onClick={() => {
              setSidebarOpen(false);
            }}
          >
            <PanelLeft className="size-4" />
          </IconButton>
        </div>
        <div className="grid gap-1.5 px-2.5 pb-2.5">
          <button
            type="button"
            className="flex h-9 items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-[13px] font-medium shadow-card hover:border-border-strong"
            onClick={() => {
              void createSession();
            }}
          >
            <Plus className="size-[15px]" aria-hidden="true" />
            {copy.sidebar.newSession}
            <kbd className="ml-auto rounded border border-border px-1 font-mono text-[11px] leading-4 text-faint">
              ⇧{MOD}O
            </kbd>
          </button>
          <button
            type="button"
            className="flex h-8 items-center gap-2 rounded-lg border border-border px-2.5 text-[12.5px] text-faint hover:bg-hover hover:text-muted-foreground"
            onClick={() => {
              setPaletteOpen(true);
            }}
          >
            <Search className="size-[13px]" aria-hidden="true" />
            {copy.sidebar.search}
            <kbd className="ml-auto rounded border border-border px-1 font-mono text-[11px] leading-4 text-faint">
              {MOD}K
            </kbd>
          </button>
        </div>
        <SessionList
          currentId={currentId}
          now={now}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => {
            void list.fetchNextPage();
          }}
        />
        <footer className="grid gap-1 border-t border-border px-3 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom,0px))] text-xs">
          <ConnectionRow status={status} />
          <div className="flex justify-between text-[11.5px] text-faint">
            <span>{copy.footer}</span>
            <span>{copy.version}</span>
          </div>
        </footer>
      </aside>

      {narrow && sidebarOpen && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-20 bg-scrim"
          onClick={() => {
            setSidebarOpen(false);
          }}
        />
      )}

      <main className="relative flex min-w-0 flex-1 flex-col bg-canvas">
        <header className="flex h-[52px] shrink-0 items-center gap-2 border-b border-border px-3">
          {!sidebarOpen && (
            <IconButton
              label={copy.sidebar.open}
              onClick={() => {
                setSidebarOpen(true);
              }}
            >
              <PanelLeft className="size-4" />
            </IconButton>
          )}
          <div className="min-w-0 flex-1">
            {currentId !== null && <HeaderTitle sessionId={currentId} />}
          </div>
          <ConnectionChip
            status={status}
            onRetry={() => {
              void list.refetch();
            }}
          />
          <button
            type="button"
            aria-pressed={inspectorOpen}
            title={`${copy.inspector.label} (${MOD}.)`}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12.5px] text-muted-foreground hover:bg-hover hover:text-text aria-pressed:bg-hover aria-pressed:text-text"
            onClick={() => {
              setInspectorOpen(!inspectorOpen);
            }}
          >
            <PanelRight className="size-3.5" aria-hidden="true" />
            <span className="max-[860px]:hidden">{copy.inspector.open}</span>
          </button>
          <ThemeToggle />
        </header>
        {route.name === "session" ? (
          <SessionView
            key={route.sessionId}
            sessionId={route.sessionId}
            offline={status === "offline"}
            onInspect={() => {
              setInspectorOpen(true);
            }}
          />
        ) : (
          <div className="flex-1 overflow-y-auto">
            {route.name === "home" && status === "online" && sessions.length === 0 ? (
              <EmptyIntro body={copy.session.noSessions} />
            ) : route.name === "notFound" ? (
              <EmptyIntro body={copy.session.notFound} />
            ) : status === "offline" ? (
              <EmptyIntro body={copy.gateway.offlineHint} />
            ) : null}
          </div>
        )}
      </main>

      {inspectorOpen && (
        <InspectorPane
          sessionId={currentId}
          onClose={() => {
            setInspectorOpen(false);
          }}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          commands={commands}
          onClose={() => {
            setPaletteOpen(false);
          }}
        />
      )}
    </div>
  );
}
