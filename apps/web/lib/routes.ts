import type { Route } from "next";
import {
  MARKETING_AREAS,
  SITE_AREAS,
  type MarketingArea,
  type SiteArea,
} from "@systemcraft/shared";

export const routes = {
  home: "/",
  signIn: "/auth/sign-in",
  signUp: "/auth/sign-up",
  verifyEmail: "/auth/verify-email",
  forgotPassword: "/auth/forgot-password",
  welcome: "/auth/welcome",
  dashboard: "/dashboard",
  knowledge: "/dashboard/knowledge",
  inbox: "/dashboard/inbox",
  notifications: "/dashboard/notifications",
  channels: "/dashboard/channels",
  appointments: "/dashboard/appointments",
  calendarWidgets: "/dashboard/appointments/widgets",
  crm: "/dashboard/crm",
  crmPipeline: "/dashboard/crm/pipeline",
  crmOpportunities: "/dashboard/crm/opportunities",
  crmOpportunitiesForecast: "/dashboard/crm/opportunities/forecast",
  crmOpportunitiesPipelines: "/dashboard/crm/opportunities/pipeline",
  crmOpportunitiesBulkActions: "/dashboard/crm/opportunities/bulk-actions",
  crmSmartLists: "/dashboard/crm/smart-lists",
  crmBulk: "/dashboard/crm/bulk",
  crmCustomFields: "/dashboard/crm/custom-fields",
  crmTasks: "/dashboard/crm/tasks",
  crmAuditLogs: "/dashboard/crm/audit-logs",
  crmDuplicates: "/dashboard/crm/duplicates",
  crmImports: "/dashboard/crm/imports",
  crmCompanies: "/dashboard/crm/companies",
  agent: "/dashboard/agent",
  features: "/dashboard/features",
  settings: "/dashboard/settings",
  settingsTags: "/dashboard/settings/tags",
  agency: "/agency",
  agencySettings: "/agency/settings",
  agencyAuditLogs: "/agency/settings/audit-logs",
  agencyPermissions: "/agency/permissions",
  superadmin: "/superadmin",
  sites: "/dashboard/sites",
  workflows: "/dashboard/workflows",
  workflowsOverview: "/dashboard/workflows/overview",
  workflowsSettings: "/dashboard/workflows/settings",
  mediaStorage: "/dashboard/media-storage",
  marketing: "/dashboard/marketing",
  reports: "/dashboard/reports",
} as const;

export type AppRoute = (typeof routes)[keyof typeof routes];

export type { Route };

export function verifyEmailRoute(email: string): Route {
  return `${routes.verifyEmail}?${new URLSearchParams({ email })}` as Route;
}

/** The contact detail page for a contact in the CRM. */
export function crmContactRoute(contactId: string): Route {
  return `${routes.crm}/contacts/${encodeURIComponent(contactId)}` as Route;
}

/** A saved CRM smart list. */
export function crmSmartListRoute(listId: string): Route {
  return `${routes.crm}/smart-lists/${encodeURIComponent(listId)}` as Route;
}

/** A saved Opportunities view, deep-linked with a `smartlistId` query param. */
export function crmOpportunitySmartListRoute(listId: string): Route {
  return `${routes.crmOpportunities}?${new URLSearchParams({ smartlistId: listId })}` as Route;
}

/** The Opportunities tab filtered to a single pipeline. */
export function crmOpportunityPipelineRoute(pipelineId: string): Route {
  return `${routes.crmOpportunities}?${new URLSearchParams({ pipelineId })}` as Route;
}

/** The inbox, optionally with a conversation open and a state filter applied. */
export function inboxRoute({
  conversationId,
  state,
}: { conversationId?: string; state?: string } = {}): Route {
  const path = conversationId
    ? `${routes.inbox}/${encodeURIComponent(conversationId)}`
    : routes.inbox;
  return state
    ? (`${path}?${new URLSearchParams({ state })}` as Route)
    : (path as Route);
}

/** A sub-feature inside the Sites area. */
export function sitesAreaRoute(area: string): Route {
  return `${routes.sites}/${area}` as Route;
}

export function sitesLandingRoute(
  features: Partial<Record<SiteArea["flag"], boolean>>,
): Route {
  if (features.funnels) return sitesAreaRoute("funnels");
  const area = SITE_AREAS.find(({ flag }) => features[flag]);
  return area ? sitesAreaRoute(area.slug) : routes.dashboard;
}

/** A Sites object's detail or builder page. */
export function sitesObjectRoute(area: string, id: string): Route {
  return `${routes.sites}/${area}/${encodeURIComponent(id)}` as Route;
}

/** One tab of the Marketing area. */
export function marketingAreaRoute(slug: string): Route {
  return `${routes.marketing}/${slug}` as Route;
}

export function marketingLandingRoute(
  features: Partial<Record<MarketingArea["flag"], boolean>>,
): Route {
  if (features.socialPlanner) return marketingAreaRoute("social-planner");
  const area = MARKETING_AREAS.find(({ flag }) => features[flag]);
  return area ? marketingAreaRoute(area.slug) : routes.dashboard;
}

/** One tab of the Reporting area. */
export function reportsTabRoute(tab: string): Route {
  return `${routes.reports}/${tab}` as Route;
}

/** The New report source picker, nested under the Custom reports tab. */
export function reportsNewRoute(): Route {
  return `${routes.reports}/custom-reports/new` as Route;
}

/** One section of the Settings area. */
export function settingsSectionRoute(section: string): Route {
  return `${routes.settings}/${section}` as Route;
}

/** One section of the agency's settings area. */
export function agencySettingsSectionRoute(section: string): Route {
  return `${routes.agencySettings}/${section}` as Route;
}

/** A workflow's builder page. */
export function workflowBuilderRoute(id: string): Route {
  return `${routes.workflows}/${encodeURIComponent(id)}` as Route;
}

/** Absolute URL for an internal route, for auth callbacks that leave the app. */
export function absoluteAppUrl(route: AppRoute): string {
  return new URL(route, window.location.origin).toString();
}
