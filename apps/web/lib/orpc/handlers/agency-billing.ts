import "server-only";
import { listAgencyWorkspaces } from "@systemcraft/db";
import {
  billingPortalSessionSchema,
  billingStatusResultSchema,
  checkoutSessionSchema,
  ForbiddenError,
} from "@systemcraft/shared";
import { agencyProcedure, requireCapability } from "../procedures";
import {
  appOrigin,
  getStatusForOwner,
  startCheckout,
  startPortal,
  type BillingOwner,
} from "./billing";

const managedProcedure = requireCapability(
  agencyProcedure,
  "billing.manage",
);

/** A location is only billable if it belongs to the selected agency. */
async function ownerFor(
  agencyId: string,
  workspaceId?: string,
): Promise<BillingOwner> {
  if (!workspaceId) return { ownerType: "agency", ownerId: agencyId };
  const workspaces = await listAgencyWorkspaces(agencyId);
  if (!workspaces.some((workspace) => workspace.id === workspaceId)) {
    throw new ForbiddenError();
  }
  return { ownerType: "workspace", ownerId: workspaceId };
}

function billingUrl(
  owner: BillingOwner,
  checkout?: "success" | "cancelled",
): string {
  const params = new URLSearchParams({ owner: owner.ownerType });
  if (owner.ownerType === "workspace") {
    params.set("workspaceId", owner.ownerId);
  }
  if (checkout) params.set("checkout", checkout);
  return `${appOrigin()}/agency/settings/billing?${params.toString()}`;
}

export const getStatus = managedProcedure.agencyBilling.getStatus.handler(
  async ({ context, input }) => {
    const owner = await ownerFor(context.agencyId, input.workspaceId);
    return billingStatusResultSchema.parse(await getStatusForOwner(owner));
  },
);

export const createCheckout =
  managedProcedure.agencyBilling.createCheckout.handler(
    async ({ context, input }) => {
      const owner = await ownerFor(context.agencyId, input.workspaceId);
      return checkoutSessionSchema.parse(
        await startCheckout({
          owner,
          customerEmail: context.user.email,
          successUrl: billingUrl(owner, "success"),
          cancelUrl: billingUrl(owner, "cancelled"),
          idempotencyKey: input.idempotencyKey,
        }),
      );
    },
  );

export const createPortal = managedProcedure.agencyBilling.createPortal.handler(
  async ({ context, input }) => {
    const owner = await ownerFor(context.agencyId, input.workspaceId);
    return billingPortalSessionSchema.parse(
      await startPortal({ owner, returnUrl: billingUrl(owner) }),
    );
  },
);
