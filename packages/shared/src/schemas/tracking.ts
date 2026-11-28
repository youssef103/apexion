import * as z from "zod";

const trackingCodeSchema = z.string().max(20000);

export const workspaceTrackingSchema = z.object({
  token: z.string(),
  enabled: z.boolean(),
  headerCode: z.string().nullable(),
  footerCode: z.string().nullable(),
});
export type WorkspaceTracking = z.infer<typeof workspaceTrackingSchema>;

export const saveWorkspaceTrackingSchema = z.object({
  enabled: z.boolean(),
  headerCode: trackingCodeSchema.nullable(),
  footerCode: trackingCodeSchema.nullable(),
});
export type SaveWorkspaceTrackingInput = z.infer<
  typeof saveWorkspaceTrackingSchema
>;

export const trackingEventSchema = z.object({
  id: z.string(),
  path: z.string().nullable(),
  referrer: z.string().nullable(),
  createdAt: z.date(),
});
