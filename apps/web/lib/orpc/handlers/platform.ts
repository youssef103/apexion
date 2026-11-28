import "server-only";
import {
  getAgency,
  getDb,
  getWorkspace,
  listPlatformAdmins,
  recordAdminAudit,
  setPlatformAdmin,
} from "@systemcraft/db";
import { ForbiddenError } from "@systemcraft/shared";
import { superadminProcedure } from "../procedures";

type AdminRow = { userId: string; createdAt: unknown };

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  const milliseconds = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(milliseconds)
    ? new Date(milliseconds).toISOString()
    : new Date(0).toISOString();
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

export const getCurrent = superadminProcedure.platform.getCurrent.handler(
  async ({ context }) => ({
    userId: context.user.id,
    name: context.user.name,
    email: context.user.email,
  }),
);

export const listAdmins = superadminProcedure.platform.listAdmins.handler(
  async () => {
    const admins = (await listPlatformAdmins()) as unknown as AdminRow[];
    return admins.map((admin) => ({
      userId: admin.userId,
      createdAt: toIso(admin.createdAt),
    }));
  },
);

export const setAdmin = superadminProcedure.platform.setAdmin.handler(
  async ({ context, input }) => {
    await setPlatformAdmin(input.userId, input.enabled);
    await audit(
      context,
      input.enabled ? "platform.admin.grant" : "platform.admin.revoke",
      "user",
      input.userId,
      input.enabled
        ? "Granted platform superadmin access."
        : "Revoked platform superadmin access.",
    );
    return { ok: true as const };
  },
);

export const listAgencies = superadminProcedure.platform.listAgencies.handler(
  async () => {
    const rows = await getDb().orm.public.Agency.select("id", "name").all();
    return rows.map((row) => ({ id: row.id, name: row.name }));
  },
);

export const listWorkspaces = superadminProcedure.platform.listWorkspaces.handler(
  async () => {
    const rows = await getDb()
      .orm.public.Workspace.select("id", "name", "agencyId")
      .all();
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      agencyId: row.agencyId ?? null,
    }));
  },
);

// Suspension is an audited platform action until a status column exists.
export const suspendAgency = superadminProcedure.platform.suspendAgency.handler(
  async ({ context, input }) => {
    const agency = await getAgency(input.agencyId);
    if (!agency) throw new ForbiddenError();
    await audit(
      context,
      "platform.agency.suspend",
      "agency",
      input.agencyId,
      input.reason
        ? `Suspended ${agency.name}: ${input.reason}`
        : `Suspended ${agency.name}.`,
    );
    return { ok: true as const };
  },
);

export const suspendWorkspace =
  superadminProcedure.platform.suspendWorkspace.handler(
    async ({ context, input }) => {
      const workspace = await getWorkspace(input.workspaceId);
      if (!workspace) throw new ForbiddenError();
      await audit(
        context,
        "platform.workspace.suspend",
        "workspace",
        input.workspaceId,
        input.reason
          ? `Suspended ${workspace.name}: ${input.reason}`
          : `Suspended ${workspace.name}.`,
      );
      return { ok: true as const };
    },
  );
