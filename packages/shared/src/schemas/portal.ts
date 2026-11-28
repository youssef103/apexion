import * as z from "zod";

// ---------------------------------------------------------------------------
// Client Portal: invite links, sessions, shared files and settings

export const portalInviteSchema = z
  .object({
    id: z.string().uuid(),
    label: z.string(),
    email: z.string(),
    createdAt: z.string(),
    revokedAt: z.string().nullable(),
    lastUsedAt: z.string().nullable(),
  })
  .strict();
export type PortalInvite = z.infer<typeof portalInviteSchema>;

export const createPortalInviteSchema = z
  .object({
    objectId: z.string().uuid(),
    label: z
      .string()
      .trim()
      .min(1, { error: "Give this invite a name." })
      .max(120),
    email: z.email({ error: "Enter a valid email address." }),
  })
  .strict();
export type CreatePortalInviteInput = z.infer<typeof createPortalInviteSchema>;

export const portalInviteIdSchema = z
  .object({ id: z.string().uuid() })
  .strict();

export const portalClaimSchema = z
  .object({ token: z.string().min(20).max(2000) })
  .strict();
export const portalClaimResultSchema = z
  .object({
    sessionToken: z.string(),
    workspaceId: z.string(),
    objectId: z.string(),
  })
  .strict();
export type PortalClaimResult = z.infer<typeof portalClaimResultSchema>;

export const portalSessionSchema = z
  .object({
    workspaceId: z.string(),
    objectId: z.string(),
    inviteLabel: z.string(),
    email: z.string(),
    branding: z.record(z.string(), z.string()),
    language: z.string(),
    showChatWidget: z.boolean(),
  })
  .strict();
export type PortalSession = z.infer<typeof portalSessionSchema>;

export const PORTAL_FILE_MIMES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
} as const;
export const portalFileMimeSchema = z.enum([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "image/png",
]);
export type PortalFileMime = z.infer<typeof portalFileMimeSchema>;

export const portalFileSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    size: z.number().int(),
    mime: portalFileMimeSchema,
    createdAt: z.string(),
    downloadUrl: z.string(),
  })
  .strict();
export type PortalFile = z.infer<typeof portalFileSchema>;

export const createPortalFileUploadSchema = z
  .object({
    objectId: z.string().uuid(),
    name: z.string().trim().min(1).max(200),
    mime: portalFileMimeSchema,
    size: z
      .number()
      .int()
      .min(1)
      .max(20 * 1024 * 1024),
  })
  .strict();
export type CreatePortalFileUploadInput = z.infer<
  typeof createPortalFileUploadSchema
>;

export const confirmPortalFileUploadSchema = z
  .object({
    objectId: z.string().uuid(),
    key: z.string().min(1).max(500),
    name: z.string().trim().min(1).max(200),
    mime: portalFileMimeSchema,
    size: z
      .number()
      .int()
      .min(1)
      .max(20 * 1024 * 1024),
  })
  .strict();

export const portalFileIdSchema = z.object({ id: z.string().uuid() }).strict();

export const portalAppointmentSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string(),
    startAt: z.string(),
    endAt: z.string(),
    status: z.string(),
    meetLink: z.string().nullable(),
  })
  .strict();
export type PortalAppointment = z.infer<typeof portalAppointmentSchema>;

export const updatePortalSettingsSchema = z
  .object({
    objectId: z.string().uuid(),
    branding: z.record(z.string(), z.string()),
    language: z.string().max(40),
    showChatWidget: z.boolean(),
  })
  .strict();

export const portalOverviewSchema = z
  .object({
    session: portalSessionSchema,
    files: z.array(portalFileSchema),
    appointments: z.array(portalAppointmentSchema),
    inviteCount: z.number().int(),
  })
  .strict();
export type PortalOverview = z.infer<typeof portalOverviewSchema>;
