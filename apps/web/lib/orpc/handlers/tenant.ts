import "server-only";
import {
  createTenantSession,
  endTenantSession,
  findTenantSessionByHash,
  getAgency,
  getDb,
  getWorkspace,
  isPlatformAdmin,
  recordAdminAudit,
} from "@systemcraft/db";
import { ForbiddenError } from "@systemcraft/shared";
import {
  clearTenantSessionCookie,
  hashTenantSession,
  parseTenantCookie,
  setTenantSessionCookie,
  signTenantSession,
} from "@/platform/auth/tenant-session";
import {
  resolveTenantSession,
  superadminProcedure,
  tenantEntryProcedure,
  verifiedProcedure,
} from "../procedures";

type EndableSession = { userId: string; endedAt: unknown };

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

export const getSession = verifiedProcedure.tenant.getSession.handler(
  async ({ context }) => {
    const resolved = await resolveTenantSession(
      context.headers,
      context.user.id,
    );
    if (!resolved) return null;
    const session = resolved.session;
    const workspace = session.workspaceId
      ? await getWorkspace(session.workspaceId)
      : null;
    const agency = session.agencyId ? await getAgency(session.agencyId) : null;
    return {
      kind:
        session.kind === "agency"
          ? ("agency" as const)
          : ("workspace" as const),
      actorName: context.user.name,
      workspaceName: workspace?.name ?? null,
      agencyName: agency?.name ?? null,
      expiresAt: session.expiresAt ?? "",
      isSuperadmin: await isPlatformAdmin(context.user.id),
      impersonating: true as const,
    };
  },
);

export const enterWorkspace =
  tenantEntryProcedure.tenant.enterWorkspace.handler(
    async ({ context, input }) => {
      const workspace = await getDb()
        .orm.public.Workspace.select("id", "name", "agencyId")
        .where({ id: input.workspaceId })
        .first();
      if (!workspace) throw new ForbiddenError();
      const selectedAgencyId =
        (context as { agencyId?: string | null }).agencyId ?? null;
      if (!context.isSuperadmin && workspace.agencyId !== selectedAgencyId) {
        throw new ForbiddenError();
      }
      const agencyId = selectedAgencyId ?? workspace.agencyId ?? null;
      const signed = await signTenantSession({
        userId: context.user.id,
        kind: "workspace",
        workspaceId: workspace.id,
        agencyId,
        reason: input.reason ?? null,
      });
      await createTenantSession({
        token: signed.token,
        userId: context.user.id,
        kind: "workspace",
        workspaceId: workspace.id,
        agencyId,
        reason: input.reason ?? null,
        expiresAt: signed.expiresAt.toISOString(),
      });
      await audit(
        context,
        "tenant.session.start",
        "workspace",
        workspace.id,
        input.reason
          ? `Entered ${workspace.name}: ${input.reason}`
          : `Entered ${workspace.name}.`,
      );
      await setTenantSessionCookie(signed.token);
      return {
        kind: "workspace" as const,
        workspaceId: workspace.id,
        agencyId,
        expiresAt: signed.expiresAt.toISOString(),
        impersonating: true as const,
        capabilities: [...context.capabilities],
      };
    },
  );

export const enterAgency = superadminProcedure.tenant.enterAgency.handler(
  async ({ context, input }) => {
    const agency = await getAgency(input.agencyId);
    if (!agency) throw new ForbiddenError();
    const signed = await signTenantSession({
      userId: context.user.id,
      kind: "agency",
      agencyId: agency.id,
      reason: input.reason ?? null,
    });
    await createTenantSession({
      token: signed.token,
      userId: context.user.id,
      kind: "agency",
      agencyId: agency.id,
      reason: input.reason ?? null,
      expiresAt: signed.expiresAt.toISOString(),
    });
    await audit(
      context,
      "tenant.session.start",
      "agency",
      agency.id,
      input.reason
        ? `Entered ${agency.name}: ${input.reason}`
        : `Entered ${agency.name}.`,
    );
    await setTenantSessionCookie(signed.token);
    return {
      kind: "agency" as const,
      workspaceId: null,
      agencyId: agency.id,
      expiresAt: signed.expiresAt.toISOString(),
      impersonating: true as const,
      capabilities: [...context.capabilities],
    };
  },
);

export const exit = verifiedProcedure.tenant.exit.handler(
  async ({ context }) => {
    const token = parseTenantCookie(context.headers);
    if (token) {
      const hash = hashTenantSession(token);
      const record = await findTenantSessionByHash(hash);
      const session = record as unknown as EndableSession | null;
      if (
        session &&
        session.userId === context.user.id &&
        session.endedAt == null
      ) {
        await endTenantSession(hash);
        await audit(
          context,
          "tenant.session.end",
          "tenant_session",
          hash,
          "Ended a tenant session.",
        );
      }
    }
    await clearTenantSessionCookie();
    return { ok: true as const };
  },
);
