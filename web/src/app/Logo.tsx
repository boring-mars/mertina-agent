import { Box } from "lucide-react";

import { cn } from "@/ui/cn";

export function Logo({ className }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-6 place-items-center rounded-[7px] bg-primary text-primary-foreground",
        className,
      )}
    >
      <Box className="size-3.5" strokeWidth={2.2} />
    </span>
  );
}
