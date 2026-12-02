import { Box } from "lucide-react";
import type { ReactNode } from "react";

import { copy } from "@/app/copy";

export function Centered({ children }: { readonly children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[760px] flex-col items-center gap-5 px-4 pt-16 pb-6 text-center">
      {children}
    </div>
  );
}

export function EmptyIntro({ body }: { readonly body: string }) {
  return (
    <Centered>
      <span
        aria-hidden="true"
        className="grid size-[46px] place-items-center rounded-[14px] bg-primary-soft text-primary"
      >
        <Box className="size-[22px]" />
      </span>
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-balance">
          {copy.session.emptyTitle}
        </h2>
        <p className="mx-auto mt-1.5 max-w-[420px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </Centered>
  );
}
