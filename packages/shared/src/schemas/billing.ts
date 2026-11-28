import * as z from "zod";

/** Which side of an agency owns a subscription. */
export const billingOwnerTypeSchema = z.enum(["agency", "workspace"]);
export type BillingOwnerType = z.infer<typeof billingOwnerTypeSchema>;

/** Stripe subscription states plus our own `inactive` before the first checkout. */
export const billingStatusSchema = z.enum([
  "inactive",
  "incomplete",
  "incomplete_expired",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "paused",
]);
export type BillingStatus = z.infer<typeof billingStatusSchema>;

/** What the billing page may show. No secrets and no raw Stripe ids beyond the customer id. */
export const billingStatusResultSchema = z.object({
  configured: z.boolean(),
  status: billingStatusSchema,
  priceId: z.string().nullable(),
  currentPeriodEnd: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  hasCustomer: z.boolean(),
});
export type BillingStatusResult = z.infer<typeof billingStatusResultSchema>;

export const createCheckoutSessionSchema = z.object({
  idempotencyKey: z.string().uuid().optional(),
});
export type CreateCheckoutSessionInput = z.infer<
  typeof createCheckoutSessionSchema
>;

export const checkoutSessionSchema = z.object({
  url: z.string().url(),
});
export type CheckoutSession = z.infer<typeof checkoutSessionSchema>;

export const createBillingPortalSessionSchema = z.object({});
export type CreateBillingPortalSessionInput = z.infer<
  typeof createBillingPortalSessionSchema
>;

export const billingPortalSessionSchema = z.object({
  url: z.string().url(),
});
export type BillingPortalSession = z.infer<typeof billingPortalSessionSchema>;

/**
 * Agency billing acts on the agency plan unless a location is named. The id is
 * checked against the agency's workspaces in the handler, never trusted as-is.
 */
export const agencyBillingStatusSchema = z.object({
  workspaceId: z.string().uuid().optional(),
});
export type AgencyBillingStatusInput = z.infer<
  typeof agencyBillingStatusSchema
>;

export const agencyBillingCheckoutSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  idempotencyKey: z.string().uuid().optional(),
});
export type AgencyBillingCheckoutInput = z.infer<
  typeof agencyBillingCheckoutSchema
>;

export const agencyBillingPortalSchema = z.object({
  workspaceId: z.string().uuid().optional(),
});
export type AgencyBillingPortalInput = z.infer<
  typeof agencyBillingPortalSchema
>;

/** The subset of a Stripe event we read before touching our database. */
export const stripeEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z.object({
    object: z.record(z.string(), z.unknown()),
  }),
});
