"use client";

import { BatteryFullIcon, SignalIcon, WifiIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type QrDevice = "iphone" | "android";

/**
 * A phone bezel with the system chrome of either platform. The screen colour
 * and the status-bar tone are chosen by the caller, so the same frame can show
 * a page behind the code or a camera view.
 */
export function QrDeviceFrame({
  device,
  label,
  background,
  tone,
  children,
}: {
  device: QrDevice;
  label: string;
  background: string;
  /** Status bar and home indicator colour: "light" content on dark screens. */
  tone: "light" | "dark";
  children: ReactNode;
}) {
  const iphone = device === "iphone";
  const chrome: CSSProperties = {
    color: tone === "light" ? "#fafafa" : "#18181b",
  };

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "relative mx-auto w-[272px] max-w-full shrink-0 border-zinc-800 bg-zinc-800 shadow-lg dark:border-zinc-600 dark:bg-zinc-600",
        iphone
          ? "rounded-[2.5rem] border-[6px]"
          : "rounded-[1.75rem] border-[5px]",
      )}
    >
      <div
        className={cn(
          "relative h-[392px] overflow-hidden",
          iphone ? "rounded-[2rem]" : "rounded-[1.4rem]",
        )}
        style={{ background }}
      >
        <div
          dir="ltr"
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 z-20 flex h-8 items-center justify-between text-[10px] font-semibold",
            iphone ? "px-6 pt-1" : "px-5",
          )}
          style={chrome}
        >
          <span className="tabular-nums">9:41</span>
          <span className="flex items-center gap-1">
            <SignalIcon className="size-3" />
            <WifiIcon className="size-3" />
            <BatteryFullIcon className="size-3.5" />
          </span>
        </div>
        {iphone ? (
          <div
            aria-hidden
            className="absolute start-1/2 top-1.5 z-30 h-[18px] w-[76px] -translate-x-1/2 rounded-full bg-black rtl:translate-x-1/2"
          />
        ) : (
          <div
            aria-hidden
            className="absolute start-1/2 top-2 z-30 size-2.5 -translate-x-1/2 rounded-full bg-black rtl:translate-x-1/2"
          />
        )}
        <div className="absolute inset-0 z-10">{children}</div>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute start-1/2 z-20 h-1 -translate-x-1/2 rounded-full opacity-60 rtl:translate-x-1/2",
            iphone ? "bottom-1.5 w-24" : "bottom-2 w-14",
          )}
          style={{ background: chrome.color }}
        />
      </div>
    </div>
  );
}
