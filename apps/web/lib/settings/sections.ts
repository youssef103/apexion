import type { Capability, LocationFeatureId } from "@systemcraft/shared";

export type SettingsSectionDef = {
  slug: string;
  title: string;
  description: string;
};

export type SettingsGroupDef = {
  key: string;
  label: string;
  sections: readonly SettingsSectionDef[];
};

export const workspaceSettingsGroups: readonly SettingsGroupDef[] = [
  {
    key: "otherSettings",
    label: "Other settings",
    sections: [
      {
        slug: "tags",
        title: "Tags",
        description: "Create and manage labels for your contacts.",
      },
    ],
  },
];

export const agencySettingsGroups: readonly SettingsGroupDef[] = [
  {
    key: "myBusiness",
    label: "My business",
    sections: [
      {
        slug: "company",
        title: "Business profile",
        description: "Manage your business profile information and settings.",
      },
      {
        slug: "billing",
        title: "Billing",
        description: "Manage your plan, payment method, and invoices.",
      },
      {
        slug: "users",
        title: "Users",
        description: "Invite your team and manage their roles.",
      },
    ],
  },
  {
    key: "businessServices",
    label: "Business services",
    sections: [
      {
        slug: "calendars",
        title: "Calendars",
        description: "Manage booking calendars, preferences, and availability.",
      },
      {
        slug: "email-services",
        title: "Email services",
        description: "Manage your sending domains, replies, and email health.",
      },
      {
        slug: "phone-system",
        title: "Phone system",
        description: "Manage numbers, messaging, voice, and trust settings.",
      },
    ],
  },
  {
    key: "configuration",
    label: "Configuration",
    sections: [
      {
        slug: "features",
        title: "Features",
        description: "Choose which features this location can use.",
      },
      {
        slug: "custom-fields",
        title: "Custom fields",
        description: "Create and manage fields for your records.",
      },
      {
        slug: "custom-values",
        title: "Custom values",
        description: "Add reusable values you can use across your workspace.",
      },
      {
        slug: "import-data",
        title: "Import data",
        description: "Import records from CSV or another tool.",
      },
      {
        slug: "external-tracking",
        title: "External tracking",
        description: "Track visitors and form submissions on your site.",
      },
    ],
  },
  {
    key: "connectionsAndActivity",
    label: "Connections and activity",
    sections: [
      {
        slug: "integrations",
        title: "Integrations",
        description: "Connect the tools your business already uses.",
      },
      {
        slug: "private-integrations",
        title: "Private integrations",
        description: "Create and manage your own API integrations.",
      },
      {
        slug: "audit-logs",
        title: "Audit logs",
        description:
          "Track system activity and data changes across your workspace.",
      },
    ],
  },
];

const agencySectionCapabilities: Readonly<Record<string, Capability>> = {
  company: "settings.manage",
  billing: "billing.manage",
  users: "users.manage",
  calendars: "settings.manage",
  "email-services": "settings.manage",
  "phone-system": "settings.manage",
  features: "features.manage",
  "custom-fields": "settings.manage",
  "custom-values": "settings.manage",
  "import-data": "settings.manage",
  "external-tracking": "settings.manage",
  integrations: "integrations.manage",
  "private-integrations": "integrations.manage",
  "audit-logs": "settings.manage",
};

/** The capability required to view an agency settings section. */
export function agencySectionCapability(section: string): Capability | null {
  return agencySectionCapabilities[section] ?? null;
}

const agencySectionFeatures: Record<string, LocationFeatureId> = {
  calendars: "calendars",
  "email-services": "mailboxes",
  "phone-system": "phoneSystem",
  "import-data": "crmImports",
  "audit-logs": "auditLogs",
};

/** The feature a settings section belongs to; the section hides while it's off. */
export function agencySectionFeature(
  section: string,
): LocationFeatureId | null {
  return agencySectionFeatures[section] ?? null;
}

export const workspaceSettingsSlugs = workspaceSettingsGroups.flatMap((group) =>
  group.sections.map((section) => section.slug),
);

export const agencySettingsSlugs = agencySettingsGroups.flatMap((group) =>
  group.sections.map((section) => section.slug),
);

/** Kept as aliases so any existing import keeps working. */
export const settingsGroups = workspaceSettingsGroups;
export const settingsSlugs = workspaceSettingsSlugs;
