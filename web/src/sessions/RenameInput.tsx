import { useEffect, useRef } from "react";

import { cn } from "@/ui/cn";

/**
 * Inline title editor: Enter or leaving the field saves, Escape cancels. Input-method
 * composition (for example Chinese pinyin) is respected, so Enter that picks a candidate
 * does not save.
 */
export function RenameInput({
  value,
  label,
  className,
  onDone,
}: {
  readonly value: string;
  readonly label: string;
  readonly className?: string;
  /** Called once, with the new title or `null` when cancelled. */
  readonly onDone: (title: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const finish = (title: string | null) => {
    if (!finished.current) {
      finished.current = true;
      onDone(title);
    }
  };

  return (
    <input
      ref={input}
      aria-label={label}
      defaultValue={value}
      maxLength={200}
      className={cn(
        "min-w-0 rounded-md border border-primary bg-surface px-2 py-1 outline-none",
        className,
      )}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          finish(event.currentTarget.value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
      onBlur={(event) => {
        finish(event.currentTarget.value);
      }}
    />
  );
}
