import "server-only";
import {
  findMemberInWorkspace,
  findMembershipByUserId,
  findPortalInviteById,
  findPortalSessionByTokenHash,
  findTenantSessionByHash,
  getAgency,
  getDb,
  getCustomRoleCapabilities,
  getWidgetAllowedDomains,
  getWorkspace,
  getWorkspaceFeatures,
  isPlatformAdmin,
  listAgenciesForUser,
  setPlatformAdmin,
  listAgencyMembers,
  recordSettingsAudit,
  verifyPrivateIntegrationToken,
  type MemberRecord,
  type TenantSessionRecord,
  type WorkspaceFeaturesRecord,
} from "@systemcraft/db";
import {
  builtInCapabilities,
  capabilitySchema,
  contract,
  DomainNotAllowedError,
  EmailNotVerifiedError,
  FeatureDisabledError,
  ForbiddenError,
  PortalSessionInvalidError,
  UnauthorizedError,
  VisitorUnauthorizedError,
  WorkspaceRequiredError,
  type Capability,
} from "@systemcraft/shared";
import { implement } from "@orpc/server";
import { describeWrite, isAuditedWrite } from "./audit-writes";
import { auth } from "@/platform/auth/server";
import {
  hashTenantSession,
  parseAgencyCookie,
  parseTenantCookie,
  verifyAgencySession,
  verifyTenantSession,
} from "@/platform/auth/tenant-session";
import {
  hashPortalSessionValue,
  parsePortalCookie,
} from "@/lib/sites/portal-session";
import {
  bearerToken,
  isHostAllowed,
  resolveVisitorToken,
} from "@/lib/visitor/session";
import { env } from "@/platform/config/env";

/**
 * `authOverride` is server-only. The public RPC handler builds context from
 * request headers alone, so a client can never supply this marker; only the
 * MCP route sets it after verifying the bearer token.
 */
export type BaseContext = {
  headers: Headers;
  /** Response headers a handler may append to (e.g. a Set-Cookie); RPC route only. */
  resHeaders?: Headers;
  apiMethod?: string;
  authOverride?: { user: SessionUser; workspaceId?: string };
};

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

type IntegrationPrincipal = {
  workspaceId: string;
  integrationId: string;
  scopes: string[];
};

type AgencyRole = "owner" | "admin" | "member";
type AgencySummaryLike = { id: string; name: string };

export type AgencyMemberContext = {
  id: string;
  agencyId: string;
  userId: string;
  builtInRole: AgencyRole;
  roleId: string | null;
  name: string;
  avatarUrl: string | null;
};

export const allCapabilities: readonly Capability[] = capabilitySchema.options;

export const base = implement(contract).$context<BaseContext>();

const bootstrappedSuperadmins = new Set<string>();

function bootstrapEmails(): Set<string> {
  return new Set(
    (env.SUPERADMIN_EMAILS ?? "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.length > 0),
  );
}

/** A signed-in owner whose email is verified. They may not have a workspace yet. */
export const verifiedProcedure = base.use(async ({ context, next }) => {
  let sessionUser: SessionUser;
  if (context.authOverride) {
    sessionUser = context.authOverride.user;
  } else {
    const { data } = await auth.getSession();
    const user = data?.user;
    if (!user) {
      throw new UnauthorizedError();
    }
    if (!user.emailVerified) {
      throw new EmailNotVerifiedError();
    }
    if (
      !bootstrappedSuperadmins.has(user.id) &&
      bootstrapEmails().has(user.email.toLowerCase())
    ) {
      await setPlatformAdmin(user.id, true);
      bootstrappedSuperadmins.add(user.id);
    }
    sessionUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image ?? null,
    };
  }
  return next({ context: { user: sessionUser } });
});

function capabilitiesForRole(role: AgencyRole): Capability[] {
  return [...builtInCapabilities[role]];
}

function toAgencyMember(value: unknown): AgencyMemberContext | null {
  if (!value || typeof value !== "object") return null;
  const row = value as {
    id?: unknown;
    agencyId?: unknown;
    userId?: unknown;
    builtInRole?: unknown;
    role?: unknown;
    roleId?: unknown;
    name?: unknown;
    avatarUrl?: unknown;
  };
  const builtInRole = row.builtInRole ?? row.role;
  if (typeof row.userId !== "string" || typeof builtInRole !== "string") {
    return null;
  }
  if (
    builtInRole !== "owner" &&
    builtInRole !== "admin" &&
    builtInRole !== "member"
  ) {
    return null;
  }
  return {
    id: typeof row.id === "string" ? row.id : row.userId,
    agencyId: typeof row.agencyId === "string" ? row.agencyId : "",
    userId: row.userId,
    builtInRole,
    roleId: typeof row.roleId === "string" ? row.roleId : null,
    name: typeof row.name === "string" ? row.name : "",
    avatarUrl: typeof row.avatarUrl === "string" ? row.avatarUrl : null,
  };
}

async function findAgencyMember(
  agencyId: string,
  userId: string,
): Promise<AgencyMemberContext | null> {
  const members = await listAgencyMembers(agencyId);
  for (const member of members) {
    const contextMember = toAgencyMember(member);
    if (contextMember?.userId === userId) return contextMember;
  }
  return null;
}

async function capabilitiesForAgencyMember(
  agencyId: string,
  member: AgencyMemberContext,
): Promise<Capability[]> {
  if (member.roleId) {
    const stored = await getCustomRoleCapabilities(agencyId, member.roleId);
    return (stored ?? []).filter((capability): capability is Capability =>
      (capabilitySchema.options as readonly string[]).includes(capability),
    );
  }
  return capabilitiesForRole(member.builtInRole);
}

async function capabilitiesForTenantSession(
  session: TenantSessionRecord,
  userId: string,
): Promise<Capability[]> {
  if (await isPlatformAdmin(userId)) return [...allCapabilities];
  if (!session.agencyId) return [];
  const member = await findAgencyMember(session.agencyId, userId);
  if (!member) return [];
  return capabilitiesForAgencyMember(session.agencyId, member);
}

function expired(value: unknown): boolean {
  if (value == null) return false;
  const milliseconds =
    value instanceof Date
      ? value.getTime()
      : typeof value === "string"
        ? Date.parse(value)
        : typeof value === "number"
          ? value
          : Number.NaN;
  return Number.isFinite(milliseconds) && milliseconds <= Date.now();
}

export async function resolveTenantSession(
  headers: Headers,
  userId: string,
): Promise<{
  token: string;
  session: TenantSessionRecord;
} | null> {
  const token = parseTenantCookie(headers);
  if (!token) return null;
  const claims = await verifyTenantSession(token);
  if (!claims || claims.userId !== userId) return null;
  const record = await findTenantSessionByHash(hashTenantSession(token));
  if (!record) return null;
  const session = record as unknown as TenantSessionRecord;
  if (session.userId !== userId || session.endedAt != null) return null;
  if (expired(session.expiresAt)) return null;
  return { token, session };
}

export async function resolveWorkspaceTenant(headers: Headers, userId: string) {
  const resolved = await resolveTenantSession(headers, userId);
  const session = resolved?.session;
  const workspaceId = session?.workspaceId;
  if (!session || !workspaceId || !(await getWorkspace(workspaceId)))
    return null;

  if (session.agencyId) {
    const link = await getDb()
      .orm.public.Workspace.select("agencyId")
      .where({ id: workspaceId })
      .first();
    if (link?.agencyId !== session.agencyId) throw new ForbiddenError();
  }

  const capabilities = await capabilitiesForTenantSession(session, userId);
  if (!capabilities.includes("workspaces.access")) throw new ForbiddenError();
  return { session, workspaceId, capabilities };
}

async function selectAgencyId(
  userId: string,
  headers: Headers,
  agencies: readonly AgencySummaryLike[],
): Promise<string | null> {
  const value = parseAgencyCookie(headers);
  if (value) {
    const claims = await verifyAgencySession(value);
    if (
      claims &&
      claims.userId === userId &&
      agencies.some((agency) => agency.id === claims.agencyId)
    ) {
      return claims.agencyId;
    }
  }
  return agencies.length === 1 ? (agencies[0]?.id ?? null) : null;
}

async function agenciesOf(userId: string): Promise<AgencySummaryLike[]> {
  const agencies = await listAgenciesForUser(userId);
  return agencies as unknown as AgencySummaryLike[];
}

export type CurrentAgency = {
  id: string;
  name: string;
  capabilities: Capability[];
};

/** The agency the session is actually acting in, independent of the workspace. */
export async function resolveCurrentAgency(
  userId: string,
  headers: Headers,
  tenantSession: TenantSessionRecord | null,
): Promise<CurrentAgency | null> {
  if (tenantSession?.agencyId) {
    const agency = await getAgency(tenantSession.agencyId);
    if (!agency) return null;
    return {
      id: agency.id,
      name: agency.name,
      capabilities: await capabilitiesForTenantSession(tenantSession, userId),
    };
  }

  const isSuperadmin = await isPlatformAdmin(userId);
  if (isSuperadmin) {
    const resolved = tenantSession?.agencyId
      ? tenantSession
      : ((await resolveTenantSession(headers, userId))?.session ?? null);
    if (!resolved?.agencyId) return null;
    const agency = await getAgency(resolved.agencyId);
    return agency
      ? { id: agency.id, name: agency.name, capabilities: [...allCapabilities] }
      : null;
  }

  const agencies = await agenciesOf(userId);
  const agencyId = await selectAgencyId(userId, headers, agencies);
  if (!agencyId) return null;
  const agency = agencies.find((item) => item.id === agencyId);
  const member = await findAgencyMember(agencyId, userId);
  if (!agency || !member) return null;
  return {
    id: agency.id,
    name: agency.name,
    capabilities: await capabilitiesForAgencyMember(agencyId, member),
  };
}

/** Superadmin is a database flag seeded from `SUPERADMIN_EMAILS` at sign-in. */
export const superadminProcedure = verifiedProcedure.use(
  async ({ context, next }) => {
    if (!(await isPlatformAdmin(context.user.id))) {
      throw new ForbiddenError();
    }
    return next({
      context: {
        isSuperadmin: true as const,
        capabilities: [...allCapabilities],
      },
    });
  },
);

/** Agency scope comes from a signed cookie, or the user's only agency. */
export const agencyProcedure = verifiedProcedure.use(
  async ({ context, next }) => {
    const isSuperadmin = await isPlatformAdmin(context.user.id);
    let agencyId: string | null;
    let agency: AgencySummaryLike | null;
    let member: AgencyMemberContext | null = null;
    if (isSuperadmin) {
      // Superadmins must enter an agency through the audited tenant session,
      // never through the long-lived agency preference cookie.
      const resolved = await resolveTenantSession(
        context.headers,
        context.user.id,
      );
      agencyId = resolved?.session.agencyId ?? null;
      agency = agencyId ? ((await getAgency(agencyId)) ?? null) : null;
    } else {
      const agencies = await agenciesOf(context.user.id);
      agencyId = await selectAgencyId(
        context.user.id,
        context.headers,
        agencies,
      );
      agency = agencies.find((item) => item.id === agencyId) ?? null;
      if (agencyId && agency) {
        member = await findAgencyMember(agencyId, context.user.id);
        if (!member) throw new ForbiddenError();
      }
    }
    if (!agencyId || !agency) throw new ForbiddenError();
    return next({
      context: {
        agencyId,
        agency,
        agencyMember: member,
        capabilities: member
          ? await capabilitiesForAgencyMember(agencyId, member)
          : [...allCapabilities],
        isSuperadmin,
      },
    });
  },
);

/**
 * Exact-match capability gate. Superadmins bypass it; everyone else needs the
 * capability in the resolved agency or tenant-session context.
 */
export function requireCapability<T>(
  procedure: { use: (middleware: never) => T },
  capability: Capability,
): T {
  return procedure.use((async ({
    context,
    next,
  }: {
    context: unknown;
    next: () => Promise<unknown>;
  }) => {
    const auth = context as {
      capabilities?: readonly Capability[];
      isSuperadmin?: boolean;
    };
    if (!auth.isSuperadmin && !auth.capabilities?.includes(capability)) {
      throw new ForbiddenError();
    }
    return next();
  }) as never);
}

/** A valid, unexpired tenant session grants one workspace or agency scope. */
export const tenantProcedure = verifiedProcedure.use(
  async ({ context, next }) => {
    const resolved = await resolveTenantSession(
      context.headers,
      context.user.id,
    );
    if (!resolved) throw new ForbiddenError();
    const isSuperadmin = await isPlatformAdmin(context.user.id);
    return next({
      context: {
        workspaceId: resolved.session.workspaceId,
        agencyId: resolved.session.agencyId,
        tenantSession: resolved.session,
        impersonating: true as const,
        isSuperadmin,
        capabilities: await capabilitiesForTenantSession(
          resolved.session,
          context.user.id,
        ),
      },
    });
  },
);

/**
 * Entering a tenant is the one place a workspace id may be client input: it
 * chooses the tenant. Afterwards the id only comes from the session.
 */
type TenantEntryContext = {
  isSuperadmin: boolean;
  capabilities: Capability[];
  agencyId: string | null;
  agencyMember: AgencyMemberContext | null;
};

export const tenantEntryProcedure = verifiedProcedure.use(
  async ({ context, next }) => {
    let injected: TenantEntryContext;
    if (await isPlatformAdmin(context.user.id)) {
      injected = {
        isSuperadmin: true,
        capabilities: [...allCapabilities],
        agencyId: null,
        agencyMember: null,
      };
    } else {
      const agencies = await agenciesOf(context.user.id);
      const agencyId = await selectAgencyId(
        context.user.id,
        context.headers,
        agencies,
      );
      if (!agencyId) throw new ForbiddenError();
      const member = await findAgencyMember(agencyId, context.user.id);
      if (!member) throw new ForbiddenError();
      const capabilities = await capabilitiesForAgencyMember(agencyId, member);
      if (!capabilities.includes("workspaces.access")) {
        throw new ForbiddenError();
      }
      injected = {
        isSuperadmin: false,
        capabilities,
        agencyId,
        agencyMember: member,
      };
    }
    return next({ context: injected });
  },
);

type OwnerContext = {
  member: MemberRecord;
  /**
   * Real `members.id` for foreign keys. Null when an operator is impersonating
   * a workspace they cannot join: `members.user_id` is unique, so their user
   * id must never be stored as a member id.
   */
  membershipId: string | null;
  workspaceId: string;
  workspaceFeatures: WorkspaceFeaturesRecord;
  impersonating: boolean;
  isSuperadmin: boolean;
  capabilities: Capability[];
  tenantSession: TenantSessionRecord | null;
};

/** A verified owner with a workspace. `workspaceId` only ever comes from here. */
export const ownerProcedure = verifiedProcedure.use(
  async ({ context, next, path }, input) => {
    const isSuperadmin = await isPlatformAdmin(context.user.id);
    // An explicit, still-valid tenant session wins over the caller's own
    // membership, so an agency operator who also owns a workspace lands in the
    // location they selected instead of their personal one.
    const resolved = await resolveWorkspaceTenant(
      context.headers,
      context.user.id,
    );
    let injected: OwnerContext;
    if (resolved) {
      const { workspaceId, capabilities } = resolved;
      const member = await findMemberInWorkspace(workspaceId, context.user.id);
      injected = {
        member: member ?? {
          id: context.user.id,
          workspaceId,
          userId: context.user.id,
          role: "admin",
          name: context.user.name,
          avatarUrl: context.user.image,
          avatarKey: null,
        },
        membershipId: member?.id ?? null,
        workspaceId,
        workspaceFeatures: await getWorkspaceFeatures(workspaceId),
        impersonating: true,
        isSuperadmin,
        capabilities,
        tenantSession: resolved.session,
      };
    } else {
      const membership = await findMembershipByUserId(context.user.id);
      if (!membership) throw new WorkspaceRequiredError();
      injected = {
        member: membership.member,
        membershipId: membership.member.id,
        workspaceId: membership.workspace.id,
        workspaceFeatures: await getWorkspaceFeatures(membership.workspace.id),
        impersonating: false,
        isSuperadmin,
        capabilities: isSuperadmin
          ? [...allCapabilities]
          : capabilitiesForRole(membership.member.role),
        tenantSession: null,
      };
    }
    const overrideWorkspaceId = context.authOverride?.workspaceId;
    if (overrideWorkspaceId && overrideWorkspaceId !== injected.workspaceId) {
      throw new ForbiddenError();
    }
    const result = await next({ context: injected });
    if (isAuditedWrite(path)) {
      await recordWriteAudit(injected, path, input, result.output);
    }
    return result;
  },
);

/**
 * Every successful workspace write lands in the audit log, from the dashboard,
 * the public API and MCP alike. A failure to log never fails the change itself.
 */
async function recordWriteAudit(
  owner: OwnerContext,
  path: readonly string[],
  input: unknown,
  output: unknown,
): Promise<void> {
  try {
    await recordSettingsAudit(owner.workspaceId, {
      ...describeWrite(path, input, output),
      actor: { id: owner.member.id, name: owner.member.name },
    });
  } catch (error) {
    console.error("Couldn't record the audit event", path.join("."), error);
  }
}

/**
 * The workspace and capabilities `ownerProcedure` would give this user, for
 * plain route handlers (OAuth redirects) that can't run as a procedure. Null
 * when the user has no workspace or the selected tenant is forbidden.
 */
export async function resolveOwnerAccess(
  headers: Headers,
  userId: string,
): Promise<{ workspaceId: string; capabilities: Capability[] } | null> {
  let resolved: Awaited<ReturnType<typeof resolveWorkspaceTenant>>;
  try {
    resolved = await resolveWorkspaceTenant(headers, userId);
  } catch (error) {
    if (error instanceof ForbiddenError) return null;
    throw error;
  }
  if (resolved) {
    return {
      workspaceId: resolved.workspaceId,
      capabilities: resolved.capabilities,
    };
  }
  const membership = await findMembershipByUserId(userId);
  if (!membership) return null;
  const isSuperadmin = await isPlatformAdmin(userId);
  return {
    workspaceId: membership.workspace.id,
    capabilities: isSuperadmin
      ? [...allCapabilities]
      : capabilitiesForRole(membership.member.role),
  };
}

/**
 * The legacy `owner|admin` check still works; `workspaces.access` also passes
 * so agency and superadmin operators keep their inherited workspace access.
 */
export const managerProcedure = ownerProcedure.use(
  async ({ context, next }) => {
    if (context.impersonating) {
      if (!context.capabilities.includes("workspaces.access")) {
        throw new ForbiddenError();
      }
      return next();
    }
    if (
      context.member.role === "member" &&
      !context.capabilities.includes("workspaces.access")
    ) {
      throw new ForbiddenError();
    }
    return next();
  },
);

/**
 * The legacy owner check still works; `billing.manage` also passes because
 * billing is owned by the agency rather than the workspace member.
 */
export const ownerOnlyProcedure = ownerProcedure.use(
  async ({ context, next }) => {
    if (
      context.member.role !== "owner" &&
      !context.capabilities.includes("billing.manage")
    ) {
      throw new ForbiddenError();
    }
    return next();
  },
);

/** Read-only external API calls authenticated by a private integration token. */
export const integrationProcedure = base.use(async ({ context, next }) => {
  const token = bearerToken(context.headers);
  if (!token) throw new UnauthorizedError();
  const integration: IntegrationPrincipal | null =
    await verifyPrivateIntegrationToken(token);
  if (!integration) throw new UnauthorizedError();
  if (context.apiMethod && !["GET", "HEAD"].includes(context.apiMethod)) {
    throw new ForbiddenError();
  }
  return next({
    context: {
      workspaceId: integration.workspaceId,
      integrationId: integration.integrationId,
      scopes: integration.scopes,
      workspaceFeatures: await getWorkspaceFeatures(integration.workspaceId),
    },
  });
});

/** Each external API endpoint declares the single scope it requires. */
export function requireScope(
  context: { scopes: string[] },
  scope: string,
): void {
  if (!context.scopes.includes(scope)) throw new ForbiddenError();
}

/**
 * A widget visitor, from the `Authorization: Bearer` visitor token. `workspaceId`
 * only ever comes from the token, and removing the token's host from the
 * allowed domains cuts it off.
 */
export const visitorProcedure = base.use(async ({ context, next }) => {
  const token = bearerToken(context.headers);
  const session = token ? await resolveVisitorToken(token) : null;
  if (!session) {
    throw new VisitorUnauthorizedError();
  }
  const { workspaceId, widgetId, host } = session.claims;
  const allowedDomains = await getWidgetAllowedDomains(workspaceId, widgetId);
  if (!allowedDomains) {
    throw new VisitorUnauthorizedError();
  }
  if (!isHostAllowed(host, allowedDomains)) {
    throw new DomainNotAllowedError();
  }
  // Loaded once per call: widget handlers gate on the workspace's flags.
  const workspaceFeatures = await getWorkspaceFeatures(workspaceId);
  return next({
    context: {
      workspaceId,
      widgetId,
      host,
      visitor: { id: session.visitor.id },
      workspaceFeatures,
    },
  });
});

/**
 * A Client Portal client, authorized only by the HttpOnly cookie issued from
 * an invite link. Workspace identity comes from the stored session, never
 * from client input, and the clientPortal flag still applies.
 */
export const portalProcedure = base.use(async ({ context, next }) => {
  const value = parsePortalCookie(context.headers);
  if (!value) throw new PortalSessionInvalidError();
  const session = await findPortalSessionByTokenHash(
    hashPortalSessionValue(value),
  );
  if (
    !session ||
    (session.expiresAt && Date.parse(session.expiresAt) <= Date.now())
  ) {
    throw new PortalSessionInvalidError();
  }
  const invite = await findPortalInviteById(
    session.workspaceId,
    session.inviteId,
  );
  if (!invite || invite.revokedAt) throw new PortalSessionInvalidError();
  const workspaceFeatures = await getWorkspaceFeatures(session.workspaceId);
  if (!workspaceFeatures.clientPortal) {
    throw new FeatureDisabledError({ data: { flag: "clientPortal" } });
  }
  return next({
    context: {
      workspaceId: session.workspaceId,
      portalSession: { session, invite },
    },
  });
});
