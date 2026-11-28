import * as z from "zod";

export const CUSTOM_VALUE_NAME_MAX_LENGTH = 120;
export const CUSTOM_VALUE_KEY_MAX_LENGTH = 120;
export const CUSTOM_VALUE_VALUE_MAX_LENGTH = 4000;
export const CUSTOM_VALUE_FOLDER_NAME_MAX_LENGTH = 120;

const customValueNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the value a name." })
  .max(CUSTOM_VALUE_NAME_MAX_LENGTH, {
    error: "Keep the name under 120 characters.",
  });

const customValueFolderNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the folder a name." })
  .max(CUSTOM_VALUE_FOLDER_NAME_MAX_LENGTH, {
    error: "Keep the folder name under 120 characters.",
  });

/** Stable merge-field key; dots allow GHL-style `group.field` keys. */
export const customValueKeySchema = z
  .string()
  .trim()
  .min(1, { error: "Give the value a key." })
  .max(CUSTOM_VALUE_KEY_MAX_LENGTH, {
    error: "Keep the key under 120 characters.",
  })
  .regex(/^[A-Za-z0-9_.-]+$/, {
    error:
      "Use only letters, numbers, dots, dashes and underscores in the key.",
  });

export const customValueSchema = z.object({
  id: z.string().uuid(),
  folderId: z.string().uuid().nullable(),
  folderName: z.string().nullable(),
  name: z.string(),
  key: z.string(),
  value: z.string(),
});
export type CustomValue = z.infer<typeof customValueSchema>;

export const customValueFolderSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
});
export type CustomValueFolder = z.infer<typeof customValueFolderSchema>;

export const listCustomValuesResultSchema = z.object({
  values: z.array(customValueSchema),
  folders: z.array(customValueFolderSchema),
});
export type ListCustomValuesResult = z.infer<
  typeof listCustomValuesResultSchema
>;

export const saveCustomValueSchema = z.object({
  name: customValueNameSchema,
  key: customValueKeySchema,
  value: z.string().max(CUSTOM_VALUE_VALUE_MAX_LENGTH, {
    error: "Keep the value under 4000 characters.",
  }),
  folderId: z.string().uuid().nullable().optional(),
});
export type SaveCustomValueInput = z.infer<typeof saveCustomValueSchema>;

export const updateCustomValueSchema = saveCustomValueSchema.extend({
  id: z.string().uuid(),
});
export type UpdateCustomValueInput = z.infer<typeof updateCustomValueSchema>;

export const customValueIdSchema = z.object({ id: z.string().uuid() });
export type CustomValueIdInput = z.infer<typeof customValueIdSchema>;

export const createCustomValueFolderSchema = z.object({
  name: customValueFolderNameSchema,
});
export type CreateCustomValueFolderInput = z.infer<
  typeof createCustomValueFolderSchema
>;

export const updateCustomValueFolderSchema = z.object({
  id: z.string().uuid(),
  name: customValueFolderNameSchema,
});
export type UpdateCustomValueFolderInput = z.infer<
  typeof updateCustomValueFolderSchema
>;
