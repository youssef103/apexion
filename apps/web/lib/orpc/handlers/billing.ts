import "server-only";
import { randomUUID } from "node:crypto";
import { getBillingSubscription } from "@systemcraft/db";
import {
  BillingAlreadySubscribedError,
  BillingNoCustomerError,
  BillingNotConfiguredError,
  billingPortalSessionSchema,
  billingStatusResultSchema,
  checkoutSessionSchema,
} from "@systemcraft/shared";
import { ownerOnlyProcedure, ownerProcedure } from "../procedures";
import { env } from "@/platform/config/env";

const STRIPE_API = "https://api.stripe.com/v1";

type StripeConfig = { secretKey: string; priceId: string };
export type BillingOwner = {
  ownerType: "agency" | "workspace";
  ownerId: string;
};

type RequestParams = Record<
  string,
  string | number | boolean | undefined | null
>;

function stripeConfig(): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const priceId = env.STRIPE_PRICE_ID?.trim();
  return secretKey && priceId ? { secretKey, priceId } : null;
}

export function appOrigin(): string {
  const value = process.env["NEXT_PUBLIC_APP_URL"]?.trim();
  if (!value) throw new Error("NEXT_PUBLIC_APP_URL is not set");
  return new URL(value).origin;
}

/**
 * Stripe's REST API with form encoding and Basic-style bearer auth. Mutating
 * calls carry an idempotency key; only the HTTP status is logged on failure,
 * never a response body, which can contain customer details.
 */
async function stripeRequest(
  config: StripeConfig,
  path: string,
  params: RequestParams,
  idempotencyKey?: string,
): Promise<unknown> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) body.append(key, String(value));
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  const response = await fetch(`${STRIPE_API}${path}`, {
    method: "POST",
    headers,
    body: body.toString(),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Stripe request failed with status ${response.status}`);
  }
  return response.json();
}

function ownerMetadata(owner: BillingOwner): RequestParams {
  return owner.ownerType === "agency"
    ? {
        "metadata[agencyId]": owner.ownerId,
        "subscription_data[metadata][agencyId]": owner.ownerId,
      }
    : {
        "metadata[workspaceId]": owner.ownerId,
        "subscription_data[metadata][workspaceId]": owner.ownerId,
      };
}

export async function getStatusForOwner(owner: BillingOwner) {
  const subscription = await getBillingSubscription(owner);
  return {
    configured: stripeConfig() !== null,
    status: subscription?.status ?? "inactive",
    priceId: subscription?.priceId ?? null,
    currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd ?? false,
    hasCustomer: subscription?.stripeCustomerId != null,
  };
}

/**
 * Shared by the workspace and agency procedures. The owner discriminator is
 * sent in both session and subscription metadata so every webhook can name its
 * owner without guessing from the customer id.
 */
export async function startCheckout(input: {
  owner: BillingOwner;
  customerEmail: string | null;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey?: string;
}) {
  const config = stripeConfig();
  if (!config) throw new BillingNotConfiguredError();

  const subscription = await getBillingSubscription(input.owner);
  if (subscription?.status === "active") {
    throw new BillingAlreadySubscribedError();
  }
  const response = await stripeRequest(
    config,
    "/checkout/sessions",
    {
      mode: "subscription",
      "line_items[0][price]": config.priceId,
      "line_items[0][quantity]": 1,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.owner.ownerId,
      "metadata[ownerType]": input.owner.ownerType,
      "subscription_data[metadata][ownerType]": input.owner.ownerType,
      ...ownerMetadata(input.owner),
      ...(subscription?.stripeCustomerId
        ? { customer: subscription.stripeCustomerId }
        : input.customerEmail
          ? { customer_email: input.customerEmail }
          : {}),
    },
    input.idempotencyKey ??
      `${input.owner.ownerType}:${input.owner.ownerId}:checkout`,
  );
  return checkoutSessionSchema.parse(response);
}

export async function startPortal(input: {
  owner: BillingOwner;
  returnUrl: string;
}) {
  const config = stripeConfig();
  if (!config) throw new BillingNotConfiguredError();

  const subscription = await getBillingSubscription(input.owner);
  if (!subscription?.stripeCustomerId) throw new BillingNoCustomerError();

  const response = await stripeRequest(
    config,
    "/billing_portal/sessions",
    {
      customer: subscription.stripeCustomerId,
      return_url: input.returnUrl,
    },
    randomUUID(),
  );
  return billingPortalSessionSchema.parse(response);
}

export const getStatus = ownerProcedure.billing.getStatus.handler(
  async ({ context }) =>
    billingStatusResultSchema.parse(
      await getStatusForOwner({
        ownerType: "workspace",
        ownerId: context.workspaceId,
      }),
    ),
);

export const createCheckout = ownerOnlyProcedure.billing.createCheckout.handler(
  async ({ context, input }) =>
    startCheckout({
      owner: { ownerType: "workspace", ownerId: context.workspaceId },
      customerEmail: context.user.email,
      successUrl: `${appOrigin()}/dashboard/settings/billing?checkout=success`,
      cancelUrl: `${appOrigin()}/dashboard/settings/billing?checkout=cancelled`,
      idempotencyKey: input.idempotencyKey,
    }),
);

export const createPortal = ownerOnlyProcedure.billing.createPortal.handler(
  async ({ context }) =>
    startPortal({
      owner: { ownerType: "workspace", ownerId: context.workspaceId },
      returnUrl: `${appOrigin()}/dashboard/settings/billing`,
    }),
);
