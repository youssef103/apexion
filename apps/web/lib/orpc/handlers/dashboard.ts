import "server-only";
import {
  getDashboardLayout,
  listAdAccounts,
  upsertDashboardLayout,
} from "@systemcraft/db";
import {
  dashboardLayoutSchema,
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

export const createReport = ownerProcedure.dashboard.createReport.handler(
  ({ context, input }) => ({
    token: sealDashboardReport(context.workspaceId, input),
  }),
);

export const getReport = ownerProcedure.dashboard.getReport.handler(
  ({ context, input }) => openDashboardReport(context.workspaceId, input.token),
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
