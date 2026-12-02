import { useState } from "react";

import { copy } from "@/app/copy";
import { useToast } from "@/app/toasts";
import { cn } from "@/ui/cn";

export function CopyButton({
  text,
  label,
  className,
}: {
  readonly text: string;
  readonly label: string;
  readonly className?: string;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cn("text-xs hover:underline", className)}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => {
              setCopied(false);
            }, 1400);
          },
          () => {
            toast.show({ message: copy.chat.copyFailed, tone: "error" });
          },
        );
      }}
    >
      {copied ? copy.chat.copied : label}
    </button>
  );
}
