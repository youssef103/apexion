import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors } from "../errors";
import { capabilitySchema } from "../schemas/capabilities";
import { customRoleSchema } from "../schemas/roles";

const roleCapabilitiesSchema = z
  .array(capabilitySchema)
  .refine((capabilities) => !capabilities.includes("platform.manage"), {
    error: "Platform management can't be granted by a custom role.",
  });

export const createCustomRoleSchema = z.object({
  name: z.string().trim().min(1).max(80),
  capabilities: roleCapabilitiesSchema,
});
export const updateCustomRoleSchema = z.object({
  roleId: z.string().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  capabilities: roleCapabilitiesSchema.optional(),
});
export const deleteCustomRoleSchema = z.object({ roleId: z.string().min(1) });

export const rolesContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/agencies/current/roles",
        summary: "List the selected agency's custom roles",
        tags: ["Roles"],
      }),
    )
    .output(z.array(customRoleSchema)),
  create: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/agencies/current/roles",
        summary: "Create a custom role for the selected agency",
        tags: ["Roles"],
      }),
    )
    .input(createCustomRoleSchema)
    .output(customRoleSchema),
  update: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/agencies/current/roles/{roleId}",
        summary: "Update a custom role's name or capabilities",
        tags: ["Roles"],
      }),
    )
    .input(updateCustomRoleSchema)
    .output(customRoleSchema),
  delete: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/agencies/current/roles/{roleId}",
        summary: "Delete a custom role from the selected agency",
        tags: ["Roles"],
      }),
    )
    .input(deleteCustomRoleSchema)
    .output(z.object({ ok: z.literal(true) })),
};
