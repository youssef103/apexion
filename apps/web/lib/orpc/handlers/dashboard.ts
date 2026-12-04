import "server-only";
import {
  getDashboardLayout,
  getDashboardAppointmentActivity,
  getDashboardInboxActivity,
  getPersonalDashboardLayouts,
  savePersonalDashboardLayouts,
  listAdAccounts,
  upsertDashboardLayout,
} from "@systemcraft/db";
import {
  dashboardLayoutSchema,
  personalDashboardLayoutsSchema,
  type DashboardLayout,
} from "@systemcraft/shared";
import { ownerProcedure } from "../procedures";
import {
  sealDashboardReport,
  openDashboardReport,
} from "@/lib/dashboard/report-snapshot";
import { getAdConnector } from "@/lib/marketing/connectors/ads/registry";

const DEFAULT_LAYOUT: DashboardLayout = {
  widgets: [
    { id: "summary", visible: true, order: 0, span: 4 },
    { id: "pipeline", visible: true, order: 1, span: 4 },
    { id: "performance", visible: true, order: 2, span: 4 },
    { id: "breakdown", visible: true, order: 3, span: 4 },
  ],
  note: "",
};

function parseLayout(value: unknown): DashboardLayout {
  const parsed = dashboardLayoutSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_LAYOUT;
}

export const getLayout = ownerProcedure.dashboard.getLayout.handler(
  async ({ context }) => {
    const saved = await getDashboardLayout(context.workspaceId);
    return parseLayout(saved ?? DEFAULT_LAYOUT);
  },
);

export const updateLayout = ownerProcedure.dashboard.updateLayout.handler(
  async ({ context, input }) => {
    const saved = await upsertDashboardLayout(context.workspaceId, input);
    return parseLayout(saved);
  },
);

export const getPersonalLayouts =
  ownerProcedure.dashboard.getPersonalLayouts.handler(async ({ context }) => {
    if (!context.membershipId) return null;
    const row = await getPersonalDashboardLayouts(
      context.workspaceId,
      context.membershipId,
    );
    if (!row) return { revision: 0, activeId: null, layouts: [] };
    const { preferences, revision } = row;
    return personalDashboardLayoutsSchema.parse(
      preferences &&
        typeof preferences === "object" &&
        !Array.isArray(preferences)
        ? { ...preferences, revision }
        : null,
    );
  });

export const updatePersonalLayouts =
  ownerProcedure.dashboard.updatePersonalLayouts.handler(
    async ({ context, input, errors }) => {
      if (!context.membershipId) throw errors.FORBIDDEN();
      const { revision, ...preferences } = input;
      const saved = await savePersonalDashboardLayouts(
        context.workspaceId,
        context.membershipId,
        revision,
        preferences,
      );
      return saved ? { ...preferences, revision: saved.revision } : null;
    },
  );

export const getWidgetActivity =
  ownerProcedure.dashboard.getWidgetActivity.handler(
    async ({ context, input }) => {
      const canReadInbox =
        context.workspaceFeatures.inbox &&
        context.capabilities.includes("conversations.manage");
      const [appointments, inbox] = await Promise.all([
        input.appointments && context.workspaceFeatures.appointments
          ? getDashboardAppointmentActivity(context.workspaceId)
          : null,
        input.inbox && canReadInbox
          ? getDashboardInboxActivity(context.workspaceId)
          : null,
      ]);
      return { appointments, inbox };
    },
  );

export const createReport = ownerProcedure.dashboard.createReport.handler(
  ({ context, input }) => ({
    token: sealDashboardReport(context.workspaceId, input),
  }),
);

export const getReport = ownerProcedure.dashboard.getReport.handler(
  ({ context, input }) => {
    const report = openDashboardReport(context.workspaceId, input.token);
    if (!report) return null;
    const hidden = new Set([
      ...(!context.workspaceFeatures.appointments ? ["appointments"] : []),
      ...(!context.workspaceFeatures.inbox ||
      !context.capabilities.includes("conversations.manage")
        ? ["inbox"]
        : []),
    ]);
    return {
      ...report,
      sections: report.sections.filter(({ id }) => !hidden.has(id)),
      layout: {
        ...report.layout,
        widgets: report.layout.widgets.filter(({ id }) => !hidden.has(id)),
      },
    };
  },
);

export const getAdMetrics = ownerProcedure.dashboard.getAdMetrics.handler(
  async ({ context, input }) => {
    if (!context.workspaceFeatures.adManager) return { status: "disconnected" };
    try {
      const accounts = await listAdAccounts(context.workspaceId);
      const connected = accounts.filter(
        (account) => account.status === "connected",
      );
      const stats = await Promise.all(
        connected.map(async (account) => {
          const connector = await getAdConnector(
            context.workspaceId,
            account.platform,
          );
          if (connector.simulated) return null;
          const result = await connector.getInsights({
            accountId: account.externalId,
            rangeDays: Number(input.range),
          });
          return result.simulated ? null : result;
        }),
      );
      if (stats.every((item) => item === null))
        return { status: "disconnected" };
      if (stats.some((item) => item === null)) return { status: "error" };
      return {
        status: "connected",
        impressions: stats.reduce(
          (total, item) => total + (item?.impressions ?? 0),
          0,
        ),
        clicks: stats.reduce((total, item) => total + (item?.clicks ?? 0), 0),
      };
    } catch {
      return { status: "error" };
    }
  },
);
