import * as z from "zod";
import { marketingAdPlatformSchema } from "./marketing.ts";

// ---------------------------------------------------------------------------
// Ad manager: pixels, server-side conversions and ROI (docs 06 task 30).
// Conversions are consent-gated and identifiers are hashed before storage.

const idSchema = z.string().uuid();
const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code");

export const adPixelSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  accountId: idSchema,
  platform: z.string(),
  pixelId: z.string(),
  name: z.string(),
  status: z.enum(["connected", "disconnected", "error"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AdPixel = z.infer<typeof adPixelSchema>;

export const createAdPixelSchema = z.object({
  accountId: idSchema,
  pixelId: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
});

export const adConversionStatusSchema = z.enum([
  "simulated",
  "sent",
  "blocked_no_consent",
  "failed",
]);

export const adConversionSchema = z.object({
  id: idSchema,
  platform: z.string(),
  pixelId: z.string().nullable(),
  campaignId: idSchema.nullable(),
  eventName: z.string(),
  valueMinor: z.number().int(),
  currency: z.string(),
  consent: z.boolean(),
  status: adConversionStatusSchema,
  occurredAt: z.string(),
  createdAt: z.string(),
});
export type AdConversion = z.infer<typeof adConversionSchema>;

export const recordAdConversionSchema = z.object({
  platform: marketingAdPlatformSchema,
  pixelId: z.string().trim().min(1).max(120).nullable().default(null),
  campaignId: idSchema.nullable().default(null),
  eventName: z.string().trim().min(1).max(80),
  valueMinor: z.number().int().min(0).max(2_000_000_000).default(0),
  currency: currencySchema.default("USD"),
  /** Plain email; hashed (SHA-256) on the server and never stored as typed. */
  email: z.email().max(254).nullable().default(null),
  /** Without consent nothing is sent and no identifier is kept. */
  consent: z.boolean(),
});

export const adRoiRowSchema = z.object({
  campaignId: idSchema,
  name: z.string(),
  platform: z.string(),
  currency: z.string(),
  spendMinor: z.number().int(),
  revenueMinor: z.number().int(),
  conversions: z.number().int(),
  roas: z.number().nullable(),
  cpaMinor: z.number().int().nullable(),
});
export type AdRoiRow = z.infer<typeof adRoiRowSchema>;

export const adRoiSchema = z.object({
  rows: z.array(adRoiRowSchema),
});

/** Return on ad spend: revenue divided by spend; null when nothing was spent. */
export function roasFrom(
  spendMinor: number,
  revenueMinor: number,
): number | null {
  if (spendMinor <= 0) return null;
  return Math.round((revenueMinor / spendMinor) * 100) / 100;
}

/** Cost per acquisition in minor units; null without conversions. */
export function cpaFrom(
  spendMinor: number,
  conversions: number,
): number | null {
  if (conversions <= 0) return null;
  return Math.round(spendMinor / conversions);
}

/** Provider stats report spend in major units (e.g. 12.34). */
export function spendToMinor(spend: number): number {
  return Number.isFinite(spend) ? Math.round(spend * 100) : 0;
}
