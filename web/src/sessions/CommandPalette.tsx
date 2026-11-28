import { useEffect, useId, useMemo, useRef, useState } from "react";

import { copy } from "@/app/copy";
import { cn } from "@/ui/cn";

import { useSessions } from "./SessionsProvider";

export interface PaletteCommand {
  readonly label: string;
  readonly shortcut?: string;
  readonly run: () => void;
}

interface Item {
  readonly key: string;
  readonly label: string;
  readonly hint?: string;
  readonly shortcut?: string;
  readonly run: () => void;
}

/**
 * ⌘K: jump to a session by title, or run a command. Arrow keys move, Enter runs, Escape
 * or a click outside closes. Only loaded session titles are searched: the Gateway has no
 * message search yet.
 */
export function CommandPalette({
  commands,
  onClose,
}: {
  readonly commands: readonly PaletteCommand[];
  readonly onClose: () => void;
}) {
  const { sessions, unread, openSession } = useSessions();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const restoreFocus = useRef<Element | null>(null);

  useEffect(() => {
    restoreFocus.current = document.activeElement;
    input.current?.focus();
    return () => {
      if (restoreFocus.current instanceof HTMLElement) {
        restoreFocus.current.focus();
      }
    };
  }, []);

  const needle = query.trim().toLowerCase();
  const commandItems = useMemo<Item[]>(
    () =>
      commands
        .filter((command) => command.label.toLowerCase().includes(needle))
        .map((command) => ({
          key: `command:${command.label}`,
          label: command.label,
          run: command.run,
          ...(command.shortcut === undefined ? {} : { shortcut: command.shortcut }),
        })),
    [commands, needle],
  );
  const sessionItems = useMemo<Item[]>(
    () =>
      sessions
        .filter((session) => session.title.toLowerCase().includes(needle))
        .map((session) => {
          const hint =
            session.active_run_id !== null
              ? copy.status.running
              : unread.has(session.id)
                ? copy.status.unread
                : undefined;
          return {
            key: `session:${session.id}`,
            label: session.title,
            run: () => {
              openSession(session.id);
            },
            ...(hint === undefined ? {} : { hint }),
          };
        }),
    [sessions, unread, needle, openSession],
  );
  const items = [...commandItems, ...sessionItems];
  const active = Math.min(selected, Math.max(0, items.length - 1));

  const run = (item: Item | undefined) => {
    if (item !== undefined) {
      onClose();
      item.run();
    }
  };

  const renderItem = (item: Item, index: number) => (
    <li key={item.key} role="presentation">
      <button
        type="button"
        role="option"
        id={`${listId}-${index}`}
        aria-selected={index === active}
        tabIndex={-1}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[13.5px]",
          index === active && "bg-hover",
        )}
        onMouseMove={() => {
          setSelected(index);
        }}
        onClick={() => {
          run(item);
        }}
      >
        <span className="truncate">{item.label}</span>
        {item.shortcut !== undefined ? (
          <kbd className="ml-auto rounded border border-border px-1 font-mono text-[11px] leading-4 text-faint">
            {item.shortcut}
          </kbd>
        ) : item.hint !== undefined ? (
          <span className="ml-auto shrink-0 text-xs text-faint">{item.hint}</span>
        ) : null}
      </button>
    </li>
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-scrim px-4 pt-[12vh] pb-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={copy.palette.label}
        className="w-[min(560px,100%)] overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-overlay"
      >
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items.length > 0 ? `${listId}-${active}` : undefined}
          aria-label={copy.palette.label}
          placeholder={copy.palette.placeholder}
          autoComplete="off"
          value={query}
          className="w-full border-b border-border bg-transparent px-[18px] py-4 text-[15px] outline-none"
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && items.length > 0) {
              event.preventDefault();
              setSelected((active + 1) % items.length);
            } else if (event.key === "ArrowUp" && items.length > 0) {
              event.preventDefault();
              setSelected((active - 1 + items.length) % items.length);
            } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              run(items[active]);
            } else if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
        />
        <div
          id={listId}
          role="listbox"
          aria-label={copy.palette.label}
          className="max-h-[360px] overflow-y-auto p-1.5"
        >
          {items.length === 0 ? (
            <p className="p-5 text-center text-faint">{copy.palette.noMatch(query.trim())}</p>
          ) : (
            <>
              {commandItems.length > 0 && (
                <ul role="group" aria-label={copy.palette.commands}>
                  <li
                    role="presentation"
                    className="px-2.5 pt-2 pb-1 text-[11.5px] font-medium text-faint"
                  >
                    {copy.palette.commands}
                  </li>
                  {commandItems.map((item, index) => renderItem(item, index))}
                </ul>
              )}
              {sessionItems.length > 0 && (
                <ul role="group" aria-label={copy.palette.sessions}>
                  <li
                    role="presentation"
                    className="px-2.5 pt-2 pb-1 text-[11.5px] font-medium text-faint"
                  >
                    {copy.palette.sessions}
                  </li>
                  {sessionItems.map((item, index) => renderItem(item, commandItems.length + index))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
