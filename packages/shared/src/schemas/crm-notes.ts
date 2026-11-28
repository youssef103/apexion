import * as z from "zod";

// ---------------------------------------------------------------------------
// Notes

export const CRM_NOTE_TITLE_MAX_LENGTH = 200;

/** Preset color keys a note can carry; `none` is the explicit neutral preset. */
export const CRM_NOTE_COLORS = [
  "none",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "gray",
] as const;
export const crmNoteColorSchema = z.enum(CRM_NOTE_COLORS);
export type CrmNoteColor = z.infer<typeof crmNoteColorSchema>;

/** A contact the note is associated with, as joined into the note record. */
export const crmNoteContactSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
});
export type CrmNoteContact = z.infer<typeof crmNoteContactSchema>;

export const crmNoteSchema = z.object({
  id: z.string().uuid(),
  title: z
    .string()
    .trim()
    .max(CRM_NOTE_TITLE_MAX_LENGTH, {
      error: `Keep the title under ${CRM_NOTE_TITLE_MAX_LENGTH} characters.`,
    })
    .nullish(),
  body: z.string().trim().nullish(),
  color: crmNoteColorSchema.nullish(),
  contacts: z.array(crmNoteContactSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmNote = z.infer<typeof crmNoteSchema>;

export const saveCrmNoteSchema = z.object({
  title: z
    .string()
    .trim()
    .max(CRM_NOTE_TITLE_MAX_LENGTH, {
      error: `Keep the title under ${CRM_NOTE_TITLE_MAX_LENGTH} characters.`,
    })
    .nullish(),
  body: z.string().trim().nullish(),
  color: crmNoteColorSchema.nullish(),
});
export type SaveCrmNoteInput = z.infer<typeof saveCrmNoteSchema>;

/** The contact whose notes to read. */
export const crmNoteListQuerySchema = z.object({
  contactId: z.string().uuid(),
});
export type CrmNoteListQuery = z.infer<typeof crmNoteListQuerySchema>;

/** A note is created from one contact's page. */
export const createCrmNoteSchema = saveCrmNoteSchema.extend({
  contactId: z.string().uuid(),
});
export type CreateCrmNoteInput = z.infer<typeof createCrmNoteSchema>;
