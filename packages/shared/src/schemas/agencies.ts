import * as z from "zod";

export const agencySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  ownerUserId: z.string().uuid(),
  neonAuthOrgId: z.string().nullable(),
  memberCount: z.number().int().nonnegative().optional(),
});
export type Agency = z.infer<typeof agencySchema>;

export const createAgencySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the agency a name." })
    .max(80, { error: "Keep the name under 80 characters." }),
});
export type CreateAgencyInput = z.infer<typeof createAgencySchema>;

export const agencyMemberSchema = z.object({
  id: z.string().uuid(),
  agencyId: z.string().uuid(),
  userId: z.string().uuid(),
  builtInRole: z.enum(["owner", "admin", "member"]),
  roleId: z.string().uuid().nullable(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
});
export type AgencyMember = z.infer<typeof agencyMemberSchema>;
