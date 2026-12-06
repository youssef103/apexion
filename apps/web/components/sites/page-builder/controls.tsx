"use client";

import { IconButton, Input } from "@systemcraft/design-system/components";
import { Undo2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  breakpointDevice,
} from "../page-builder-style";
import { parseSides, setSide, storedNumber, type StyleState } from "../page-builder-style";
import type { StyleBreakpoint } from "@systemcraft/shared";
import { useDraft } from "./use-draft";

/** A label above a control, with the override marker and one-click reset. */
export function StyleRow({
  label,
  htmlFor,
  state,
  breakpoint,
  onReset,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  state?: StyleState;
  breakpoint: StyleBreakpoint;
  onReset?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations("sites");
  const device = t(`editor.device.${breakpointDevice(breakpoint)}`);
  const inherited = state && !state.overridden && state.effective !== undefined && state.source;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div className="flex min-h-5 items-center gap-1.5">
        <label htmlFor={htmlFor} className="text-xs font-medium text-foreground/80">
          {label}
        </label>
        {state?.overridden ? (
          <span
            role="img"
            aria-label={t(
              breakpoint === "base"
                ? "builder.responsive.customized"
                : "builder.responsive.overriddenAt",
              { device },
            )}
            title={t(
              breakpoint === "base"
                ? "builder.responsive.customized"
                : "builder.responsive.overriddenAt",
              { device },
            )}
            className="size-1.5 rounded-full bg-primary"
          />
        ) : inherited ? (
          <span className="text-[11px] text-muted-foreground">
            {t("builder.responsive.inherited", {
              device: t(`editor.device.${breakpointDevice(state.source!)}`),
            })}
          </span>
        ) : null}
        {state?.overridden && onReset ? (
          <IconButton
            size="icon-xs"
            className="ms-auto"
            label={
              breakpoint === "base"
                ? t("builder.resetStyle")
                : t("builder.responsive.resetToInherit", { device })
            }
            onClick={onReset}
          >
            <Undo2Icon />
          </IconButton>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T | "";
  options: readonly { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T | "") => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted p-0.5", className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.label}
            title={option.label}
            // Choosing the active option again clears it back to inherited.
            onClick={() => onChange(checked ? "" : option.value)}
            className={cn(
              "inline-flex h-7 min-w-8 items-center justify-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none [&_svg]:size-3.5",
              checked && "bg-background text-foreground shadow-sm",
            )}
          >
            {option.icon ?? option.label}
          </button>
        );
      })}
    </div>
  );
}

const COLOR_SWATCHES = [
  "#18181b",
  "#ffffff",
  "#f4f4f5",
  "#71717a",
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#f59e0b",
  "#7c3aed",
] as const;

/** `#rgb` / `#rgba` / `#rrggbbaa` to the `#rrggbb` a native color input needs. */
export function toColorInputValue(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const value = hex.trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[0-9a-f]{3,4}$/i.test(value)) {
    const [r, g, b] = [value[1], value[2], value[3]];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#[0-9a-f]{8}$/i.test(value)) return value.slice(0, 7).toLowerCase();
  return fallback;
}

export function ColorControl({
  id,
  label,
  value,
  effective,
  fallback,
  validate,
  onChange,
  swatches = COLOR_SWATCHES,
}: {
  id: string;
  label: string;
  /** The value this level sets itself ("" when unset). */
  value: string;
  /** What the element shows now when `value` is unset (inherited). */
  effective?: string;
  fallback: string;
  validate: (raw: string) => string | null;
  /** "" clears the value. */
  onChange: (value: string) => void;
  swatches?: readonly string[];
}) {
  const t = useTranslations("sites");
  const { draft, setDraft, revert } = useDraft(value);
  const invalid = draft.trim() !== "" && validate(draft) === null;
  const shown = toColorInputValue(value || effective, fallback);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          aria-label={label}
          value={shown}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            "size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5",
            !value && "opacity-60",
          )}
        />
        <Input
          aria-label={t("builder.inspector.hexValue", { label })}
          aria-invalid={invalid || undefined}
          className="h-8 min-w-0 flex-1 font-mono text-xs"
          placeholder={effective ?? "#000000"}
          spellCheck={false}
          value={draft}
          onChange={(event) => {
            const raw = event.target.value;
            setDraft(raw);
            const next = validate(raw);
            if (next !== null && raw.trim() !== "") onChange(next);
          }}
          onBlur={() => {
            if (draft.trim() === "") {
              if (value) onChange("");
              revert();
            } else if (validate(draft) === null) revert();
          }}
        />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("builder.inspector.swatches")}>
        {swatches.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={swatch}
            title={swatch}
            onClick={() => onChange(swatch)}
            style={{ backgroundColor: swatch }}
            className={cn(
              "size-5 rounded-full border border-foreground/15 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              value.toLowerCase() === swatch && "ring-2 ring-primary ring-offset-1 ring-offset-background",
            )}
          />
        ))}
      </div>
    </div>
  );
}

/** A px/% number input that commits valid whole numbers as you type. */
export function NumberControl({
  id,
  label,
  value,
  placeholder,
  min,
  max,
  step = 1,
  unit,
  onCommit,
  className,
}: {
  id?: string;
  label: string;
  /** The stored value this level sets ("" when unset); `16px`, `50` and `16` all work. */
  value: string;
  placeholder?: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** A whole number, or null to clear. */
  onCommit: (value: number | null) => void;
  className?: string;
}) {
  const own = storedNumber(value);
  const { draft, setDraft, revert } = useDraft(own === undefined ? "" : String(own));
  const parsed = draft.trim() === "" ? null : Number(draft);
  const valid = parsed !== null && Number.isInteger(parsed) && parsed >= min && parsed <= max;
  const invalid = draft.trim() !== "" && !valid;
  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        aria-label={label}
        aria-invalid={invalid || undefined}
        className={cn("h-8 text-xs tabular-nums", unit && "pe-7")}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder ?? "–"}
        value={draft}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          const n = Number(raw);
          if (raw.trim() !== "" && Number.isInteger(n) && n >= min && n <= max) onCommit(n);
        }}
        onBlur={() => {
          if (draft.trim() === "") {
            if (own !== undefined) onCommit(null);
          }
          revert();
        }}
      />
      {unit ? (
        <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-[11px] text-muted-foreground">
          {unit}
        </span>
      ) : null}
    </div>
  );
}

/** Top / right / bottom / left lengths for padding and margin. */
export function SidesControl({
  label,
  value,
  effective,
  max,
  onChange,
}: {
  label: string;
  value: string;
  effective?: string;
  max: number;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("sites");
  const groupId = useId();
  const own = parseSides(value);
  const shown = own ?? parseSides(effective);
  const sides = ["top", "right", "bottom", "left"] as const;
  return (
    <div role="group" aria-label={label} className="grid grid-cols-4 gap-1.5">
      {sides.map((side, index) => (
        <div key={side} className="flex min-w-0 flex-col gap-1">
          <NumberControl
            id={`${groupId}-${side}`}
            label={t("builder.inspector.sideLabel", { label, side: t(`builder.inspector.side.${side}`) })}
            value={own ? String(own[index]) : ""}
            placeholder={shown ? String(shown[index]) : "0"}
            min={0}
            max={max}
            step={4}
            onCommit={(n) =>
              onChange(setSide(value || effective, index as 0 | 1 | 2 | 3, n ?? 0))
            }
          />
          <span className="text-center text-[10px] text-muted-foreground">
            {t(`builder.inspector.sideShort.${side}`)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function PanelSection({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-3 border-b py-4 first:pt-0 last:border-b-0", className)}>
      {title ? (
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      ) : null}
      {children}
    </section>
  );
}
