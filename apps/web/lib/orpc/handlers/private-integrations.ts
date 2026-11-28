import "server-only";
import {
  createPrivateIntegration,
  listPrivateIntegrations,
  recordSettingsAudit,
  revokePrivateIntegration,
} from "@systemcraft/db";
import {
  apiScopes,
  ForbiddenError,
  PrivateIntegrationNotFoundError,
} from "@systemcraft/shared";
import { ownerOnlyProcedure, ownerProcedure } from "../procedures";

export const scopes = ownerProcedure.privateIntegrations.scopes.handler(
  async () => apiScopes.map((scope) => ({ ...scope })),
);

export const list = ownerProcedure.privateIntegrations.list.handler(
  async ({ context }) => listPrivateIntegrations(context.workspaceId),
);

export const create = ownerOnlyProcedure.privateIntegrations.create.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const created = await createPrivateIntegration(context.workspaceId, {
      name: input.name,
      description: input.description ?? null,
      scopes: input.scopes,
      expiresAt: input.expiresAt ?? null,
      createdByName: context.member.name,
    });
    await recordSettingsAudit(context.workspaceId, {
      name: `Integration ${input.name}`,
      module: "settings",
      action: "created",
      actor: { id: context.member.id, name: context.member.name },
    });
    return created;
  },
);

export const revoke = ownerOnlyProcedure.privateIntegrations.revoke.handler(
  async ({ context, input }) => {
    const revoked = await revokePrivateIntegration(
      context.workspaceId,
      input.id,
    );
    if (!revoked) throw new PrivateIntegrationNotFoundError();
    await recordSettingsAudit(context.workspaceId, {
      name: `Integration ${input.id}`,
      module: "settings",
      action: "deleted",
      actor: { id: context.member.id, name: context.member.name },
    });
    return { ok: true as const };
  },
);
