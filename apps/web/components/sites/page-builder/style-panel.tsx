"use client";

import { Button, Input } from "@systemcraft/design-system/components";
import { sanitizeStyleValue, type StyleBreakpoint, type StylePropId, type StyleScope } from "@systemcraft/shared";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import {
  STYLE_LIMITS,
  breakpointDevice,
  numberToStoredValue,
  overrideCount,
  resetBreakpointStyles,
  resetStyleValue,
  setStyleValue,
  styleState,
  type StyleSettingsRecord,
} from "../page-builder-style";
import { ColorControl, NumberControl, Segmented, SidesControl, StyleRow } from "./controls";
import { useDraft } from "./use-draft";

type StyleFieldProps = {
  prop: StylePropId;
  label: string;
  settings: StyleSettingsRecord;
  scope: StyleScope;
  breakpoint: StyleBreakpoint;
  onSettings: (next: StyleSettingsRecord) => void;
  /** Shown as the placeholder when nothing is set, e.g. a spacer's 32px. */
  defaultValue?: string;
  className?: string;
};

const NUMERIC_LIMITS: Partial<
  Record<StylePropId, { min: number; max: number; step: number; unit: string }>
> = {
  fontSize: STYLE_LIMITS.fontSize,
  radius: STYLE_LIMITS.radius,
  width: STYLE_LIMITS.width,
  height: STYLE_LIMITS.height,
  paddingY: STYLE_LIMITS.paddingY,
  gap: STYLE_LIMITS.gap,
  minHeight: STYLE_LIMITS.minHeight,
};

/** One style property at the breakpoint being edited, with inherit and reset. */
export function StyleField({
  prop,
  label,
  settings,
  scope,
  breakpoint,
  onSettings,
  defaultValue,
  className,
}: StyleFieldProps) {
  const t = useTranslations("sites");
  const id = useId();
  const state = styleState(settings, breakpoint, prop, scope);
  const own = state.own ?? "";
  const write = (raw: string) => {
    const result = setStyleValue(settings, breakpoint, prop, raw);
    if (result.valid) onSettings(result.settings);
    return result.valid;
  };
  const reset = () => onSettings(resetStyleValue(settings, breakpoint, prop));
  const limits = NUMERIC_LIMITS[prop];

  let control;
  if (prop === "color" || prop === "background") {
    control = (
      <ColorControl
        id={id}
        label={label}
        value={own}
        effective={state.effective}
        fallback={prop === "color" ? "#18181b" : "#ffffff"}
        validate={(raw) => sanitizeStyleValue(prop, raw)}
        onChange={write}
      />
    );
  } else if (prop === "align") {
    control = (
      <Segmented
        label={label}
        value={(own as "left") || ""}
        onChange={write}
        options={[
          { value: "left", label: t("builder.left"), icon: <AlignLeftIcon /> },
          { value: "center", label: t("builder.center"), icon: <AlignCenterIcon /> },
          { value: "right", label: t("builder.right"), icon: <AlignRightIcon /> },
          { value: "justify", label: t("builder.justify"), icon: <AlignJustifyIcon /> },
        ]}
      />
    );
  } else if (prop === "padding" || prop === "margin") {
    control = (
      <SidesControl
        label={label}
        value={own}
        effective={state.effective}
        max={STYLE_LIMITS.side.max}
        onChange={write}
      />
    );
  } else if (prop === "backgroundImage") {
    control = <UrlStyleControl id={id} label={label} value={own} effective={state.effective} onChange={write} />;
  } else if (limits) {
    control = (
      <NumberControl
        id={id}
        label={label}
        value={own}
        placeholder={
          state.effective !== undefined
            ? state.effective.replace(/px$/, "")
            : defaultValue
        }
        min={limits.min}
        max={limits.max}
        step={limits.step}
        unit={limits.unit}
        onCommit={(n) => {
          if (n === null) return reset();
          const stored = numberToStoredValue(prop, n);
          if (stored !== null) write(stored);
        }}
      />
    );
  }

  return (
    <StyleRow
      label={label}
      htmlFor={prop === "align" || prop === "padding" || prop === "margin" ? undefined : id}
      state={state}
      breakpoint={breakpoint}
      onReset={reset}
      className={className}
    >
      {control}
    </StyleRow>
  );
}

function UrlStyleControl({
  id,
  label,
  value,
  effective,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  effective?: string;
  onChange: (value: string) => boolean;
}) {
  const t = useTranslations("sites");
  const { draft, setDraft, revert } = useDraft(value);
  const invalid = draft.trim() !== "" && sanitizeStyleValue("backgroundImage", draft) === null;
  return (
    <div className="flex flex-col gap-1">
      <Input
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        className="h-8 text-xs"
        placeholder={effective ?? "https://"}
        spellCheck={false}
        value={draft}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          if (raw.trim() === "" || sanitizeStyleValue("backgroundImage", raw) !== null) onChange(raw);
        }}
        onBlur={revert}
      />
      {invalid ? (
        <p id={`${id}-error`} role="alert" className="text-[11px] text-destructive">
          {t("builder.inspector.urlInvalid")}
        </p>
      ) : null}
    </div>
  );
}

/** Explains which breakpoint is being edited and offers to drop its overrides. */
export function ResponsiveNotice({
  breakpoint,
  settings,
  scope,
  onSettings,
}: {
  breakpoint: StyleBreakpoint;
  settings: StyleSettingsRecord;
  scope: StyleScope;
  onSettings: (next: StyleSettingsRecord) => void;
}) {
  const t = useTranslations("sites");
  if (breakpoint === "base") return null;
  const device = t(`editor.device.${breakpointDevice(breakpoint)}`);
  const count = overrideCount(settings, breakpoint, scope);
  return (
    <div className="mb-4 flex flex-col gap-2 rounded-lg bg-muted/60 p-3 text-xs" role="note">
      <p className="text-muted-foreground">
        {t(
          breakpoint === "tablet"
            ? "builder.responsive.noticeTablet"
            : "builder.responsive.noticePhone",
          { device },
        )}
      </p>
      {count > 0 ? (
        <Button
          size="xs"
          variant="outline"
          className="self-start"
          onClick={() => onSettings(resetBreakpointStyles(settings, breakpoint))}
        >
          {t("builder.responsive.resetAll", { count, device })}
        </Button>
      ) : null}
    </div>
  );
}
