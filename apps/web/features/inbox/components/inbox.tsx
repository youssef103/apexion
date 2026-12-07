"use client";

import { useTranslations } from "next-intl";

import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { ConversationList } from "@/features/inbox/components/conversation-list";
import { ConversationPane } from "@/features/inbox/components/conversation-pane";
import { InboxClockProvider } from "@/features/inbox/components/inbox-clock";
import {
  useConversationDetail,
  useConversations,
} from "@/features/inbox/components/use-inbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toaster,
  Skeleton,
} from "@systemcraft/design-system/components";
import type {
  ConversationDetail,
  ConversationSummary,
} from "@systemcraft/shared";
import { InfoIcon, MessagesSquareIcon, XIcon } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import type { Route } from "next";
import {
  type ReactNode,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type Layout,
  type LayoutChangedMeta,
  usePanelRef,
} from "react-resizable-panels";
import { ConversationDetails } from "@/features/inbox/components/conversation-details";
import { CommentsPanel } from "@/features/inbox/components/comments-panel";
import { IconButton } from "@systemcraft/design-system/components";
import { MOBILE_QUERY, useIsMobile } from "@systemcraft/design-system/hooks";

import { cn } from "@/lib/utils";
import { INBOX_LAYOUT_COOKIE } from "@/features/inbox/lib/layout-cookie";
import { visitorLabel } from "@/features/inbox/lib/format";
import { inboxRoute } from "@/lib/routes";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const inboxPanelClass =
  "min-h-0 flex-col not-data-[hidden]:flex focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

// Conversations are the default tab and don't need the widget settings bundle.
const WidgetSettingsScreen = lazy(() =>
  import("@/components/widget-settings/widget-settings-screen").then(
    ({ WidgetSettingsScreen }) => ({ default: WidgetSettingsScreen }),
  ),
);

function saveLayout(layout: Layout, meta: LayoutChangedMeta) {
  // A phone mounts the desktop panes for one render before the mobile view
  // takes over. That squeezed layout mustn't reach the cookie desktop reads.
  if (window.matchMedia(MOBILE_QUERY).matches) return;
  const value = encodeURIComponent(
    JSON.stringify(meta.requestedLayout ?? layout),
  );
  document.cookie = `${INBOX_LAYOUT_COOKIE}=${value}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

type OpenConversation = {
  requestedId: string | undefined;
  /** The freshest copy: the detail once loaded, else the list's summary. */
  conversation: ConversationSummary | null;
  detail: ConversationDetail | undefined;
  loading: boolean;
  /** The messages couldn't be loaded and nothing is cached. */
  failed: boolean;
  retry: () => void;
};

type InboxTab = "conversations" | "settings";

type InboxPanel = "details" | "comments";

const INBOX_RAIL_ITEMS = [
  { id: "details", label: "Details", icon: InfoIcon },
  { id: "comments", label: "Comments", icon: MessagesSquareIcon },
] as const;

const PANEL_TITLES: Record<InboxPanel, string> = {
  details: "Details",
  comments: "Comments",
};

export function Inbox({
  initialNow,
  defaultLayout,
}: {
  initialNow: number;
  defaultLayout: Layout | undefined;
}) {
  const tA11y = useTranslations("a11y");
  const [tab, setTab] = useState<InboxTab>("conversations");
  const [settingsIntent, setSettingsIntent] = useState<"default" | "install">(
    "default",
  );
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  return (
    <InboxClockProvider initialNow={initialNow}>
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setSettingsIntent("default");
          setTab(value);
        }}
        className="h-full gap-0"
      >
        <div className="flex justify-center px-3 pt-3">
          <TabsList aria-label={tA11y("inboxViews")}>
            <TabsTrigger
              value="conversations"
              className="motion-reduce:transition-none"
            >
              Conversations
            </TabsTrigger>
            <TabsTrigger
              value="settings"
              ref={settingsTrigger}
              className="motion-reduce:transition-none"
            >
              Settings
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent
          keepMounted
          value="conversations"
          className={inboxPanelClass}
        >
          {tab === "conversations" ? (
            <InboxPanes
              defaultLayout={defaultLayout}
              onOpenSettings={() => {
                settingsTrigger.current?.focus();
                setSettingsIntent("install");
                setTab("settings");
              }}
            />
          ) : null}
        </TabsContent>
        <TabsContent keepMounted value="settings" className={inboxPanelClass}>
          {tab === "settings" ? (
            <SettingsTab scrollToInstall={settingsIntent === "install"} />
          ) : null}
        </TabsContent>
        {tab === "conversations" ? <Toaster position="top-center" /> : null}
      </Tabs>
    </InboxClockProvider>
  );
}

/**
 * The widget settings screen, mounted only while its tab is active so the
 * inbox never suspends on settings queries it isn't showing. When opened via
 * the list's install CTA, the view starts at the install section.
 */
function SettingsTab({ scrollToInstall }: { scrollToInstall: boolean }) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <Suspense fallback={<SettingsFallback />}>
        <WidgetSettingsScreen />
        <InstallScrollIntent scrollToInstall={scrollToInstall} />
      </Suspense>
    </ScrollArea>
  );
}

/** Quiet stand-in while the settings screen's knowledge query resolves. */
function SettingsFallback() {
  return (
    <div className="flex flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <Skeleton className="h-10 w-64" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Mounts with the resolved settings content, so the install section exists
 * when it scrolls to it. Renders nothing.
 */
function InstallScrollIntent({
  scrollToInstall,
}: {
  scrollToInstall: boolean;
}) {
  useEffect(() => {
    if (scrollToInstall) {
      document.getElementById("install")?.scrollIntoView({ block: "start" });
    }
  }, [scrollToInstall]);
  return null;
}

function useOpenConversation(
  requestedId: string | undefined,
): OpenConversation {
  const conversations = useConversations();
  const summary =
    conversations.find((conversation) => conversation.id === requestedId) ??
    null;
  const query = useConversationDetail(requestedId, summary);
  return {
    requestedId,
    conversation: query.data ?? summary,
    detail: query.data,
    loading: query.isPending && query.fetchStatus !== "idle",
    failed: query.isError && query.data === undefined,
    retry: () => void query.refetch(),
  };
}

function InboxPanes({
  defaultLayout,
  onOpenSettings,
}: {
  defaultLayout: Layout | undefined;
  onOpenSettings: () => void;
}) {
  const params = useParams<{ conversationId?: string }>();
  const searchParams = useSearchParams();
  const selectedId = params.conversationId;
  const filterValue = searchParams.get("state");
  const open = useOpenConversation(selectedId);
  const [search, setSearch] = useState("");
  const isMobile = useIsMobile();

  const list = (
    <ConversationList
      selectedId={selectedId}
      filterValue={filterValue}
      search={search}
      onSearchChange={setSearch}
      onOpenSettings={onOpenSettings}
    />
  );

  if (isMobile) {
    return selectedId ? (
      <MobileConversation
        open={open}
        backHref={inboxRoute({ state: filterValue ?? undefined })}
      />
    ) : (
      list
    );
  }

  return <DesktopPanes defaultLayout={defaultLayout} list={list} open={open} />;
}

function DesktopPanes({
  defaultLayout,
  list,
  open,
}: {
  defaultLayout: Layout | undefined;
  list: ReactNode;
  open: OpenConversation;
}) {
  const { conversation, detail } = open;
  const detailsRef = usePanelRef();
  const [activePanel, setActivePanel] = useState<InboxPanel>("details");
  const [detailsOpen, setDetailsOpen] = useState(defaultLayout?.details !== 0);
  const railActive = detailsOpen ? activePanel : null;

  function selectPanel(panel: InboxPanel | null) {
    if (panel === null) {
      detailsRef.current?.collapse();
      return;
    }
    setActivePanel(panel);
    detailsRef.current?.expand();
  }

  return (
    <div className="flex h-full min-h-0 gap-2 p-3">
      <ResizablePanelGroup
        id="inbox"
        orientation="horizontal"
        defaultLayout={defaultLayout}
        onLayoutChanged={saveLayout}
        className="h-full min-h-0 flex-1"
      >
        <ResizablePanel id="list" defaultSize="30" minSize="280px" maxSize="45">
          <PaneCard>{list}</PaneCard>
        </ResizablePanel>
        <PaneHandle label="Resize conversation list" />
        <ResizablePanel id="conversation" defaultSize="46" minSize="360px">
          <PaneCard>
            <ConversationPane
              conversation={conversation}
              detail={open.detail}
              loading={open.loading}
              failed={open.failed}
              onRetry={open.retry}
              requestedId={open.requestedId}
              details={{
                open: railActive === "details",
                toggle: () =>
                  selectPanel(railActive === "details" ? null : "details"),
              }}
            />
          </PaneCard>
        </ResizablePanel>
        <PaneHandle label="Resize conversation pane" />
        <ResizablePanel
          id="details"
          panelRef={detailsRef}
          defaultSize="24"
          minSize="240px"
          maxSize="36"
          collapsible
          collapsedSize={0}
          onResize={(size) => setDetailsOpen(size.asPercentage > 0)}
        >
          <PaneCard className={cn(!detailsOpen && "ring-0")}>
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex h-14 shrink-0 items-center justify-between border-b pr-2 pl-4">
                <h2 className="text-sm font-medium">
                  {PANEL_TITLES[activePanel]}
                </h2>
                <IconButton
                  label="Close panel"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => selectPanel(null)}
                >
                  <XIcon aria-hidden />
                </IconButton>
              </div>
              {conversation ? (
                activePanel === "comments" ? (
                  detail ? (
                    <CommentsPanel conversation={detail} />
                  ) : (
                    <LoadingRegion
                      label={"Loading comments…"}
                      className="flex-1 p-4"
                    >
                      <SkeletonRows rows={4} />
                    </LoadingRegion>
                  )
                ) : (
                  <ScrollArea className="min-h-0 flex-1">
                    <ConversationDetails conversation={conversation} />
                  </ScrollArea>
                )
              ) : (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <InfoIcon />
                    </EmptyMedia>
                    <EmptyTitle>No details yet</EmptyTitle>
                    <EmptyDescription>
                      Open a conversation to see where the visitor is and what
                      they&apos;re looking at.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </div>
          </PaneCard>
        </ResizablePanel>
      </ResizablePanelGroup>
      <InboxUtilityRail active={railActive} onSelect={selectPanel} />
    </div>
  );
}

/** Slim right-side rail; clicking an icon opens that panel in the third column. */
function InboxUtilityRail({
  active,
  onSelect,
}: {
  active: InboxPanel | null;
  onSelect: (panel: InboxPanel | null) => void;
}) {
  const tA11y = useTranslations("a11y");
  return (
    <nav
      aria-label={tA11y("conversationUtilities")}
      className="flex w-11 shrink-0 flex-col items-center gap-1 rounded-xl bg-card py-2 ring-1 ring-foreground/10"
    >
      {INBOX_RAIL_ITEMS.map(({ id, label, icon: Icon }) => {
        const selected = active === id;
        return (
          <IconButton
            key={id}
            label={label}
            variant={selected ? "secondary" : "ghost"}
            size="icon-sm"
            aria-pressed={selected}
            onClick={() => onSelect(selected ? null : id)}
          >
            <Icon aria-hidden />
          </IconButton>
        );
      })}
    </nav>
  );
}

/** The gap between cards is the drag target; the grip only shows on hover. */
function PaneHandle({ label }: { label: string }) {
  return (
    <ResizableHandle
      aria-label={label}
      className="w-3 bg-transparent after:inset-y-[40%] after:w-1 after:rounded-full after:transition-colors hover:after:bg-foreground/20 focus-visible:ring-0 focus-visible:after:bg-brand/60"
    />
  );
}

function PaneCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "h-full min-h-0 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
        className,
      )}
    >
      {children}
    </div>
  );
}

function MobileConversation({
  open,
  backHref,
}: {
  open: OpenConversation;
  backHref: Route;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { conversation } = open;

  return (
    <>
      <ConversationPane
        conversation={conversation}
        detail={open.detail}
        loading={open.loading}
        failed={open.failed}
        onRetry={open.retry}
        requestedId={open.requestedId}
        backHref={backHref}
        details={{
          open: detailsOpen,
          toggle: () => setDetailsOpen((open) => !open),
        }}
      />
      <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
        <SheetContent side="right" className="w-full gap-0 sm:max-w-sm">
          <SheetHeader className="border-b">
            <SheetTitle>Details</SheetTitle>
            <SheetDescription>
              {conversation
                ? visitorLabel(conversation.visitor)
                : "No conversation"}
            </SheetDescription>
          </SheetHeader>
          {conversation ? (
            <ScrollArea className="min-h-0 flex-1">
              <ConversationDetails conversation={conversation} />
            </ScrollArea>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
