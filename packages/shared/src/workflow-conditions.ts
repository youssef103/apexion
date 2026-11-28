import * as z from "zod";

/**
 * The If/else condition builder catalog. Mirrors GHL's field dropdown and
 * per-field-type operators. Stored in node config, validated at the boundary.
 */

export type ConditionFieldKind =
  | "tags"
  | "text"
  | "email"
  | "phone"
  | "date"
  | "number"
  | "boolean"
  | "select";

export type ConditionField = {
  value: string;
  label: string;
  group: string;
  kind: ConditionFieldKind;
  options?: readonly string[];
};

const contact = "Contact details";
const standard = "Standard fields";

export const CONDITION_FIELDS: readonly ConditionField[] = [
  { value: "all", label: "All fields", group: standard, kind: "text" },
  {
    value: "standard",
    label: "Standard fields",
    group: standard,
    kind: "text",
  },
  {
    value: "contactDetails",
    label: "Contact details",
    group: standard,
    kind: "text",
  },
  { value: "fullName", label: "Full name", group: contact, kind: "text" },
  { value: "firstName", label: "First name", group: contact, kind: "text" },
  { value: "lastName", label: "Last name", group: contact, kind: "text" },
  { value: "email", label: "Email", group: contact, kind: "email" },
  { value: "phone", label: "Phone", group: contact, kind: "phone" },
  { value: "address1", label: "Address 1", group: contact, kind: "text" },
  { value: "city", label: "City", group: contact, kind: "text" },
  { value: "state", label: "State", group: contact, kind: "text" },
  { value: "postalCode", label: "Postal code", group: contact, kind: "text" },
  { value: "country", label: "Country", group: contact, kind: "text" },
  { value: "fullAddress", label: "Full address", group: contact, kind: "text" },
  { value: "companyName", label: "Company name", group: contact, kind: "text" },
  {
    value: "contactType",
    label: "Contact type",
    group: contact,
    kind: "select",
    options: ["lead", "customer", "prospect", "partner", "vendor"],
  },
  {
    value: "dateOfBirth",
    label: "Date of birth",
    group: contact,
    kind: "date",
  },
  { value: "timeZone", label: "Time zone", group: contact, kind: "text" },
  {
    value: "assignedUser",
    label: "Assigned user",
    group: contact,
    kind: "text",
  },
  { value: "source", label: "Source", group: contact, kind: "text" },
  { value: "tags", label: "Tags", group: contact, kind: "tags" },
  {
    value: "dndChannels",
    label: "DND enabled channels",
    group: contact,
    kind: "select",
    options: ["Email", "SMS", "Calls", "Inbound"],
  },
  { value: "website", label: "Website", group: contact, kind: "text" },
  {
    value: "validEmail",
    label: "Valid email",
    group: contact,
    kind: "boolean",
  },
  {
    value: "validWhatsapp",
    label: "Valid WhatsApp",
    group: contact,
    kind: "boolean",
  },
  {
    value: "lastAppointmentAt",
    label: "Last appointment at",
    group: contact,
    kind: "date",
  },
];

export const CONDITION_FIELD_GROUPS = [standard, contact] as const;

const OPERATORS: Record<ConditionFieldKind, readonly string[]> = {
  tags: ["Includes", "Does not include", "Is empty", "Is not empty"],
  text: [
    "Is",
    "Is not",
    "Contains",
    "Does not contain",
    "Is empty",
    "Is not empty",
  ],
  email: ["Is", "Is not", "Contains", "Is empty"],
  phone: ["Is", "Is not", "Contains", "Is empty"],
  date: ["Is", "Is before", "Is after", "Is empty"],
  number: ["Equals", "Not equals", "Greater than", "Less than"],
  boolean: ["Is", "Is not"],
  select: ["Is", "Is not", "Is empty", "Is not empty"],
};

export function operatorsForFieldKind(
  kind: ConditionFieldKind,
): readonly string[] {
  return OPERATORS[kind] ?? OPERATORS.text;
}

export function fieldByValue(value: string): ConditionField | undefined {
  return CONDITION_FIELDS.find((field) => field.value === value);
}

export function valueHelpFor(field: ConditionField): string {
  if (field.kind === "tags") {
    return "The condition will be true if all of the selected tags are added to the contact.";
  }
  if (field.kind === "boolean") {
    return "Choose whether this field must be true or false.";
  }
  return "";
}

// ---------------------------------------------------------------------------
// Stored config schema

export const conditionSegmentSchema = z
  .object({
    field: z.string().max(80),
    operator: z.string().max(40),
    value: z.union([z.string().max(2000), z.array(z.string().max(200))]),
    join: z.enum(["AND", "OR"]).default("AND"),
  })
  .strict();
export type ConditionSegment = z.infer<typeof conditionSegmentSchema>;

export const conditionBranchSchema = z
  .object({
    id: z.string(),
    name: z.string().max(120).default("Branch"),
    segments: z.array(conditionSegmentSchema).max(50).default([]),
  })
  .strict();
export type ConditionBranch = z.infer<typeof conditionBranchSchema>;

export const conditionConfigSchema = z
  .object({
    actionName: z.string().max(160).default("Condition"),
    recipe: z.string().max(120).default("Build your own"),
    branches: z.array(conditionBranchSchema).max(20).default([]),
    noneBranch: z
      .object({
        name: z.string().max(120).default("None branch"),
        condition: z.string().max(120).default("When no condition is met"),
      })
      .strict()
      .default({ name: "None branch", condition: "When no condition is met" }),
  })
  .strict();
export type ConditionConfig = z.infer<typeof conditionConfigSchema>;

export function defaultConditionConfig(): ConditionConfig {
  return {
    actionName: "Condition",
    recipe: "Build your own",
    branches: [
      {
        id: crypto.randomUUID(),
        name: "Branch",
        segments: [
          { field: "tags", operator: "Includes", value: [], join: "AND" },
        ],
      },
    ],
    noneBranch: { name: "None branch", condition: "When no condition is met" },
  };
}
