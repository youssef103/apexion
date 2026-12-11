"use client";

import { ProviderLogo } from "@/components/ui/provider-logo";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { PlusIcon, SettingsIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import {
  AreaHeader,
  AreaIcon,
  AreaTabs,
  EmptyState,
  SectionCard,
} from "../sites-ui";

const CHAT_TYPES = [
  { key: "chatAllInOne", connectable: false },
  { key: "chatSmsEmail", connectable: false },
  { key: "chatLive", connectable: false },
  { key: "chatVoiceAi", connectable: false },
  { key: "Facebook", connectable: true },
  { key: "Instagram", connectable: true },
  { key: "WhatsApp", connectable: true },
] as const;

function ChatTypeLibrary() {
  const t = useTranslations("sites");
  return (
    <SectionCard
      title={t("extras.chatTypes")}
      description={t("extras.chatWidgetsDescription")}
    >
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {CHAT_TYPES.map((type) => (
          <li
            key={type.key}
            className={cn(
              "rounded-lg px-3 py-2.5 text-sm ring-1 ring-foreground/5",
              type.connectable ? "bg-muted/20" : "bg-muted/40",
            )}
          >
            <span className="flex items-center gap-2">
              {type.connectable ? (
                <ProviderLogo provider={type.key.toLowerCase()} size={18} />
              ) : null}
              {type.connectable ? type.key : t(`extras.${type.key}`)}
            </span>
            {type.connectable ? (
              <p className="mt-1 text-xs text-muted-foreground">
                <Link
                  href={routes.channels}
                  className="rounded-sm underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {t("extras.connectUnderIntegrations")}
                </Link>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

/** Chat widget list. The widget API returns only id and name. */
export function ChatWidgetArea() {
  const t = useTranslations("sites");
  const [tab, setTab] = useState("widgets");
  const { data: widgets } = useSuspenseQuery(orpc.widgets.list.queryOptions());
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <AreaHeader
        title={t("chat.title")}
        description={t("chat.description")}
        icon={<AreaIcon kind="chatWidget" className="size-5" />}
        actions={
          <Button render={<Link href={routes.agent} />} nativeButton={false}>
            <PlusIcon className="size-4" /> {t("common.create")}
          </Button>
        }
        tabs={
          <AreaTabs
            tabs={[
              { value: "widgets", label: t("chat.title") },
              { value: "library", label: t("chat.library") },
            ]}
            value={tab}
            onValueChange={setTab}
            label={t("chat.views")}
          />
        }
      />
      {tab === "widgets" ? (
        <Card className="py-0">
          {widgets.length === 0 ? (
            <EmptyState
              title={t("chat.emptyTitle")}
              description={t("chat.emptyDescription")}
              action={
                <Button
                  className="mt-2"
                  render={<Link href={routes.agent} />}
                  nativeButton={false}
                >
                  {t("common.create")}
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-start">
                    {t("common.name")}
                  </TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">{t("list.rowActions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {widgets.map((widget) => (
                  <TableRow key={widget.id}>
                    <TableCell className="font-medium">{widget.name}</TableCell>
                    <TableCell>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t("chat.configure", { name: widget.name })}
                        render={<Link href={routes.agent} />}
                        nativeButton={false}
                      >
                        <SettingsIcon className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      ) : (
        <ChatTypeLibrary />
      )}
    </div>
  );
}
