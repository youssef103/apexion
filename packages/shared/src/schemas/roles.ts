import * as z from "zod";
import { capabilitySchema } from "./capabilities";

export const customRoleSchema = z.object({
  id: z.string().uuid(),
  agencyId: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the role a name." })
    .max(60, { error: "Keep the name under 60 characters." }),
  capabilities: z.array(capabilitySchema),
});
export type CustomRole = z.infer<typeof customRoleSchema>;

export const createCustomRoleSchema = customRoleSchema.pick({
  name: true,
  capabilities: true,
});
export type CreateCustomRoleInput = z.infer<typeof createCustomRoleSchema>;

export const updateCustomRoleSchema = createCustomRoleSchema;
export type UpdateCustomRoleInput = z.infer<typeof updateCustomRoleSchema>;

export const assignRoleSchema = z.object({
  memberId: z.string().uuid(),
  roleId: z.string().uuid().nullable(),
});
export type AssignRoleInput = z.infer<typeof assignRoleSchema>;
