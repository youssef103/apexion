import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export const billingStatusValues = [
  "inactive",
  "incomplete",
  "incomplete_expired",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "paused",
] as const;
export type BillingStatusValue = (typeof billingStatusValues)[number];

export const billingOwnerTypes = ["agency", "workspace"] as const;
export type BillingOwnerType = (typeof billingOwnerTypes)[number];

/** The two independent kinds of subscription: agency-wide and per-location. */
export type BillingOwnerKey = {
  ownerType: BillingOwnerType;
  ownerId: string;
};

export type BillingSubscriptionRecord = BillingOwnerKey & {
  workspaceId: string | null;
  agencyId: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  status: BillingStatusValue;
  priceId: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
};

const subscriptionFields = [
  "id",
  "ownerType",
  "agencyId",
  "workspaceId",
  "stripeCustomerId",
  "stripeSubscriptionId",
  "status",
  "priceId",
  "currentPeriodEnd",
  "cancelAtPeriodEnd",
] as const;

type SubscriptionRow = {
  id: string;
  ownerType: string;
  agencyId: string | null;
  workspaceId: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  status: string;
  priceId: string | null;
  currentPeriodEnd: { toString(): string } | null;
  cancelAtPeriodEnd: boolean;
};

function toStatus(value: string): BillingStatusValue {
  return billingStatusValues.includes(value as BillingStatusValue)
    ? (value as BillingStatusValue)
    : "inactive";
}

function toRecord(row: SubscriptionRow): BillingSubscriptionRecord {
  const ownerType: BillingOwnerType =
    row.ownerType === "agency" ? "agency" : "workspace";
  const ownerId =
    ownerType === "agency" ? row.agencyId : row.workspaceId;
  if (!ownerId) {
    throw new Error(`Billing subscription ${row.id} has no ${ownerType} owner`);
  }
  return {
    ownerType,
    ownerId,
    workspaceId: row.workspaceId,
    agencyId: row.agencyId,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    status: toStatus(row.status),
    priceId: row.priceId,
    currentPeriodEnd: row.currentPeriodEnd
      ? row.currentPeriodEnd.toString()
      : null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}

/** Milliseconds since the epoch; the column stores a Temporal instant. */
export type BillingSubscriptionPatch = {
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  status?: BillingStatusValue;
  priceId?: string | null;
  currentPeriodEnd?: number | null;
  cancelAtPeriodEnd?: boolean;
};

function toColumnValues(patch: BillingSubscriptionPatch) {
  return {
    ...(patch.stripeCustomerId !== undefined
      ? { stripeCustomerId: patch.stripeCustomerId }
      : {}),
    ...(patch.stripeSubscriptionId !== undefined
      ? { stripeSubscriptionId: patch.stripeSubscriptionId }
      : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.priceId !== undefined ? { priceId: patch.priceId } : {}),
    ...(patch.currentPeriodEnd !== undefined
      ? {
          currentPeriodEnd:
            patch.currentPeriodEnd === null
              ? null
              : Temporal.Instant.fromEpochMilliseconds(patch.currentPeriodEnd),
        }
      : {}),
    ...(patch.cancelAtPeriodEnd !== undefined
      ? { cancelAtPeriodEnd: patch.cancelAtPeriodEnd }
      : {}),
  };
}

function ownerWhere(owner: BillingOwnerKey) {
  return owner.ownerType === "agency"
    ? ({ ownerType: "agency", agencyId: owner.ownerId } as const)
    : ({ ownerType: "workspace", workspaceId: owner.ownerId } as const);
}

function ownerValues(owner: BillingOwnerKey) {
  return {
    ownerType: owner.ownerType,
    agencyId: owner.ownerType === "agency" ? owner.ownerId : null,
    workspaceId: owner.ownerType === "workspace" ? owner.ownerId : null,
  };
}

/** A workspace id alone still means a workspace-owned subscription. */
function toOwner(value: string | BillingOwnerKey): BillingOwnerKey {
  return typeof value === "string"
    ? { ownerType: "workspace", ownerId: value }
    : value;
}

export async function getBillingSubscriptionForOwner(
  owner: BillingOwnerKey,
): Promise<BillingSubscriptionRecord | null> {
  const row = await getDb()
    .orm.public.BillingSubscription.select(...subscriptionFields)
    .where(ownerWhere(owner))
    .first();
  return row ? toRecord(row as SubscriptionRow) : null;
}

/** Legacy callers pass a bare workspace id. */
export async function getBillingSubscription(
  ownerOrWorkspaceId: string | BillingOwnerKey,
): Promise<BillingSubscriptionRecord | null> {
  return getBillingSubscriptionForOwner(toOwner(ownerOrWorkspaceId));
}

/** Stripe never knows our owner ids; webhooks map a customer back to one. */
export async function findBillingSubscriptionByCustomerId(
  customerId: string,
): Promise<BillingSubscriptionRecord | null> {
  const row = await getDb()
    .orm.public.BillingSubscription.select(...subscriptionFields)
    .where({ stripeCustomerId: customerId })
    .first();
  return row ? toRecord(row as SubscriptionRow) : null;
}

/** Creates the row on first webhook or checkout, then converges on the race. */
export async function upsertBillingSubscriptionForOwner(
  owner: BillingOwnerKey,
  patch: BillingSubscriptionPatch,
): Promise<BillingSubscriptionRecord> {
  const values = { ...toColumnValues(patch), ...ownerValues(owner) };
  const existing = await getBillingSubscriptionForOwner(owner);
  if (existing) {
    const row = await getDb()
      .orm.public.BillingSubscription.select(...subscriptionFields)
      .where(ownerWhere(owner))
      .update(values);
    return toRecord(row as SubscriptionRow);
  }
  try {
    const row = await getDb()
      .orm.public.BillingSubscription.select(...subscriptionFields)
      .create(values);
    return toRecord(row as SubscriptionRow);
  } catch (error) {
    // Only a concurrent create of the SAME owner may be retried. A Stripe id
    // already belonging to a different owner is a real conflict and surfaces.
    if (
      !isUniqueViolation(error, {
        prefix: "billing_subscriptions_owner_type_",
      })
    ) {
      throw error;
    }
    const winner = await getBillingSubscriptionForOwner(owner);
    if (!winner) throw error;
    const row = await getDb()
      .orm.public.BillingSubscription.select(...subscriptionFields)
      .where(ownerWhere(owner))
      .update(values);
    return toRecord(row as SubscriptionRow);
  }
}

/** Legacy callers pass a bare workspace id. */
export async function upsertBillingSubscription(
  ownerOrWorkspaceId: string | BillingOwnerKey,
  patch: BillingSubscriptionPatch,
): Promise<BillingSubscriptionRecord> {
  return upsertBillingSubscriptionForOwner(toOwner(ownerOrWorkspaceId), patch);
}

/**
 * Stripe delivers at-least-once. The first writer of an event id wins; every
 * later delivery is a no-op. Holds no tenant data, only the provider's id.
 */
export async function recordStripeWebhookEvent(
  eventId: string,
  type: string,
): Promise<boolean> {
  try {
    await getDb().orm.public.StripeWebhookEvent.select("id").create({
      id: eventId,
      type,
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error, { prefix: "stripe_webhook_events" })) {
      return false;
    }
    throw error;
  }
}

/** Frees the dedupe key so Stripe's retry can process a failed event. */
export async function deleteStripeWebhookEvent(eventId: string): Promise<void> {
  await getDb()
    .orm.public.StripeWebhookEvent.select("id")
    .where({ id: eventId })
    .delete();
}
