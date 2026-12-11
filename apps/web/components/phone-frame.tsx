"use client";

import { BatteryFullIcon, SignalIcon, WifiIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PhoneVariant = "iphone" | "android";

/** Width of the screen inside the bezel, for callers that scale content to fit. */
export const PHONE_SCREEN_WIDTH = 260;
/** Height of the status bar that sits above content unless `edgeToEdge` is set. */
export const PHONE_STATUS_BAR_HEIGHT = 32;

/**
 * The one device frame for every message-style preview (snippets, emails, QR).
 * The bezel stays dark in both themes; the screen colour and status-bar tone
 * are the caller's choice so the same frame can show a page, a message thread
 * or a camera view.
 */
export function PhoneFrame({
  children,
  className,
  variant = "iphone",
  height = 430,
  background = "#ffffff",
  tone = "dark",
  edgeToEdge = false,
  label,
}: {
  children: ReactNode;
  /** Extra classes for the screen element. */
  className?: string;
  variant?: PhoneVariant;
  /** Screen height in px; the frame width is fixed. */
  height?: number;
  /** Screen colour. */
  background?: string;
  /** Status bar and home indicator colour: "light" content on dark screens. */
  tone?: "light" | "dark";
  /** Let children fill the whole screen, under the status bar. */
  edgeToEdge?: boolean;
  /** Accessible name; when set the frame is exposed as a group. */
  label?: string;
}) {
  const iphone = variant === "iphone";
  const chrome: CSSProperties = {
    color: tone === "light" ? "#fafafa" : "#18181b",
  };

  return (
    <div
      role={label ? "group" : undefined}
      aria-label={label}
      className={cn(
        "relative mx-auto w-[272px] max-w-full shrink-0 border-zinc-800 bg-zinc-900 shadow-lg dark:border-zinc-600",
        iphone
          ? "rounded-[2.5rem] border-[6px]"
          : "rounded-[1.75rem] border-[6px]",
      )}
    >
      <div
        className={cn(
          "relative overflow-hidden",
          iphone ? "rounded-[2rem]" : "rounded-[1.4rem]",
          className,
        )}
        style={{ background, height }}
      >
        <div
          dir="ltr"
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-8 items-center justify-between px-5 pt-1 text-[10px] font-semibold"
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
            className="absolute left-1/2 top-0 z-30 h-5 w-24 -translate-x-1/2 rounded-b-2xl bg-zinc-900"
          />
        ) : (
          <div
            aria-hidden
            className="absolute left-1/2 top-2 z-30 size-2.5 -translate-x-1/2 rounded-full bg-black"
          />
        )}
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 z-10 overflow-y-auto",
            edgeToEdge ? "top-0 overflow-hidden" : "top-8",
          )}
        >
          {children}
        </div>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute left-1/2 z-20 h-1 -translate-x-1/2 rounded-full opacity-60",
            iphone ? "bottom-1.5 w-24" : "bottom-2 w-14",
          )}
          style={{ background: chrome.color }}
        />
      </div>
    </div>
  );
}
