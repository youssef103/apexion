import "server-only";
import {
  createCustomRole,
  deleteCustomRole,
  listCustomRoles,
  recordAdminAudit,
  updateCustomRole,
} from "@systemcraft/db";
import {
  ForbiddenError,
  type Capability,
  type CustomRole,
} from "@systemcraft/shared";
import { agencyProcedure, requireCapability } from "../procedures";

function toRole(value: unknown): CustomRole {
  return value as unknown as CustomRole;
}

async function audit(
  context: { user: { id: string; name: string } },
  action: string,
  roleId: string,
  summary: string,
): Promise<void> {
  await recordAdminAudit({
    actorUserId: context.user.id,
    actorLabel: context.user.name,
    action,
    targetType: "custom_role",
    targetId: roleId,
    summary,
  });
}

const managed = requireCapability(agencyProcedure, "agency.manage");

export const list = managed.roles.list.handler(async ({ context }) => {
  const roles = await listCustomRoles(context.agencyId);
  return roles.map(toRole);
});

export const create = managed.roles.create.handler(
  async ({ context, input }) => {
    const role = await createCustomRole(context.agencyId, {
      name: input.name,
      capabilities: [...input.capabilities],
    });
    await audit(
      context,
      "agency.role.create",
      role.id,
      `Created the role ${role.name} in ${context.agency.name}.`,
    );
    return toRole(role);
  },
);

export const update = managed.roles.update.handler(
  async ({ context, input }) => {
    const existing = (await listCustomRoles(context.agencyId)).find(
      (role) => role.id === input.roleId,
    );
    if (!existing) throw new ForbiddenError();
    const capabilities: Capability[] =
      input.capabilities ?? toRole(existing).capabilities;
    const role = await updateCustomRole(context.agencyId, input.roleId, {
      name: input.name ?? existing.name,
      capabilities: [...capabilities],
    });
    if (!role) throw new ForbiddenError();
    await audit(
      context,
      "agency.role.update",
      role.id,
      `Updated the role ${role.name} in ${context.agency.name}.`,
    );
    return toRole(role);
  },
);

export const remove = managed.roles.delete.handler(
  async ({ context, input }) => {
    const existing = (await listCustomRoles(context.agencyId)).find(
      (role) => role.id === input.roleId,
    );
    if (!existing) throw new ForbiddenError();
    if (!(await deleteCustomRole(context.agencyId, input.roleId))) {
      throw new ForbiddenError();
    }
    await audit(
      context,
      "agency.role.delete",
      input.roleId,
      `Deleted the role ${existing.name} from ${context.agency.name}.`,
    );
    return { ok: true as const };
  },
);

export { remove as delete };
