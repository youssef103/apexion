import * as z from "zod";

// ---------------------------------------------------------------------------
// Tags

export const CRM_TAG_NAME_MAX_LENGTH = 60;
export const CRM_TAG_COLOR_MAX_LENGTH = 20;

export const crmTagSchema = z.object({
  id: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the tag a name." })
    .max(CRM_TAG_NAME_MAX_LENGTH, {
      error: `Keep the tag name under ${CRM_TAG_NAME_MAX_LENGTH} characters.`,
    }),
  color: z
    .string()
    .trim()
    .max(CRM_TAG_COLOR_MAX_LENGTH, {
      error: `Keep the color under ${CRM_TAG_COLOR_MAX_LENGTH} characters.`,
    })
    .nullish(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmTag = z.infer<typeof crmTagSchema>;

export const saveCrmTagSchema = crmTagSchema.pick({ name: true, color: true });
export type SaveCrmTagInput = z.infer<typeof saveCrmTagSchema>;

/**
 * The contact's complete tag set: a given list replaces all of the contact's
 * tags, so an empty list removes every one of them.
 */
export const setContactTagsInputSchema = z.object({
  id: z.string().uuid(),
  tagIds: z.array(z.string().uuid()),
});
export type SetContactTagsInput = z.infer<typeof setContactTagsInputSchema>;
