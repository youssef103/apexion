"use client";

import { useId, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { sitesPressClass } from "./sites-ui";

/**
 * A small radio group: one stop in the tab order, arrow keys move the choice
 * (mirrored in right-to-left layouts), so it works without a pointer.
 */
export function QrSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel = false,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  hideLabel?: boolean;
  className?: string;
}) {
  const labelId = useId();

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const forward =
      event.key === "ArrowDown" ||
      (event.key === "ArrowRight" && !rtl) ||
      (event.key === "ArrowLeft" && rtl);
    const index = options.findIndex((option) => option.value === value);
    const next =
      options[(index + (forward ? 1 : -1) + options.length) % options.length];
    if (!next) return;
    onChange(next.value);
    const radios =
      event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]');
    radios[options.indexOf(next)]?.focus();
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span
        id={labelId}
        className={cn(
          "text-[11px] leading-none font-medium text-muted-foreground",
          hideLabel && "sr-only",
        )}
      >
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
        className="inline-flex w-fit max-w-full rounded-lg border bg-background p-0.5"
      >
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(option.value)}
              className={cn(
                sitesPressClass,
                "min-h-6 rounded-md px-2 text-xs font-medium",
                checked
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
