import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { BillingAlreadySubscribedError, ownerErrors } from "../errors";
import {
  agencyBillingCheckoutSchema,
  agencyBillingPortalSchema,
  agencyBillingStatusSchema,
  billingPortalSessionSchema,
  billingStatusResultSchema,
  checkoutSessionSchema,
} from "../schemas/billing";
import {
  BillingNoCustomerError,
  BillingNotConfiguredError,
} from "./billing";

const billingErrors = {
  ...ownerErrors,
  [BillingNotConfiguredError.code]: BillingNotConfiguredError,
  [BillingAlreadySubscribedError.code]: BillingAlreadySubscribedError,
};

const billingActionErrors = {
  ...billingErrors,
  [BillingNoCustomerError.code]: BillingNoCustomerError,
};

const tag = "Agency billing";

/**
 * One agency plan plus optional per-location plans. Without a workspace id the
 * procedures act on the agency's own subscription.
 */
export const agencyBillingContract = {
  getStatus: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/agency/billing",
        summary: "Get the agency's or a location's subscription state",
        description:
          "No workspace id means the agency-wide plan; otherwise the named location is used.",
        tags: [tag],
      }),
    )
    .input(agencyBillingStatusSchema)
    .output(billingStatusResultSchema),
  createCheckout: oc
    .errors(billingErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/agency/billing/checkout",
        summary: "Start a Stripe-hosted checkout for an agency or location",
        tags: [tag],
      }),
    )
    .input(agencyBillingCheckoutSchema)
    .output(checkoutSessionSchema),
  createPortal: oc
    .errors(billingActionErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/agency/billing/portal",
        summary: "Open the Stripe portal for an agency or location",
        tags: [tag],
      }),
    )
    .input(agencyBillingPortalSchema)
    .output(billingPortalSessionSchema),
};
