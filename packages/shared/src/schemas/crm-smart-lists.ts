import * as z from "zod";

// ---------------------------------------------------------------------------
// Smart lists and the contacts table query

export const CRM_SMART_LIST_NAME_MAX_LENGTH = 80;
export const CRM_SMART_LIST_COLUMNS_MAX = 35;
export const CRM_SMART_LIST_FIELD_MAX_LENGTH = 120;

export const CRM_SMART_LIST_OPERATORS = [
  "is",
  "is_not",
  "is_empty",
  "is_not_empty",
  "is_any_of",
] as const;
export const crmSmartListOperatorSchema = z.enum(CRM_SMART_LIST_OPERATORS);
export type CrmSmartListOperator = z.infer<typeof crmSmartListOperatorSchema>;

export const CRM_SMART_LIST_DIRECTIONS = ["asc", "desc"] as const;
export const crmSmartListDirectionSchema = z.enum(CRM_SMART_LIST_DIRECTIONS);
export type CrmSmartListDirection = z.infer<typeof crmSmartListDirectionSchema>;

const crmSmartListFieldSchema = z
  .string()
  .trim()
  .min(1, { error: "Pick a field." })
  .max(CRM_SMART_LIST_FIELD_MAX_LENGTH, {
    error: `Keep the field id under ${CRM_SMART_LIST_FIELD_MAX_LENGTH} characters.`,
  });

/** One filter rule. `is_any_of` and `is` take values; the rest ignore them. */
export const crmSmartListConditionSchema = z.strictObject({
  /** A core column id or a `custom:{fieldId}` id. */
  field: crmSmartListFieldSchema,
  operator: crmSmartListOperatorSchema,
  values: z.array(z.string()),
});
export type CrmSmartListCondition = z.infer<typeof crmSmartListConditionSchema>;

/** Top-level groups are AND-ed; within a group the conditions are OR-ed. */
export const crmSmartListGroupSchema = z.strictObject({
  /** Constant `and`; one level of grouping only. */
  op: z.literal("and"),
  conditions: z.array(crmSmartListConditionSchema),
});
export type CrmSmartListGroup = z.infer<typeof crmSmartListGroupSchema>;

export const crmSmartListFilterSchema = z.strictObject({
  groups: z.array(crmSmartListGroupSchema),
});
export type CrmSmartListFilter = z.infer<typeof crmSmartListFilterSchema>;

export const crmSmartListSortSchema = z.strictObject({
  field: crmSmartListFieldSchema,
  direction: crmSmartListDirectionSchema,
});
export type CrmSmartListSort = z.infer<typeof crmSmartListSortSchema>;

export const crmSmartListSchema = z.object({
  id: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the list a name." })
    .max(CRM_SMART_LIST_NAME_MAX_LENGTH, {
      error: `Keep the name under ${CRM_SMART_LIST_NAME_MAX_LENGTH} characters.`,
    }),
  filters: crmSmartListFilterSchema,
  sort: crmSmartListSortSchema.nullable(),
  /** Column ids: core ids plus `custom:{fieldId}` ids. */
  columns: z.array(z.string()).max(CRM_SMART_LIST_COLUMNS_MAX, {
    error: `Keep the list under ${CRM_SMART_LIST_COLUMNS_MAX} columns.`,
  }),
  position: z.number().int().min(0, {
    error: "Smart lists are ordered from the top.",
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmSmartList = z.infer<typeof crmSmartListSchema>;

export const saveCrmSmartListSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the list a name." })
    .max(CRM_SMART_LIST_NAME_MAX_LENGTH, {
      error: `Keep the name under ${CRM_SMART_LIST_NAME_MAX_LENGTH} characters.`,
    }),
  filters: crmSmartListFilterSchema,
  sort: crmSmartListSortSchema.nullish(),
  columns: z.array(z.string()).max(CRM_SMART_LIST_COLUMNS_MAX, {
    error: `Keep the list under ${CRM_SMART_LIST_COLUMNS_MAX} columns.`,
  }),
});
export type SaveCrmSmartListInput = z.infer<typeof saveCrmSmartListSchema>;

/** The complete ordered list of smart-list ids after a drag. */
export const reorderCrmSmartListsInputSchema = z.object({
  ids: z.array(z.string().uuid()),
});
export type ReorderCrmSmartListsInput = z.infer<
  typeof reorderCrmSmartListsInputSchema
>;

// ---------------------------------------------------------------------------
// Contacts and companies table queries

export const CRM_SEARCH_MAX_LENGTH = 100;
export const CRM_PAGE_SIZE_MAX = 100;
export const CRM_PAGE_SIZE_DEFAULT = 20;

/**
 * The contacts and companies tables share one query shape: an optional
 * search, a filter AST, an optional sort, and page pagination. The handler
 * translates the filter AST into database queries.
 */
export const crmListQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(CRM_SEARCH_MAX_LENGTH, {
      error: `Keep the search under ${CRM_SEARCH_MAX_LENGTH} characters.`,
    })
    .optional(),
  filters: crmSmartListFilterSchema,
  sort: crmSmartListSortSchema.nullish(),
  page: z.number().int().min(1, { error: "Pages start at 1." }).default(1),
  pageSize: z
    .number()
    .int()
    .min(1, { error: "At least one row per page." })
    .max(CRM_PAGE_SIZE_MAX, {
      error: `Keep the page size at ${CRM_PAGE_SIZE_MAX} rows or fewer.`,
    })
    .default(CRM_PAGE_SIZE_DEFAULT),
});
export type CrmListQuery = z.infer<typeof crmListQuerySchema>;

/** The contacts table's query; companies reuse `crmListQuerySchema`. */
export const crmContactListQuerySchema = crmListQuerySchema;
export type CrmContactListQuery = z.infer<typeof crmContactListQuerySchema>;
