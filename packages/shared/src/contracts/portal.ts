import { oc } from "@orpc/contract";
import { portalOwnerErrors, portalPublicErrors } from "../errors";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import {
  confirmPortalFileUploadSchema,
  createPortalFileUploadSchema,
  createPortalInviteSchema,
  portalAppointmentSchema,
  portalClaimResultSchema,
  portalClaimSchema,
  portalFileIdSchema,
  portalFileSchema,
  portalInviteIdSchema,
  portalInviteSchema,
  portalOverviewSchema,
  portalSessionSchema,
  updatePortalSettingsSchema,
} from "../schemas/portal";
import { siteIdSchema } from "../schemas/sites";

const tag = "Client Portal";

/** Owner-side portal setup, all workspace-scoped through ownerProcedure. */
export const portalOwnerContract = {
  invites: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/portal/invites",
        summary: "List portal invites",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(z.array(portalInviteSchema)),
  createInvite: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/portal/invites",
        summary: "Create a portal invite link",
        tags: [tag],
      }),
    )
    .input(createPortalInviteSchema)
    .output(portalInviteSchema.extend({ url: z.string() })),
  revokeInvite: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/portal/invites/{id}/revoke",
        summary: "Revoke a portal invite",
        tags: [tag],
      }),
    )
    .input(portalInviteIdSchema)
    .output(z.object({ ok: z.literal(true) })),
  files: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/portal/files",
        summary: "List shared portal files",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(z.array(portalFileSchema)),
  createFileUpload: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/portal/files/upload",
        summary: "Presign a portal file upload",
        tags: [tag],
      }),
    )
    .input(createPortalFileUploadSchema)
    .output(
      z.object({
        key: z.string(),
        uploadUrl: z.string(),
        headers: z.record(z.string(), z.string()),
      }),
    ),
  confirmFileUpload: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/portal/files",
        summary: "Confirm a portal file upload",
        tags: [tag],
      }),
    )
    .input(confirmPortalFileUploadSchema)
    .output(portalFileSchema),
  deleteFile: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/portal/files/{id}",
        summary: "Delete a shared portal file",
        tags: [tag],
      }),
    )
    .input(portalFileIdSchema)
    .output(z.object({ ok: z.literal(true) })),
  updateSettings: oc
    .errors(portalOwnerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/portal/settings",
        summary: "Save portal branding and settings",
        tags: [tag],
      }),
    )
    .input(updatePortalSettingsSchema)
    .output(z.object({ ok: z.literal(true) })),
};

/** Client-side reads, authorized only by the portal session cookie. */
export const portalClientContract = {
  me: oc
    .errors(portalPublicErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/portal/me",
        summary: "Get the current portal session",
        tags: [tag],
      }),
    )
    .output(portalSessionSchema),
  overview: oc
    .errors(portalPublicErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/portal/overview",
        summary: "Get the client portal home data",
        tags: [tag],
      }),
    )
    .output(portalOverviewSchema),
  clientFiles: oc
    .errors(portalPublicErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/portal/client/files",
        summary: "List files shared with this client",
        tags: [tag],
      }),
    )
    .output(z.array(portalFileSchema)),
  clientAppointments: oc
    .errors(portalPublicErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/portal/client/appointments",
        summary: "List this client's appointments",
        tags: [tag],
      }),
    )
    .output(z.array(portalAppointmentSchema)),
};

/** Public claim: exchanges an invite link for a short-lived portal session. */
export const portalPublicContract = {
  claim: oc
    .errors(portalPublicErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public/portal/claim",
        summary: "Claim a Client Portal invite",
        tags: [tag],
      }),
    )
    .input(portalClaimSchema)
    .output(portalClaimResultSchema),
};

export const portalContract = {
  portal: {
    ...portalOwnerContract,
    ...portalClientContract,
    ...portalPublicContract,
  },
};
