import * as z from "zod";

// ---------------------------------------------------------------------------
// Custom fields and custom values

export const CRM_CUSTOM_FIELD_NAME_MAX_LENGTH = 120;
export const CRM_CUSTOM_VALUE_MAX_LENGTH = 1000;

export const CRM_CUSTOM_FIELD_TYPES = [
  "text",
  "number",
  "date",
  "select",
] as const;
export const crmCustomFieldTypeSchema = z.enum(CRM_CUSTOM_FIELD_TYPES);
export type CrmCustomFieldType = z.infer<typeof crmCustomFieldTypeSchema>;

const crmCustomFieldNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the field a name." })
  .max(CRM_CUSTOM_FIELD_NAME_MAX_LENGTH, {
    error: `Keep the field name under ${CRM_CUSTOM_FIELD_NAME_MAX_LENGTH} characters.`,
  });

export const crmCustomFieldSchema = z
  .object({
    id: z.string().uuid(),
    name: crmCustomFieldNameSchema,
    /** Kebab-case of the name, set by the server; never part of an input. */
    slug: z.string(),
    type: crmCustomFieldTypeSchema,
    /** The choices of a select field; the other types have no options. */
    options: z.array(z.string()).nullable(),
    archivedAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .refine(
    (field) =>
      field.type === "select"
        ? field.options !== null && field.options.length >= 1
        : field.options === null,
    {
      error: "A select field needs at least one option; other types have none.",
    },
  );
export type CrmCustomField = z.infer<typeof crmCustomFieldSchema>;

/** The field's creation input; `type` is fixed at creation time. */
export const saveCrmCustomFieldSchema = z
  .object({
    name: crmCustomFieldNameSchema,
    type: crmCustomFieldTypeSchema,
    options: z.array(z.string()).optional(),
  })
  .refine(
    (field) => field.type !== "select" || (field.options?.length ?? 0) >= 1,
    { error: "A select field needs at least one option." },
  );
export type SaveCrmCustomFieldInput = z.infer<typeof saveCrmCustomFieldSchema>;

/** The field's rename input; `type` never changes after creation. */
export const updateCrmCustomFieldSchema = z
  .object({
    name: crmCustomFieldNameSchema,
    options: z.array(z.string()).optional(),
  })
  .refine((field) => field.options === undefined || field.options.length >= 1, {
    error: "A select field needs at least one option.",
  });
export type UpdateCrmCustomFieldInput = z.infer<
  typeof updateCrmCustomFieldSchema
>;

/**
 * One custom value of a contact. `value` is the stored string: number and
 * date fields serialize their value at the boundary, so it's always text.
 */
export const crmCustomValueSchema = z.object({
  fieldId: z.string().uuid(),
  value: z
    .string()
    .trim()
    .max(CRM_CUSTOM_VALUE_MAX_LENGTH, {
      error: `Keep the value under ${CRM_CUSTOM_VALUE_MAX_LENGTH} characters.`,
    })
    .nullable(),
});
export type CrmCustomValue = z.infer<typeof crmCustomValueSchema>;

/**
 * The contact's complete custom-value set: a given list replaces all of the
 * contact's values, so an empty list clears every one of them.
 */
export const setContactCustomValuesInputSchema = z.object({
  id: z.string().uuid(),
  values: z.array(crmCustomValueSchema),
});
export type SetContactCustomValuesInput = z.infer<
  typeof setContactCustomValuesInputSchema
>;
