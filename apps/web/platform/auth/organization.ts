import "server-only";
import { ForbiddenError } from "@systemcraft/shared";
import * as z from "zod";
import { auth } from "./server";

type ProxyResult = { data: unknown; error: unknown };

/**
 * Neon Auth proxies the Better Auth organization endpoints at runtime, but its
 * typed client loses them under better-auth 1.7.x (`auth.organization` is
 * `unknown`). This adapter is the only place that reaches them, so the
 * untyped surface is confined here and every response is validated.
 */
type OrganizationProxy = {
  create(input: {
    name: string;
    slug: string;
    metadata: Record<string, string>;
  }): Promise<ProxyResult>;
  inviteMember(input: {
    organizationId: string;
    email: string;
    role: string;
  }): Promise<ProxyResult>;
  updateMemberRole(input: {
    organizationId: string;
    memberId: string;
    role: string;
  }): Promise<ProxyResult>;
  removeMember(input: {
    organizationId: string;
    memberIdOrEmail: string;
  }): Promise<ProxyResult>;
  acceptInvitation(input: { invitationId: string }): Promise<ProxyResult>;
  listMembers(input: {
    query: { organizationId: string };
  }): Promise<ProxyResult>;
};

const organization = (auth as unknown as { organization: OrganizationProxy })
  .organization;

const createdSchema = z.object({ id: z.string().min(1) });
const invitedSchema = z.object({
  id: z.string().min(1).optional(),
  invitationId: z.string().min(1).optional(),
});
const memberSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
});
const membersSchema = z.union([
  z.array(memberSchema),
  z.object({ members: z.array(memberSchema) }),
]);

function unwrap(result: ProxyResult): unknown {
  if (result.error) throw new ForbiddenError();
  return result.data;
}

export async function createOrganization(input: {
  name: string;
  slug: string;
  workspaceId: string;
}): Promise<string> {
  const created = createdSchema.parse(
    unwrap(
      await organization.create({
        name: input.name,
        slug: input.slug,
        metadata: { workspaceId: input.workspaceId },
      }),
    ),
  );
  return created.id;
}

/** Returns the Neon invitation id. */
export async function inviteMember(input: {
  organizationId: string;
  email: string;
  role: string;
}): Promise<string> {
  const created = invitedSchema.parse(
    unwrap(await organization.inviteMember(input)),
  );
  const id = created.id ?? created.invitationId;
  if (!id) throw new Error("The invitation wasn't created.");
  return id;
}

export async function updateMemberRole(input: {
  organizationId: string;
  memberId: string;
  role: string;
}): Promise<void> {
  unwrap(await organization.updateMemberRole(input));
}

export async function removeMember(input: {
  organizationId: string;
  memberIdOrEmail: string;
}): Promise<void> {
  unwrap(await organization.removeMember(input));
}

export async function acceptInvitation(invitationId: string): Promise<void> {
  unwrap(await organization.acceptInvitation({ invitationId }));
}

export async function listOrganizationMembers(
  organizationId: string,
): Promise<z.infer<typeof memberSchema>[]> {
  const parsed = membersSchema.parse(
    unwrap(await organization.listMembers({ query: { organizationId } })),
  );
  return Array.isArray(parsed) ? parsed : parsed.members;
}
