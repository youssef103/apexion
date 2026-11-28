import { error, oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { BillingAlreadySubscribedError, ownerErrors } from "../errors";
import {
  billingPortalSessionSchema,
  billingStatusResultSchema,
  checkoutSessionSchema,
  createBillingPortalSessionSchema,
  createCheckoutSessionSchema,
} from "../schemas/billing";

export const BillingNotConfiguredError = error("BILLING_NOT_CONFIGURED", {
  message: "Billing isn't configured for this deployment.",
});
export const BillingNoCustomerError = error("BILLING_NO_CUSTOMER", {
  message: "Add a payment method before managing billing.",
});

const billingErrors = {
  ...ownerErrors,
  [BillingNotConfiguredError.code]: BillingNotConfiguredError,
  [BillingAlreadySubscribedError.code]: BillingAlreadySubscribedError,
};

const billingActionErrors = {
  ...billingErrors,
  [BillingNoCustomerError.code]: BillingNoCustomerError,
};

const tag = "Billing";

/** Stripe-hosted checkout and portal; no card data ever reaches our app. */
export const billingContract = {
  getStatus: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/billing",
        summary: "Get the workspace's subscription state",
        description:
          "`configured` is false when this deployment has no Stripe keys; the remaining fields mirror what the webhook last saved.",
        tags: [tag],
      }),
    )
    .output(billingStatusResultSchema),
  createCheckout: oc
    .errors(billingErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/billing/checkout",
        summary: "Start a Stripe-hosted subscription checkout",
        tags: [tag],
      }),
    )
    .input(createCheckoutSessionSchema)
    .output(checkoutSessionSchema),
  createPortal: oc
    .errors(billingActionErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/billing/portal",
        summary: "Open the Stripe-hosted customer portal",
        tags: [tag],
      }),
    )
    .input(createBillingPortalSessionSchema)
    .output(billingPortalSessionSchema),
};
