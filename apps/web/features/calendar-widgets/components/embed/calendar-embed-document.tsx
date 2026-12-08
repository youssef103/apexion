"use client";

import { type CSSProperties, type ReactNode, useEffect } from "react";
import { cn } from "@/lib/utils";

/**
 * Wraps the calendar iframe's page. The embed always uses the light theme,
 * but the root theme provider follows the dashboard's saved theme, which
 * shares this origin's storage, so its `dark` class is kept off here. An
 * inline embed takes its content's height; a floating one fills the frame.
 */
export function CalendarEmbedDocument({
  kind,
  style,
  children,
}: {
  kind: "floating" | "inline";
  style?: CSSProperties;
  children: ReactNode;
}) {
  useEffect(() => {
    const root = document.documentElement;
    const forceLight = () => {
      if (root.classList.contains("dark")) root.classList.remove("dark");
    };
    forceLight();
    const observer = new MutationObserver(forceLight);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return (
    <div
      data-calendar-embed-document={kind}
      style={style}
      className={cn(
        "light w-full text-foreground",
        kind === "floating" ? "flex h-dvh flex-col" : "block",
      )}
    >
      {children}
    </div>
  );
}
