import { createHmac, timingSafeEqual } from "node:crypto";
import {
  deleteStripeWebhookEvent,
  findBillingSubscriptionByCustomerId,
  getAgency,
  getWorkspace,
  recordStripeWebhookEvent,
  upsertBillingSubscription,
  type BillingStatusValue,
  type BillingSubscriptionPatch,
} from "@systemcraft/db";
import { billingStatusSchema, stripeEventSchema } from "@systemcraft/shared";
import { env } from "@/platform/config/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOLERANCE_MS = 5 * 60 * 1000;

type StripeEvent = {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** All v1 signatures in the header are checked during secret rotation. */
function validSignature(
  rawBody: string,
  header: string | null,
  secret: string,
): boolean {
  if (!header) return false;
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  if (!timestamp || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Date.now() - Number(timestamp) * 1000) > TOLERANCE_MS) {
    return false;
  }

  const expected = Buffer.from(
    createHmac("sha256", secret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex"),
    "hex",
  );
  return parts.some((part) => {
    if (!part.startsWith("v1=")) return false;
    const provided = Buffer.from(part.slice(3), "hex");
    return (
      provided.length === expected.length && timingSafeEqual(provided, expected)
    );
  });
}

type OwnerType = "agency" | "workspace";
type Owner = { ownerType: OwnerType; ownerId: string };

type OwnerCandidate = {
  ownerType: OwnerType | null;
  ownerId: string | null;
};

/** Metadata may live on the event object, its parent subscription, or the subscription itself. */
function metadataFrom(
  eventObject: Record<string, unknown>,
): Record<string, unknown> | null {
  const direct = object(eventObject["metadata"]);
  // Stripe invoices always carry an empty metadata object; prefer nested
  // subscription metadata when the direct object has no owner information.
  const hasOwner = (value: Record<string, unknown> | null): boolean =>
    value !== null &&
    (text(value["ownerType"]) !== null ||
      text(value["workspaceId"]) !== null ||
      text(value["agencyId"]) !== null);
  if (hasOwner(direct)) return direct;

  const parent = object(eventObject["parent"]);
  const subscriptionDetails = parent
    ? object(parent["subscription_details"])
    : null;
  const parentMetadata = subscriptionDetails
    ? object(subscriptionDetails["metadata"])
    : null;
  if (hasOwner(parentMetadata)) return parentMetadata;
  const subscription = object(eventObject["subscription"]);
  const subscriptionMetadata = subscription
    ? object(subscription["metadata"])
    : null;
  if (hasOwner(subscriptionMetadata)) return subscriptionMetadata;
  return direct ?? parentMetadata ?? subscriptionMetadata;
}

/** Never infer an owner type from a missing discriminator. */
function ownerCandidate(eventObject: Record<string, unknown>): OwnerCandidate {
  const metadata = metadataFrom(eventObject);
  const rawType = text(metadata?.["ownerType"]);
  const reference = text(eventObject["client_reference_id"]);
  if (rawType === "agency") {
    return {
      ownerType: "agency",
      ownerId: text(metadata?.["agencyId"]) ?? reference,
    };
  }
  // Legacy workspace metadata predates the discriminator; that is the one
  // explicit shape we still understand.
  if (rawType === "workspace" || text(metadata?.["workspaceId"])) {
    return {
      ownerType: "workspace",
      ownerId: text(metadata?.["workspaceId"]) ?? reference,
    };
  }
  return { ownerType: null, ownerId: null };
}

function customerIdFrom(eventObject: Record<string, unknown>): string | null {
  return (
    text(eventObject["customer"]) ??
    text(object(eventObject["customer"])?.["id"])
  );
}

function statusFrom(value: unknown): BillingStatusValue {
  const parsed = billingStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : "inactive";
}

function priceIdFrom(eventObject: Record<string, unknown>): string | null {
  const items = object(eventObject["items"]);
  const data = items?.["data"];
  if (!Array.isArray(data) || data.length === 0) return null;
  const price = object(object(data[0])?.["price"]);
  return text(price?.["id"]);
}

/**
 * The owner discriminator comes from metadata we set on the Stripe session,
 * never from a bare id. Either way the id is checked against its own table and
 * a customer fallback can only resolve the same owner type.
 */
async function resolveOwner(
  eventObject: Record<string, unknown>,
): Promise<Owner | null> {
  const candidate = ownerCandidate(eventObject);
  if (candidate.ownerType && candidate.ownerId) {
    const exists =
      candidate.ownerType === "agency"
        ? await getAgency(candidate.ownerId)
        : await getWorkspace(candidate.ownerId);
    return exists
      ? { ownerType: candidate.ownerType, ownerId: candidate.ownerId }
      : null;
  }
  // Invoice events carry owner metadata on the subscription, not the invoice.
  // A customer already mapped to an owner is authoritative and avoids any
  // guess about the type.
  const customerId = customerIdFrom(eventObject);
  if (customerId) {
    const known = await findBillingSubscriptionByCustomerId(customerId);
    if (known) {
      return known.ownerType === "agency" || known.ownerType === "workspace"
        ? { ownerType: known.ownerType, ownerId: known.ownerId }
        : null;
    }
  }
  return null;
}

/** An unmatched customer is fine; a customer owned by someone else is not. */
async function ownsCustomer(
  eventObject: Record<string, unknown>,
  owner: Owner,
): Promise<boolean> {
  const customerId = customerIdFrom(eventObject);
  if (!customerId) return true;
  const known = await findBillingSubscriptionByCustomerId(customerId);
  return (
    !known ||
    (known.ownerType === owner.ownerType && known.ownerId === owner.ownerId)
  );
}

async function updateForOwner(
  eventObject: Record<string, unknown>,
  patch: BillingSubscriptionPatch,
): Promise<void> {
  const owner = await resolveOwner(eventObject);
  if (!owner || !(await ownsCustomer(eventObject, owner))) {
    // An unresolved owner must not be acked: deleting the event id lets Stripe
    // retry instead of silently losing a payment-state change.
    throw new Error("Could not resolve the billing owner for this event");
  }
  await upsertBillingSubscription(owner, patch);
}

async function processEvent(event: StripeEvent): Promise<void> {
  const eventObject = event.data.object;

  if (event.type === "checkout.session.completed") {
    const customerId = customerIdFrom(eventObject);
    const subscriptionId = text(eventObject["subscription"]);
    if (customerId || subscriptionId) {
      const priceId = env.STRIPE_PRICE_ID?.trim();
      await updateForOwner(eventObject, {
        ...(customerId ? { stripeCustomerId: customerId } : {}),
        ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
        ...(priceId ? { priceId } : {}),
      });
    }
    return;
  }

  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const customerId = customerIdFrom(eventObject);
    const subscriptionId = text(eventObject["id"]);
    const periodEnd = eventObject["current_period_end"];
    const priceId = priceIdFrom(eventObject);
    await updateForOwner(eventObject, {
      ...(customerId ? { stripeCustomerId: customerId } : {}),
      ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
      status:
        event.type === "customer.subscription.deleted"
          ? "canceled"
          : statusFrom(eventObject["status"]),
      ...(priceId ? { priceId } : {}),
      ...(typeof periodEnd === "number"
        ? { currentPeriodEnd: Math.round(periodEnd * 1000) }
        : {}),
      cancelAtPeriodEnd: eventObject["cancel_at_period_end"] === true,
    });
    return;
  }

  if (event.type === "invoice.payment_failed") {
    await updateForOwner(eventObject, { status: "past_due" });
  }
}

/** Stripe calls this at least once; the signature is checked before parsing. */
export async function POST(request: Request): Promise<Response> {
  const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (
    !validSignature(rawBody, request.headers.get("stripe-signature"), secret)
  ) {
    return Response.json({ error: "invalid_signature" }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  const event = stripeEventSchema.safeParse(payload);
  if (!event.success) {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  if (!(await recordStripeWebhookEvent(event.data.id, event.data.type))) {
    return Response.json({ received: true }, { status: 200 });
  }

  try {
    await processEvent(event.data);
  } catch {
    await deleteStripeWebhookEvent(event.data.id);
    return Response.json({ error: "processing_failed" }, { status: 500 });
  }
  return Response.json({ received: true }, { status: 200 });
}
