"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  marketingSocialPlatformSchema,
  type FeatureFlagId,
  type SaveWorkspaceFeaturesInput,
  type WorkspaceFeatures,
} from "@systemcraft/shared";
import { Card, Switch } from "@systemcraft/design-system/components";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { client, orpc } from "@/lib/orpc/client";

const SAVE_FAILED = "Couldn't save your changes. Try again.";

type FeatureRow = {
  flag: FeatureFlagId;
  name: string;
  description: string;
  /** Rendered indented under its parent feature (handoff under the agent). */
  nested?: boolean;
  /** When set, name/description come from `settings.featureLabels.<i18nKey>`. */
  i18nKey?: string;
};

const FEATURE_ROWS: readonly FeatureRow[] = [
  {
    flag: "inbox",
    name: "Inbox",
    description: "Chat with visitors in real time.",
  },
  {
    flag: "knowledge",
    name: "Knowledge base",
    description: "The sources your agent answers from.",
  },
  {
    flag: "pipeline",
    name: "Pipeline",
    description: "Track your opportunities from first stage to won or lost.",
  },
  {
    flag: "contacts",
    name: "Contacts",
    description: "The people behind the companies you sell to.",
  },
  {
    flag: "companies",
    name: "Companies",
    description: "The businesses your opportunities are with.",
  },
  {
    flag: "appointments",
    name: "Appointments",
    description: "Booking from your Google Calendar.",
  },
  {
    flag: "agent",
    name: "AI agent",
    description: "The agent that answers visitors.",
  },
  {
    flag: "agentHandoff",
    name: "Agent handoff",
    description:
      "Let the agent hand a conversation to you when it can't answer.",
    nested: true,
  },
  {
    flag: "funnels",
    name: "Funnels",
    description: "Multi-step pages that turn visitors into leads and sales.",
  },
  {
    flag: "websites",
    name: "Websites",
    description: "Simple pages you can publish at a generated address.",
  },
  {
    flag: "stores",
    name: "Stores",
    description: "Product listings and store setup.",
  },
  {
    flag: "webinars",
    name: "Webinars",
    description: "Live and on-demand registration pages.",
  },
  {
    flag: "analytics",
    name: "Analytics",
    description: "Page views and submissions from your published pages.",
  },
  {
    flag: "blogs",
    name: "Blogs",
    description: "Blog sites and their posts.",
  },
  {
    flag: "wordpress",
    name: "WordPress",
    description: "The WordPress expansion area. Hosting isn't included.",
  },
  {
    flag: "clientPortal",
    name: "Client Portal",
    description: "A branded home for your clients and their settings.",
  },
  {
    flag: "forms",
    name: "Forms",
    description: "Forms with slides, fields and submissions.",
  },
  {
    flag: "surveys",
    name: "Surveys",
    description: "Surveys with branching and a custom on-submit message.",
  },
  {
    flag: "quizzes",
    name: "Quizzes",
    description: "Scored quizzes with result pages and submissions.",
  },
  {
    flag: "chatWidget",
    name: "Chat Widget",
    description: "The chat widget library and its insights.",
  },
  {
    flag: "qrCodes",
    name: "QR Codes",
    description: "QR codes with analytics and design settings.",
  },
  {
    flag: "workflows",
    name: "Workflows",
    description:
      "Automations that run when a trigger happens in your workspace.",
  },
  {
    flag: "mediaStorage",
    name: "Media storage",
    description:
      "Upload, organize and share images, videos, audio and documents.",
  },
  {
    flag: "socialPlanner",
    name: "Social Planner",
    description: "Write once and publish to your connected social accounts.",
  },
  {
    flag: "marketingEmails",
    name: "Email marketing",
    description: "Campaigns, templates and email performance.",
  },
  {
    flag: "snippets",
    name: "Snippets",
    description: "Reusable text you can insert into messages.",
  },
  {
    flag: "countdownTimers",
    name: "Countdown Timers",
    description: "Timers you can embed in your published pages.",
  },
  {
    flag: "triggerLinks",
    name: "Trigger Links",
    description: "Tracked links for conversations and workflows.",
  },
  {
    flag: "brandBoards",
    name: "Brand Boards",
    description: "Your colors, fonts and logo in one place.",
  },
  {
    flag: "adManager",
    name: "Ad Manager",
    description: "Campaigns and performance across ad platforms.",
  },
  {
    flag: "affiliates",
    i18nKey: "affiliates",
    name: "Affiliate Manager",
    description: "Referral programs, commissions and payouts.",
  },
  {
    flag: "siteAi",
    name: "Site AI",
    description:
      "AI writing, rewriting, SEO and translation in the Sites builders.",
  },
];

export function FeaturesScreen({ showIntegrations = false }: { showIntegrations?: boolean }) {
  const t = useTranslations("settings.socialIntegrationFlags");
  const labels = useTranslations("settings.featureLabels");
  const rowName = (row: FeatureRow) =>
    row.i18nKey ? labels(`${row.i18nKey}.name`) : row.name;
  const rowDescription = (row: FeatureRow) =>
    row.i18nKey ? labels(`${row.i18nKey}.description`) : row.description;
  const queryClient = useQueryClient();
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const [saveError, setSaveError] = useState<string | null>(null);

  // All flags live in one row, so updates of any flags serialize: a fast
  // double-toggle can't race its server round-trips.
  const pendingUpdate = useRef<Promise<unknown>>(Promise.resolve());

  const toggleIntegration = useMutation({
    mutationFn: async (input: Parameters<typeof client.features.updateSocialIntegration>[0]) => {
      const [error, saved] = await safe(client.features.updateSocialIntegration(input));
      if (error) throw error;
      return saved;
    },
    onMutate: () => setSaveError(null),
    onSuccess: async (saved) => {
      queryClient.setQueryData(orpc.features.get.queryKey(), saved);
      await queryClient.invalidateQueries({ queryKey: orpc.marketing.socialPlanner.key() });
    },
    onError: () => setSaveError(t("saveFailed")),
  });

  const toggle = useMutation({
    mutationFn: async ({
      flag,
      next,
    }: {
      flag: FeatureFlagId;
      next: boolean;
    }) => {
      const input: SaveWorkspaceFeaturesInput = {};
      input[flag] = next;
      const previous = pendingUpdate.current.catch(() => undefined);
      const request = previous.then(async () => {
        const [error, saved] = await safe<WorkspaceFeatures>(
          client.features.update(input),
        );
        if (error) throw error;
        return saved;
      });
      pendingUpdate.current = request;
      try {
        return await request;
      } finally {
        if (pendingUpdate.current === request) {
          pendingUpdate.current = Promise.resolve();
        }
      }
    },
    // Optimistic: flip the switch right away; a failure refetches the
    // server's record instead of restoring a possibly-stale snapshot.
    onMutate: async ({ flag, next }) => {
      setSaveError(null);
      await queryClient.cancelQueries(orpc.features.get.queryOptions());
      queryClient.setQueryData<WorkspaceFeatures>(
        orpc.features.get.queryKey(),
        (current) => (current ? { ...current, [flag]: next } : current),
      );
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(orpc.features.get.queryKey(), saved);
    },
    onError: (error) => {
      void queryClient.invalidateQueries({
        queryKey: orpc.features.get.queryKey(),
      });
      setSaveError(error.message || SAVE_FAILED);
    },
  });

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex max-w-2xl flex-col gap-1.5">
        <h1 className="font-display text-2xl tracking-[-0.03em]">Features</h1>
        <p className="text-sm text-muted-foreground">
          Choose which features your workspace uses. Turning a feature off hides
          it everywhere — nothing is deleted.
        </p>
      </div>
      {saveError ? (
        <p className="text-sm text-destructive" role="alert">
          {saveError}
        </p>
      ) : null}
      <Card className="py-0">
        <ul className="divide-y">
          {FEATURE_ROWS.map((row) => (
            <li
              key={row.flag}
              className={cn(
                "flex items-center justify-between gap-6 px-4 py-4",
                row.nested && "pl-10",
              )}
            >
              <div className="max-w-xl">
                <p className="text-sm font-medium">{rowName(row)}</p>
                <p className="text-sm text-muted-foreground">
                  {rowDescription(row)}
                </p>
                {row.flag === "agentHandoff" && !features.agent ? (
                  <p className="text-xs text-muted-foreground">
                    Turn on the AI agent to use handoff.
                  </p>
                ) : null}
              </div>
              <Switch
                checked={features[row.flag]}
                onCheckedChange={(checked) =>
                  toggle.mutate({ flag: row.flag, next: checked })
                }
                disabled={toggleIntegration.isPending || (row.flag === "agentHandoff" && !features.agent)}
                aria-label={rowName(row)}
              />
            </li>
          ))}
        </ul>
      </Card>
      {showIntegrations ? (
        <Card className="gap-0 py-0">
          <div className="space-y-1 px-4 py-4">
            <h2 className="text-base font-semibold">{t("title")}</h2>
            <p className="text-sm text-muted-foreground">{t("description")}</p>
          </div>
          <ul className="divide-y border-t">
            {marketingSocialPlatformSchema.options.map((platform) => (
              <li key={platform} className="flex items-center justify-between gap-6 px-4 py-3">
                <span className="text-sm font-medium">{t(`platforms.${platform}`)}</span>
                <Switch
                  aria-label={t(`platforms.${platform}`)}
                  checked={!features.disabledSocialPlatforms.includes(platform)}
                  disabled={!features.socialPlanner || toggle.isPending || toggleIntegration.isPending}
                  onCheckedChange={(enabled) => toggleIntegration.mutate({ platform, enabled })}
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
