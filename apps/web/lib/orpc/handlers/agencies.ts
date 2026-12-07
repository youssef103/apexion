import "server-only";
import {
  getAgency,
  getAgencyOwner,
  getCustomRoleCapabilities,
  getDb,
  isPlatformAdmin,
  listAgenciesForUser,
  listAgencyMembers,
  listAgencyWorkspaces,
  recordAdminAudit,
} from "@systemcraft/db";
import {
  builtInCapabilities,
  ForbiddenError,
  type AgencyMember,
} from "@systemcraft/shared";
import {
  signAgencySession,
  setAgencyCookie,
} from "@/platform/auth/tenant-session";
import {
  agencyProcedure,
  requireCapability,
  verifiedProcedure,
} from "../procedures";

type AgencySummary = { id: string; name: string };
type AgencyRow = {
  id: string;
  agencyId: string;
  userId: string;
  builtInRole: "owner" | "admin" | "member";
  roleId: string | null;
  name: string;
  avatarUrl: string | null;
};

const memberFields = [
  "id",
  "agencyId",
  "userId",
  "builtInRole",
  "roleId",
  "name",
  "avatarUrl",
] as const;

function toSummary(value: unknown): AgencySummary {
  const row = value as { id: string; name: string };
  return { id: row.id, name: row.name };
}

function toMember(value: unknown): AgencyMember {
  return value as unknown as AgencyMember;
}

async function audit(
  context: { user: { id: string; name: string } },
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
): Promise<void> {
  await recordAdminAudit({
    actorUserId: context.user.id,
    actorLabel: context.user.name,
    action,
    targetType,
    targetId,
    summary,
  });
}

async function assignableRole(
  agencyId: string,
  role: { builtInRole: "admin" | "member" } | { roleId: string },
  actorCapabilities: readonly string[],
) {
  if ("roleId" in role) {
    const found = await getDb()
      .orm.public.CustomRole.select("id")
      .where({ id: role.roleId, agencyId })
      .first();
    if (!found) throw new ForbiddenError();
    // Nobody may grant a capability they do not already hold. This stops an
    // admin from assigning itself a custom role with agency or billing power.
    const granted =
      (await getCustomRoleCapabilities(agencyId, role.roleId)) ?? [];
    if (granted.some((capability) => !actorCapabilities.includes(capability))) {
      throw new ForbiddenError();
    }
    return { builtInRole: "member" as const, roleId: role.roleId };
  }
  if (
    role.builtInRole === "admin" &&
    builtInCapabilities.admin.some(
      (capability) => !actorCapabilities.includes(capability),
    )
  ) {
    throw new ForbiddenError();
  }
  return { builtInRole: role.builtInRole, roleId: null };
}

export const list = verifiedProcedure.agency.list.handler(
  async ({ context }) => {
    const agencies = await listAgenciesForUser(context.user.id);
    return (agencies as unknown as AgencySummary[]).map(toSummary);
  },
);

export const get = agencyProcedure.agency.get.handler(async ({ context }) => ({
  id: context.agency.id,
  name: context.agency.name,
}));

export const listWorkspaces = agencyProcedure.agency.listWorkspaces.handler(
  async ({ context }) => {
    const workspaces = await listAgencyWorkspaces(context.agencyId);
    return workspaces.map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
    }));
  },
);

export const createWorkspace = requireCapability(
  agencyProcedure,
  "workspaces.create",
).agency.createWorkspace.handler(async ({ context, input }) => {
  const workspace = await getDb().transaction(async (tx) => {
    const created = await tx.orm.public.Workspace.select("id", "name").create({
      name: input.name,
      agencyId: context.agencyId,
    });
    await tx.orm.public.Widget.select("id").create({
      workspaceId: created.id,
      name: "Default widget",
    });
    return created;
  });
  await audit(
    context,
    "agency.workspace.create",
    "workspace",
    workspace.id,
    `Created the workspace ${workspace.name} in ${context.agency.name}.`,
  );
  return { id: workspace.id, name: workspace.name };
});

export const select = verifiedProcedure.agency.select.handler(
  async ({ context, input }) => {
    const allowed =
      (await isPlatformAdmin(context.user.id)) ||
      (
        (await listAgenciesForUser(
          context.user.id,
        )) as unknown as AgencySummary[]
      ).some((agency) => agency.id === input.agencyId);
    if (!allowed || !(await getAgency(input.agencyId))) {
      throw new ForbiddenError();
    }
    await setAgencyCookie(
      await signAgencySession(context.user.id, input.agencyId),
    );
    return { ok: true as const };
  },
);

export const listMembers = requireCapability(
  agencyProcedure,
  "users.manage",
).agency.listMembers.handler(async ({ context }) => {
  const [members, owner] = await Promise.all([
    listAgencyMembers(context.agencyId),
    getAgencyOwner(context.agencyId),
  ]);
  return {
    members: members.map(toMember),
    owner: owner ? { userId: owner.userId, name: owner.name } : null,
  };
});

export const inviteMember = requireCapability(
  agencyProcedure,
  "users.manage",
).agency.inviteMember.handler(async ({ context, input }) => {
  const existing = (await listAgencyMembers(
    context.agencyId,
  )) as unknown as AgencyRow[];
  if (existing.some((member) => member.userId === input.userId)) {
    throw new ForbiddenError();
  }
  const role = await assignableRole(
    context.agencyId,
    input.role,
    context.capabilities,
  );
  const member = await getDb()
    .orm.public.AgencyMember.select(...memberFields)
    .create({
      agencyId: context.agencyId,
      userId: input.userId,
      builtInRole: role.builtInRole,
      roleId: role.roleId,
      name: input.name,
    });
  await audit(
    context,
    "agency.member.invite",
    "agency_member",
    member.id,
    `Added ${member.name} to ${context.agency.name}.`,
  );
  return toMember(member);
});

export const updateMemberRole = requireCapability(
  agencyProcedure,
  "users.manage",
).agency.updateMemberRole.handler(async ({ context, input }) => {
  const members = (await listAgencyMembers(
    context.agencyId,
  )) as unknown as AgencyRow[];
  const target = members.find((member) => member.id === input.memberId);
  if (!target) throw new ForbiddenError();
  if (target.builtInRole === "owner") {
    const owners = members.filter((member) => member.builtInRole === "owner");
    if (owners.length <= 1) throw new ForbiddenError();
  }
  const role = await assignableRole(
    context.agencyId,
    input.role,
    context.capabilities,
  );
  await getDb()
    .orm.public.AgencyMember.select("id")
    .where({ id: input.memberId, agencyId: context.agencyId })
    .update(role);
  const updated = await getDb()
    .orm.public.AgencyMember.select(...memberFields)
    .where({ id: input.memberId, agencyId: context.agencyId })
    .first();
  if (!updated) throw new ForbiddenError();
  await audit(
    context,
    "agency.member.role",
    "agency_member",
    updated.id,
    `Changed the role of ${updated.name} in ${context.agency.name}.`,
  );
  return toMember(updated);
});

export const removeMember = requireCapability(
  agencyProcedure,
  "users.manage",
).agency.removeMember.handler(async ({ context, input }) => {
  const members = (await listAgencyMembers(
    context.agencyId,
  )) as unknown as AgencyRow[];
  const target = members.find((member) => member.id === input.memberId);
  if (!target) throw new ForbiddenError();
  if (target.builtInRole === "owner") {
    const owners = members.filter((member) => member.builtInRole === "owner");
    if (owners.length <= 1) throw new ForbiddenError();
  }
  await getDb()
    .orm.public.AgencyMember.select("id")
    .where({ id: input.memberId, agencyId: context.agencyId })
    .delete();
  await audit(
    context,
    "agency.member.remove",
    "agency_member",
    target.id,
    `Removed ${target.name} from ${context.agency.name}.`,
  );
  return { ok: true as const };
});
