"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PhoneFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="relative mx-auto w-[272px] max-w-full shrink-0 rounded-[2.25rem] border-[6px] border-foreground/85 bg-foreground p-1 shadow-lg">
      <div
        className={cn(
          "relative overflow-hidden rounded-[1.75rem] bg-white",
          className ?? "h-[430px]",
        )}
      >
        <div className="absolute top-0 left-1/2 z-10 h-5 w-24 -translate-x-1/2 rounded-b-2xl bg-zinc-900" />
        <div className="flex h-8 items-center justify-between px-5 pt-1 text-[10px] font-medium text-zinc-900">
          <span>9:41</span>
          <div className="flex items-center gap-1" aria-hidden>
            <span className="flex h-2.5 items-end gap-[2px]">
              <span className="h-1 w-[3px] rounded-sm bg-zinc-900" />
              <span className="h-1.5 w-[3px] rounded-sm bg-zinc-900" />
              <span className="h-2 w-[3px] rounded-sm bg-zinc-900" />
            </span>
            <span className="h-2 w-3.5 rounded-[2px] border border-zinc-900/70 p-[1px]">
              <span className="block h-full w-2/3 rounded-[1px] bg-zinc-900" />
            </span>
          </div>
        </div>
        <div className="h-[calc(100%-2rem)] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
