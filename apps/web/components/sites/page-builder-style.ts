import {
  GLOBAL_STYLE_KEYS,
  STYLE_BREAKPOINT_IDS,
  ownStyle,
  parseStyleKey,
  resolveStyle,
  responsiveKey,
  sanitizeStyleValue,
  type StyleBreakpoint,
  type StylePropId,
  type StyleScope,
} from "@systemcraft/shared";
import { PAGE_LANGUAGE_KEY } from "./page-language";

/**
 * Pure helpers behind the builder's Style inspector. They read and write the
 * flat `settings` record using the shared `sites-style` contract, so the
 * inspector, the canvas and the publisher agree on every value.
 */

export type Device = "desktop" | "tablet" | "phone";
export type StyleSettingsRecord = Record<string, string>;

export const DEVICES: readonly Device[] = ["desktop", "tablet", "phone"];

export function resetGlobalSettings(settings: StyleSettingsRecord): StyleSettingsRecord {
  const next = { ...settings };
  for (const key of GLOBAL_STYLE_KEYS) delete next[key];
  delete next[PAGE_LANGUAGE_KEY];
  return next;
}

export function deviceBreakpoint(device: Device): StyleBreakpoint {
  return device === "desktop" ? "base" : device;
}

export function breakpointDevice(breakpoint: StyleBreakpoint): Device {
  return breakpoint === "base" ? "desktop" : breakpoint;
}

/** Numeric limits that mirror the shared validators, for number inputs. */
export const STYLE_LIMITS = {
  fontSize: { min: 6, max: 200, step: 1, unit: "px" },
  radius: { min: 0, max: 200, step: 1, unit: "px" },
  width: { min: 10, max: 100, step: 5, unit: "%" },
  height: { min: 0, max: 400, step: 8, unit: "px" },
  paddingY: { min: 0, max: 600, step: 4, unit: "px" },
  gap: { min: 0, max: 200, step: 4, unit: "px" },
  minHeight: { min: 0, max: 1200, step: 10, unit: "px" },
  side: { min: 0, max: 600, step: 4, unit: "px" },
} as const;

/** Props whose stored value carries a `px` suffix (the rest are bare numbers). */
const PX_SUFFIX_PROPS: ReadonlySet<StylePropId> = new Set(["fontSize", "radius"]);

/** `"16px"`, `"16"` or `"50%"` to the integer, or undefined. */
export function storedNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const match = /^(\d{1,4})(?:px|%)?$/.exec(value.trim());
  return match ? Number(match[1]) : undefined;
}

/**
 * Turns a number typed into a numeric control into the stored form of `prop`,
 * or null when the shared validator rejects it.
 */
export function numberToStoredValue(prop: StylePropId, n: number): string | null {
  if (!Number.isFinite(n)) return null;
  const whole = Math.round(n);
  const raw = PX_SUFFIX_PROPS.has(prop) ? `${whole}px` : String(whole);
  return sanitizeStyleValue(prop, raw);
}

/** Sets (or, for an empty value, removes) one property at a breakpoint. */
export function setStyleValue(
  settings: StyleSettingsRecord,
  breakpoint: StyleBreakpoint,
  prop: StylePropId,
  raw: string,
): { settings: StyleSettingsRecord; valid: boolean } {
  const key = responsiveKey(breakpoint, prop);
  if (raw.trim() === "") return { settings: withoutKeys(settings, [key]), valid: true };
  const value = sanitizeStyleValue(prop, raw);
  if (value === null) return { settings, valid: false };
  // A base "0" for `hidden` is the default, so it is not stored.
  if (prop === "hidden" && value === "0" && breakpoint === "base") {
    return { settings: withoutKeys(settings, [key]), valid: true };
  }
  return { settings: { ...settings, [key]: value }, valid: true };
}

export function resetStyleValue(
  settings: StyleSettingsRecord,
  breakpoint: StyleBreakpoint,
  prop: StylePropId,
): StyleSettingsRecord {
  return withoutKeys(settings, [responsiveKey(breakpoint, prop)]);
}

function withoutKeys(
  settings: StyleSettingsRecord,
  keys: readonly string[],
): StyleSettingsRecord {
  if (!keys.some((key) => key in settings)) return settings;
  const next = { ...settings };
  for (const key of keys) delete next[key];
  return next;
}

/** Removes every style override stored for one breakpoint. */
export function resetBreakpointStyles(
  settings: StyleSettingsRecord,
  breakpoint: StyleBreakpoint,
): StyleSettingsRecord {
  const keys = Object.keys(settings).filter(
    (key) => parseStyleKey(key)?.breakpoint === breakpoint,
  );
  return withoutKeys(settings, keys);
}

export type StyleState = {
  /** The value this breakpoint sets itself, if any. */
  own: string | undefined;
  /** The value the element actually has here, cascade included. */
  effective: string | undefined;
  /** Which breakpoint the effective value comes from; null when unset. */
  source: StyleBreakpoint | null;
  /** True when this breakpoint sets the property itself. */
  overridden: boolean;
};

export function styleState(
  settings: StyleSettingsRecord | null | undefined,
  breakpoint: StyleBreakpoint,
  prop: StylePropId,
  scope: StyleScope,
): StyleState {
  const own = ownStyle(settings, breakpoint, scope)[prop];
  const effective = resolveStyle(settings, breakpoint, scope)[prop];
  let source: StyleBreakpoint | null = null;
  for (const id of STYLE_BREAKPOINT_IDS) {
    if (ownStyle(settings, id, scope)[prop] !== undefined) source = id;
    if (id === breakpoint) break;
  }
  return { own, effective, source, overridden: own !== undefined };
}

/** How many properties a breakpoint overrides, for the "reset all" affordance. */
export function overrideCount(
  settings: StyleSettingsRecord | null | undefined,
  breakpoint: StyleBreakpoint,
  scope: StyleScope,
): number {
  return Object.keys(ownStyle(settings, breakpoint, scope)).length;
}

export function isHiddenAt(
  settings: StyleSettingsRecord | null | undefined,
  breakpoint: StyleBreakpoint,
  scope: StyleScope = "block",
): boolean {
  return resolveStyle(settings, breakpoint, scope).hidden === "1";
}

export type Visibility = Record<Device, boolean>;

/** Which devices show the element (true = visible), cascade included. */
export function visibilityMap(
  settings: StyleSettingsRecord | null | undefined,
  scope: StyleScope = "block",
): Visibility {
  return {
    desktop: !isHiddenAt(settings, "base", scope),
    tablet: !isHiddenAt(settings, "tablet", scope),
    phone: !isHiddenAt(settings, "phone", scope),
  };
}

/**
 * Stores a per-device visibility as the fewest `hidden` keys: base hides when
 * desktop is hidden, and tablet/phone only write a key when they differ from
 * the breakpoint they inherit from.
 */
export function applyVisibility(
  settings: StyleSettingsRecord,
  visible: Visibility,
): StyleSettingsRecord {
  const next = withoutKeys(settings, [
    responsiveKey("base", "hidden"),
    responsiveKey("tablet", "hidden"),
    responsiveKey("phone", "hidden"),
  ]);
  const hidden = { desktop: !visible.desktop, tablet: !visible.tablet, phone: !visible.phone };
  if (hidden.desktop) next[responsiveKey("base", "hidden")] = "1";
  if (hidden.tablet !== hidden.desktop) {
    next[responsiveKey("tablet", "hidden")] = hidden.tablet ? "1" : "0";
  }
  if (hidden.phone !== hidden.tablet) {
    next[responsiveKey("phone", "hidden")] = hidden.phone ? "1" : "0";
  }
  return next;
}

/** Shows or hides an element at one device width, leaving the others alone. */
export function setVisibleAt(
  settings: StyleSettingsRecord,
  breakpoint: StyleBreakpoint,
  visible: boolean,
  scope: StyleScope = "block",
): StyleSettingsRecord {
  const current = visibilityMap(settings, scope);
  return applyVisibility(settings, { ...current, [breakpointDevice(breakpoint)]: visible });
}

// ---------------------------------------------------------------------------
// Four-sided lengths (padding, margin)
// ---------------------------------------------------------------------------

export type Sides = readonly [top: number, right: number, bottom: number, left: number];

/** Expands CSS shorthand (`8px`, `8px 16px`, ...) to [top,right,bottom,left]. */
export function parseSides(value: string | undefined): Sides | null {
  if (!value) return null;
  const parts = value.trim().split(/\s+/);
  if (parts.length < 1 || parts.length > 4) return null;
  const nums = parts.map((part) => (part === "0" ? 0 : storedNumber(part)));
  if (nums.some((n) => n === undefined)) return null;
  const [a, b = a, c = a, d = b] = nums as number[];
  return [a!, b!, c!, d!];
}

const px = (n: number) => (n === 0 ? "0" : `${n}px`);

/** The shortest CSS shorthand for four sides. */
export function formatSides(sides: Sides): string {
  const [t, r, b, l] = sides;
  if (t === r && r === b && b === l) return px(t);
  if (t === b && r === l) return `${px(t)} ${px(r)}`;
  if (r === l) return `${px(t)} ${px(r)} ${px(b)}`;
  return `${px(t)} ${px(r)} ${px(b)} ${px(l)}`;
}

/** Replaces one side (0 top, 1 right, 2 bottom, 3 left) and returns shorthand. */
export function setSide(value: string | undefined, index: 0 | 1 | 2 | 3, n: number): string {
  const sides = [...(parseSides(value) ?? [0, 0, 0, 0])] as [number, number, number, number];
  sides[index] = Math.max(0, Math.min(STYLE_LIMITS.side.max, Math.round(n)));
  return formatSides(sides);
}

// ---------------------------------------------------------------------------
// Global styles
// ---------------------------------------------------------------------------

/** Sets or, for an empty value, removes a `global.*` key in a settings record. */
export function withGlobalValue(
  settings: StyleSettingsRecord,
  key: string,
  raw: string,
  sanitize: (key: string, value: string) => string | null,
): { settings: StyleSettingsRecord; valid: boolean } {
  if (raw.trim() === "") return { settings: withoutKeys(settings, [key]), valid: true };
  const value = sanitize(key, raw);
  if (value === null) return { settings, valid: false };
  return { settings: { ...settings, [key]: value }, valid: true };
}
