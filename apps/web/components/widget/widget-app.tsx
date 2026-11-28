"use client";

import {
  type AttachmentInput,
  DomainNotAllowedError,
  type LeadCapturedPayload,
  type Message,
  type PublicWidgetConfig,
  VisitorUnauthorizedError,
  WidgetNotFoundError,
  type WidgetSession,
  type WidgetStartInput,
  type WidgetThread,
  type Appointment,
} from "@systemcraft/shared";
import {
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type RealtimeStatus,
  realtimeEnabled,
} from "@/lib/realtime/use-realtime-room";
import { visiblePartial } from "@/lib/realtime/agent-stream";
import { cn } from "@/lib/utils";
import {
  type EmbedLayoutMessage,
  type EmbedLayoutState,
  isEmbedViewportMessage,
} from "@/lib/widget/embed-protocol";
import {
  canRequestHuman,
  headerStatus,
  lastMember,
  mergeThread,
  showsContactForm,
  startsNewConversation,
  toWidgetMessages,
} from "@/lib/widget/thread";
import {
  clearVisitorToken,
  createVisitorQueryClient,
  readVisitorToken,
  saveVisitorToken,
  visitorClient,
  visitorOrpc,
} from "@/lib/widget/visitor-client";
import {
  WidgetBookingConfirmation,
  WidgetBookingOffer,
  type WidgetBookingApi,
  WidgetBookingPanel,
} from "./widget-booking";
import type { WidgetAppearance, WidgetMember, WidgetMessage } from "./types";
import type { ContactSubmit } from "./widget-contact-form";
import { WidgetLeadCard, WidgetLeadSubmitted } from "./widget-lead-card";
import { WidgetLeadForm } from "./widget-lead-form";
import { useAgentWorking } from "./use-agent-working";
import { threadKey, useVisitorRoom } from "./use-visitor-room";
import { WidgetLauncher } from "./widget-launcher";
import { widgetThemeStyle } from "./widget-theme";
import { WidgetWindow } from "./widget-window";

/** Only when real time is off: without it, owner replies arrive by polling. */
const OPEN_POLL_INTERVAL_MS = 15_000;

type VisitorMessage = Extract<Message, { author: "visitor" }>;

type WidgetAppProps = {
  config: PublicWidgetConfig;
  agentAvatarUrl: string;
  /** The embedding page's hostname, from the embed script. */
  host: string | null;
};

const SESSION_RETRY_BASE_MS = 1_000;
const SESSION_RETRY_MAX_MS = 30_000;

/** The server refused this page for good; anything else is worth retrying. */
function isSessionRefused(error: unknown): boolean {
  return (
    error instanceof DomainNotAllowedError ||
    error instanceof WidgetNotFoundError
  );
}

function visitorDetails(): WidgetStartInput["details"] {
  return {
    timezone:
      Intl.DateTimeFormat().resolvedOptions().timeZone?.slice(0, 100) || null,
    language: navigator.language?.slice(0, 35) || null,
    // Cross-origin, the iframe's referrer is the page it's embedded in.
    page: document.referrer.slice(0, 2048) || null,
    referrer: null,
  };
}

function postLayout(message: EmbedLayoutMessage) {
  if (window.parent === window) return;
  // The page's origin isn't known here, and layout state isn't sensitive.
  window.parent.postMessage(message, "*");
}

type StatusTranslator = (
  key: "status.reconnecting" | "status.offline",
) => string;

function connectionCopy(
  status: RealtimeStatus,
  t: StatusTranslator,
): string | null {
  switch (status) {
    case "reconnecting":
      return t("status.reconnecting");
    case "offline":
      return t("status.offline");
    case "disabled":
    case "connecting":
    case "open":
      return null;
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled status: ${String(unhandled)}`);
    }
  }
}

function countReplies(messages: readonly Message[]): number {
  return messages.filter(
    (message) => message.author === "member" || message.author === "agent",
  ).length;
}

function isWidgetBlocked({
  host,
  sessionError,
  threadError,
}: {
  host: string | null;
  sessionError: unknown;
  threadError: unknown;
}): boolean {
  return (
    host === null ||
    isSessionRefused(sessionError) ||
    threadError instanceof DomainNotAllowedError ||
    threadError instanceof VisitorUnauthorizedError
  );
}

function resolveLayoutState(
  blocked: boolean,
  sessionSucceeded: boolean,
  open: boolean,
): EmbedLayoutState | null {
  if (blocked) return "hidden";
  if (!sessionSucceeded) return null;
  return open ? "open" : "collapsed";
}

function layoutHidden(state: EmbedLayoutState | null): boolean {
  return state === null || state === "hidden";
}

function threadParts(thread: { data: WidgetThread | undefined }): {
  threadLoaded: boolean;
  conversation: WidgetThread["conversation"];
  serverMessages: readonly Message[];
} {
  return {
    threadLoaded: thread.data !== undefined,
    conversation: thread.data?.conversation ?? null,
    serverMessages: thread.data?.messages ?? [],
  };
}

function hasLoadFailed(thread: {
  isError: boolean;
  data: WidgetThread | undefined;
}): boolean {
  return thread.isError && !thread.data;
}

function unreadCount(
  open: boolean,
  replies: number | null,
  seenReplies: number | null,
): number {
  return !open && replies !== null && seenReplies !== null
    ? Math.max(0, replies - seenReplies)
    : 0;
}

function nextSeenReplies(
  replies: number | null,
  seenReplies: number | null,
  open: boolean,
): number | null {
  if (
    replies !== null &&
    replies !== seenReplies &&
    (open || seenReplies === null)
  ) {
    return replies;
  }
  return seenReplies;
}

function dropOptimisticMessage(
  current: readonly WidgetMessage[],
  message: VisitorMessage,
): readonly WidgetMessage[] {
  const index = current.findIndex(
    (optimistic) => optimistic.body === message.body,
  );
  return index === -1
    ? current
    : current.filter((_, position) => position !== index);
}

function buildWidgetMessages({
  serverMessages,
  partial,
  greeting,
  newConversation,
  pending,
}: {
  serverMessages: readonly Message[];
  partial: ReturnType<typeof visiblePartial>;
  greeting: string;
  newConversation: boolean;
  pending: readonly WidgetMessage[];
}): WidgetMessage[] {
  return [
    ...toWidgetMessages(serverMessages),
    ...(partial
      ? [
          {
            id: partial.messageId,
            author: "agent" as const,
            body: partial.text,
            streaming: true,
          },
        ]
      : []),
    // Shown before the conversation exists; the server saves it on first send.
    ...(newConversation
      ? [{ id: "greeting", author: "agent" as const, body: greeting }]
      : []),
    ...pending,
  ];
}

function resolveTyping({
  ownerTyping,
  member,
  agentWorking,
  agentName,
  agentAvatarUrl,
}: {
  ownerTyping: boolean;
  member: WidgetMember | null;
  agentWorking: boolean;
  agentName: string;
  agentAvatarUrl: string;
}): { sender: WidgetMember | null } | null {
  if (ownerTyping) return { sender: member };
  if (agentWorking) {
    return {
      sender: { name: agentName, avatarUrl: agentAvatarUrl },
    };
  }
  return null;
}

function useWidgetSession({
  widgetId,
  host,
  initialConfig,
  open,
  queryClient,
}: {
  widgetId: string;
  host: string | null;
  initialConfig: PublicWidgetConfig;
  open: boolean;
  queryClient: ReturnType<typeof useQueryClient>;
}) {
  const sessionKey = ["widget-session", widgetId, host] as const;
  const configOptions = visitorOrpc.widget.getConfig.queryOptions({
    input: { widgetId },
  });

  async function startSession() {
    if (!host) throw new Error("The embed script didn't pass a host.");
    const session = await visitorClient.widget.start({
      widgetId,
      host,
      token: readVisitorToken(widgetId),
      details: visitorDetails(),
    });
    saveVisitorToken(widgetId, session.token);
    return session;
  }

  /** Runs a visitor call, starting a fresh session once if the token expired. */
  async function asVisitor<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof VisitorUnauthorizedError)) throw error;
      const previous =
        queryClient.getQueryData<WidgetSession>(sessionKey)?.visitorId;
      clearVisitorToken(widgetId);
      const next = await queryClient.fetchQuery({
        queryKey: sessionKey,
        queryFn: startSession,
        staleTime: 0,
      });
      // Threads merge into the cache, so another visitor's would linger.
      if (previous && next.visitorId !== previous) {
        queryClient.setQueryData(threadKey, {
          conversation: null,
          messages: [],
        });
      }
      return call();
    }
  }

  const session = useQuery({
    queryKey: sessionKey,
    queryFn: startSession,
    enabled: host !== null,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: (_failureCount, error) => !isSessionRefused(error),
    retryDelay: (attempt) =>
      Math.min(SESSION_RETRY_BASE_MS * 2 ** attempt, SESSION_RETRY_MAX_MS),
    refetchOnWindowFocus: (query) =>
      query.state.status === "error" && !isSessionRefused(query.state.error),
  });

  // The page renders with the settings of its request; the owner can change
  // them while the widget stays open.
  const config = useQuery({
    ...configOptions,
    initialData: initialConfig,
    refetchOnWindowFocus: true,
  }).data;

  const thread = useQuery({
    queryKey: threadKey,
    queryFn: async () => {
      const incoming = await asVisitor(() => visitorClient.widget.getThread());
      // Read the cache after the request so events that landed meanwhile survive.
      return mergeThread(queryClient.getQueryData(threadKey), incoming);
    },
    enabled: session.isSuccess,
    refetchOnWindowFocus: true,
    refetchInterval: open && !realtimeEnabled ? OPEN_POLL_INTERVAL_MS : false,
  });

  function catchUp() {
    void queryClient.invalidateQueries({ queryKey: threadKey });
    void queryClient.invalidateQueries({ queryKey: configOptions.queryKey });
  }

  return { session, config, thread, asVisitor, catchUp };
}

type AsVisitor = <T>(call: () => Promise<T>) => Promise<T>;

type NoticeTranslator = (
  key: "notices.sendFailed" | "notices.handoffFailed" | "notices.leadFailed",
) => string;

function createWidgetActions({
  queryClient,
  asVisitor,
  setNotice,
  setPending,
  pendingId,
  onVisitorMessageSaved,
  t,
}: {
  queryClient: ReturnType<typeof useQueryClient>;
  asVisitor: AsVisitor;
  setNotice: (notice: string | null) => void;
  setPending: (
    update: (current: readonly WidgetMessage[]) => readonly WidgetMessage[],
  ) => void;
  pendingId: { current: number };
  onVisitorMessageSaved?: () => void;
  t: NoticeTranslator;
}) {
  function handleCallError(error: unknown, message: string) {
    if (
      error instanceof DomainNotAllowedError ||
      error instanceof VisitorUnauthorizedError
    ) {
      void queryClient.invalidateQueries({ queryKey: threadKey });
    }
    setNotice(message);
  }

  async function send(
    body: string,
    attachments?: readonly AttachmentInput[],
    contact?: { name: string; email: string | null; phone: string | null },
  ): Promise<boolean> {
    setNotice(null);
    pendingId.current += 1;
    const optimistic: WidgetMessage = {
      id: `pending-${pendingId.current}`,
      author: "visitor",
      body,
      ...(attachments?.length ? { attachments: [...attachments] } : {}),
    };
    setPending((current) => [...current, optimistic]);
    try {
      const next = await asVisitor(() =>
        visitorClient.widget.sendMessage({
          body,
          ...(attachments?.length ? { attachments: [...attachments] } : {}),
          ...(contact ? { contact } : {}),
        }),
      );
      queryClient.setQueryData<WidgetThread>(threadKey, (current) =>
        mergeThread(current, next),
      );
      onVisitorMessageSaved?.();
      return true;
    } catch (error) {
      handleCallError(error, t("notices.sendFailed"));
      return false;
    } finally {
      setPending((current) =>
        current.filter((message) => message.id !== optimistic.id),
      );
    }
  }

  async function requestHuman() {
    setNotice(null);
    try {
      const next = await asVisitor(() => visitorClient.widget.requestHuman());
      queryClient.setQueryData<WidgetThread>(threadKey, (current) =>
        mergeThread(current, next),
      );
    } catch (error) {
      handleCallError(error, t("notices.handoffFailed"));
    }
  }

  async function submitLead(payload: LeadCapturedPayload): Promise<boolean> {
    setNotice(null);
    try {
      const next = await asVisitor(() =>
        visitorClient.widget.submitLead(payload),
      );
      queryClient.setQueryData<WidgetThread>(threadKey, (current) =>
        mergeThread(current, next),
      );
      return true;
    } catch (error) {
      handleCallError(error, t("notices.leadFailed"));
      return false;
    }
  }

  return { send, requestHuman, submitLead };
}

function createBookingApi(asVisitor: AsVisitor): WidgetBookingApi {
  return {
    listTypes: () => asVisitor(() => visitorClient.booking.listTypes()),
    getAvailability: (input) =>
      asVisitor(() => visitorClient.booking.getAvailability(input)),
    book: (input) => asVisitor(() => visitorClient.booking.book(input)),
  };
}

function useWidgetBooking(conversationId: string | undefined) {
  const [offered, setOffered] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    appointment: Appointment;
    token: string;
  } | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Booking state belongs to one conversation; a close and a new one reset it.
  // Adjusting state during render for a changed key is React's documented
  // alternative to a reset effect.
  const [currentConversationId, setCurrentConversationId] = useState<
    string | undefined
  >(undefined);
  if (currentConversationId !== conversationId) {
    setCurrentConversationId(conversationId);
    setOffered(false);
    setConfirmation(null);
    setPanelOpen(false);
  }

  function offer() {
    setOffered(true);
  }
  function openPanel() {
    setPanelOpen(true);
  }
  function closePanel() {
    setPanelOpen(false);
    // The panel took focus when it opened; give it back to its trigger.
    triggerRef.current?.focus();
  }
  function complete(result: { appointment: Appointment; token?: string }) {
    // The token is shown once, at booking time; without it there is no
    // manage link to offer.
    setConfirmation({
      appointment: result.appointment,
      token: result.token ?? "",
    });
    setOffered(false);
    closePanel();
  }

  return {
    offered,
    confirmation,
    triggerRef,
    panelOpen,
    offer,
    openPanel,
    closePanel,
    complete,
  };
}

function leadDecisionKey(widgetId: string, conversationId: string): string {
  return `systemcraft:lead:${widgetId}:${conversationId}`;
}

function hasLeadDecision(widgetId: string, conversationId: string): boolean {
  try {
    return (
      window.sessionStorage.getItem(
        leadDecisionKey(widgetId, conversationId),
      ) !== null
    );
  } catch {
    return false;
  }
}

function rememberLeadDecision(widgetId: string, conversationId: string): void {
  try {
    window.sessionStorage.setItem(
      leadDecisionKey(widgetId, conversationId),
      "done",
    );
  } catch {
    // Storage can be disabled; the card is still only offered once per visit.
  }
}

function focusComposer() {
  document.getElementById("widget-message")?.focus();
}

type WidgetLead = {
  offered: boolean;
  prompt: string;
  formOpen: boolean;
  submitted: boolean;
  triggerRef: { current: HTMLButtonElement | null };
  accept: () => void;
  decline: () => void;
  dismiss: () => void;
  closeForm: () => void;
  complete: () => void;
};

/**
 * The lead card is ephemeral: one offer per conversation per browsing session,
 * after the first saved visitor message. Declining, ignoring (sending another
 * message), cancelling or submitting ends the offer for that visit.
 */
function useWidgetLeadCapture({
  widgetId,
  conversationId,
  enabled,
  active,
  visitorMessageCount,
  waitingFallbackEnabled,
  waitingFallbackMinutes,
  conversationState,
  waitingSince,
  prompt,
  waitingFallbackPrompt,
}: {
  widgetId: string;
  conversationId: string | undefined;
  enabled: boolean;
  active: boolean;
  visitorMessageCount: number;
  waitingFallbackEnabled: boolean;
  waitingFallbackMinutes: number;
  conversationState: string | null;
  waitingSince: string | null;
  prompt: string;
  waitingFallbackPrompt: string;
}): WidgetLead {
  const [decided, setDecided] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [currentConversationId, setCurrentConversationId] =
    useState(conversationId);
  const [waitedEnough, setWaitedEnough] = useState(false);

  // Re-evaluate the waiting fallback periodically without manual refresh.
  useEffect(() => {
    if (
      !waitingFallbackEnabled ||
      conversationState !== "waiting" ||
      !waitingSince
    )
      return;
    const deadline =
      new Date(waitingSince).getTime() + waitingFallbackMinutes * 60_000;
    const timer = window.setTimeout(
      () => setWaitedEnough(true),
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [
    waitingFallbackEnabled,
    conversationState,
    waitingSince,
    waitingFallbackMinutes,
  ]);

  if (currentConversationId !== conversationId) {
    setCurrentConversationId(conversationId);
    setDecided(false);
    setFormOpen(false);
    setSubmitted(false);
  }

  const storedDecision = conversationId
    ? hasLeadDecision(widgetId, conversationId)
    : false;
  const immediate = enabled && visitorMessageCount > 0;
  const fallback = waitedEnough;
  const offered =
    (immediate || fallback) &&
    active &&
    conversationId !== undefined &&
    !storedDecision &&
    !decided &&
    !formOpen &&
    !submitted;

  function markDone(returnFocus = false) {
    if (conversationId) rememberLeadDecision(widgetId, conversationId);
    setDecided(true);
    if (returnFocus) focusComposer();
  }

  return {
    offered,
    prompt: fallback && !immediate ? waitingFallbackPrompt : prompt,
    formOpen,
    submitted,
    triggerRef,
    accept() {
      setFormOpen(true);
    },
    decline() {
      markDone(true);
    },
    dismiss() {
      markDone();
    },
    closeForm() {
      setFormOpen(false);
      markDone(true);
    },
    complete() {
      setSubmitted(true);
      setFormOpen(false);
      markDone();
    },
  };
}

function useWidgetEffects({
  layoutState,
  position,
  host,
  sessionSucceeded,
  open,
  catchUp,
  launcherRef,
  wasOpenRef,
  setMobile,
}: {
  layoutState: EmbedLayoutState | null;
  position: WidgetAppearance["position"];
  host: string | null;
  sessionSucceeded: boolean;
  open: boolean;
  catchUp: () => void;
  launcherRef: { current: HTMLButtonElement | null };
  wasOpenRef: { current: boolean };
  setMobile: (mobile: boolean) => void;
}) {
  useEffect(() => {
    if (layoutState === null) return;
    postLayout({
      type: "systemcraft:layout",
      state: layoutState,
      position,
    });
  }, [layoutState, position]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== window.parent) return;
      if (!host || new URL(event.origin).hostname !== host) return;
      if (isEmbedViewportMessage(event.data)) setMobile(event.data.mobile);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [host, setMobile]);

  // TanStack Query refetches on visibility changes; clicking into the iframe
  // only fires `focus`.
  const catchUpRef = useRef(catchUp);
  useLayoutEffect(() => {
    catchUpRef.current = catchUp;
  });
  useEffect(() => {
    if (!sessionSucceeded) return;
    const onFocus = () => catchUpRef.current();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [sessionSucceeded]);

  useEffect(() => {
    if (wasOpenRef.current && !open) launcherRef.current?.focus();
    wasOpenRef.current = open;
  }, [open, launcherRef, wasOpenRef]);
}

type BookingControls = {
  offered: boolean;
  confirmation: { appointment: Appointment; token: string } | null;
  triggerRef: { current: HTMLButtonElement | null };
  panelOpen: boolean;
  api: WidgetBookingApi;
  onOpen: () => void;
  onClose: () => void;
  onBooked: (result: { appointment: Appointment; token?: string }) => void;
};

/**
 * Booking cards sit at the end of the conversation, on the agent's side; the
 * offer only shows while the agent is on and hasn't been booked. Returns a
 * literal `null` when neither card applies, so no empty wrapper is rendered.
 */
function bookingCards(booking: BookingControls): ReactNode {
  if (booking.offered && !booking.confirmation) {
    return (
      <WidgetBookingOffer
        triggerRef={booking.triggerRef}
        onOpen={booking.onOpen}
      />
    );
  }
  if (booking.confirmation) {
    return (
      <WidgetBookingConfirmation
        appointment={booking.confirmation.appointment}
        token={booking.confirmation.token}
      />
    );
  }
  return null;
}

type WidgetConversationProps = {
  appearance: WidgetAppearance;
  messages: readonly WidgetMessage[];
  conversation: WidgetThread["conversation"];
  threadLoaded: boolean;
  newConversation: boolean;
  pendingCount: number;
  member: WidgetMember | null;
  ownerTyping: boolean;
  agentWorking: boolean;
  notice: string | null;
  connection: string | null;
  loadFailed: boolean;
  onRetry: () => void;
  /** `config.features.agentHandoff`; gates the handoff affordance. */
  handoffEnabled: boolean;
  booking: BookingControls;
  lead: { card: ReactNode; formOpen: boolean; form: ReactNode };
  onClose: () => void;
  onSelectQuestion: (question: string) => void;
  onTalkToHuman: () => void;
  onSend: (body: string) => Promise<boolean>;
  onContactSubmit?: (input: ContactSubmit) => Promise<boolean>;
  contactConfirmation: string | null;
  onTyping: (typing: boolean) => void;
  fullScreen: boolean;
};

function WidgetConversation({ view }: { view: WidgetConversationProps }) {
  const {
    appearance,
    messages,
    conversation,
    threadLoaded,
    newConversation,
    pendingCount,
    member,
    ownerTyping,
    agentWorking,
    notice,
    connection,
    loadFailed,
    onRetry,
    handoffEnabled,
    booking,
    lead,
    onClose,
    onSelectQuestion,
    onTalkToHuman,
    onSend,
    onContactSubmit,
    contactConfirmation,
    onTyping,
    fullScreen,
  } = view;
  return (
    <WidgetWindow
      appearance={appearance}
      messages={messages}
      showGreeting={false}
      showSuggestedQuestions={
        appearance.agentEnabled && newConversation && pendingCount === 0
      }
      showTalkToHuman={
        handoffEnabled &&
        threadLoaded &&
        canRequestHuman(appearance.agentEnabled, conversation)
      }
      status={headerStatus(appearance.agentEnabled, conversation, member)}
      notice={notice}
      connection={connection}
      loadError={loadFailed ? { onRetry } : null}
      typing={resolveTyping({
        ownerTyping,
        member,
        agentWorking,
        agentName: appearance.agentName,
        agentAvatarUrl: appearance.agentAvatarUrl,
      })}
      afterMessages={
        <>
          {bookingCards(booking)}
          {lead.card}
        </>
      }
      overlay={
        booking.panelOpen ? (
          <WidgetBookingPanel
            api={booking.api}
            onClose={booking.onClose}
            onBooked={booking.onBooked}
          />
        ) : lead.formOpen ? (
          lead.form
        ) : null
      }
      autoFocus
      onClose={onClose}
      onSelectQuestion={onSelectQuestion}
      onTalkToHuman={onTalkToHuman}
      onSend={onSend}
      onContactSubmit={onContactSubmit}
      contactConfirmation={contactConfirmation}
      onTyping={newConversation ? undefined : onTyping}
      className={
        fullScreen
          ? "h-full w-full rounded-none shadow-none ring-0"
          : "min-h-0 w-full max-w-[400px] flex-1"
      }
    />
  );
}

type WidgetViewProps = WidgetConversationProps & {
  launcherRef: { current: HTMLButtonElement | null };
  unread: number;
  onToggleLauncher: () => void;
  open: boolean;
};

function WidgetView({
  launcherRef,
  unread,
  onToggleLauncher,
  open,
  fullScreen,
  onClose,
  ...conversation
}: WidgetViewProps) {
  return (
    <div
      style={widgetThemeStyle(conversation.appearance.color)}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className={cn(
        "flex h-full w-full flex-col justify-end",
        conversation.appearance.position === "bottom-right"
          ? "items-end"
          : "items-start",
        fullScreen ? null : "gap-3 p-4",
        open && !fullScreen && "pt-8",
      )}
    >
      {open ? (
        <WidgetConversation view={{ ...conversation, onClose, fullScreen }} />
      ) : null}
      {fullScreen ? null : (
        <WidgetLauncher
          ref={launcherRef}
          open={open}
          unread={unread}
          onToggle={onToggleLauncher}
        />
      )}
    </div>
  );
}

export function WidgetApp(props: WidgetAppProps) {
  const [queryClient] = useState(createVisitorQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <Widget {...props} />
    </QueryClientProvider>
  );
}

function useWidgetWindow() {
  const [open, setOpen] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  return { open, setOpen, launcherRef, wasOpen };
}

function useWidgetMobile() {
  const [mobile, setMobile] = useState(false);
  return { mobile, setMobile };
}

function useWidgetNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  return { notice, setNotice };
}

function useWidgetPendingMessages() {
  const [pending, setPending] = useState<readonly WidgetMessage[]>([]);
  const pendingId = useRef(0);
  return { pending, setPending, pendingId };
}

function useWidgetSeenReplies() {
  const [seenReplies, setSeenReplies] = useState<number | null>(null);
  return { seenReplies, setSeenReplies };
}

function Widget({
  config: initialConfig,
  agentAvatarUrl,
  host,
}: WidgetAppProps) {
  const t = useTranslations("widget");
  const queryClient = useQueryClient();
  const { widgetId } = initialConfig;
  const { open, setOpen, launcherRef, wasOpen } = useWidgetWindow();
  const { mobile, setMobile } = useWidgetMobile();
  const { notice, setNotice } = useWidgetNotice();
  const { pending, setPending, pendingId } = useWidgetPendingMessages();
  const { seenReplies, setSeenReplies } = useWidgetSeenReplies();

  const { session, config, thread, asVisitor, catchUp } = useWidgetSession({
    widgetId,
    host,
    initialConfig,
    open,
    queryClient,
  });

  const { threadLoaded, conversation, serverMessages } = threadParts(thread);
  const conversationId = conversation?.id;
  const contactMode =
    threadLoaded && showsContactForm(conversation) && !config.agentEnabled;
  // The booking flow: the server offers the card after a booking-shaped
  // visitor message, the panel completes a booking, and its confirmation
  // card lives here for the rest of the visit.
  const booking = useWidgetBooking(conversationId);
  const lead = useWidgetLeadCapture({
    widgetId,
    conversationId,
    enabled: config.leadCapture.enabled && !contactMode,
    active: conversation?.state !== "closed",
    visitorMessageCount: serverMessages.filter(
      (message) => message.author === "visitor",
    ).length,
    waitingFallbackEnabled:
      config.leadCapture.waitingFallback.enabled && !contactMode,
    waitingFallbackMinutes: config.leadCapture.waitingFallback.minutes,
    conversationState: conversation?.state ?? null,
    waitingSince:
      conversation?.state === "waiting" ? conversation.updatedAt : null,
    prompt: config.leadCapture.prompt,
    waitingFallbackPrompt: t("lead.waitingFallbackPrompt"),
  });

  async function getRealtimeToken() {
    return (
      await asVisitor(() =>
        visitorClient.widget.getRealtimeToken({ conversationId }),
      )
    ).token;
  }
  function handleVisitorMessage(message: VisitorMessage) {
    setPending((current) => dropOptimisticMessage(current, message));
  }

  const room = useVisitorRoom({
    conversationId,
    getToken: getRealtimeToken,
    onVisitorMessage: handleVisitorMessage,
    onBookingOffered: booking.offer,
    onOpen: catchUp,
  });
  const agentWorking = useAgentWorking(
    thread.data?.conversation ?? null,
    thread.data?.messages ?? [],
    room.agentPartial !== null,
  );

  const blocked = isWidgetBlocked({
    host,
    sessionError: session.error,
    threadError: thread.error,
  });
  // A mid-visit flag flip closes an open window; nothing can start or reopen
  // a chat while the inbox is off.
  useEffect(() => {
    if (open && !config.features.inbox) setOpen(false);
  }, [open, config.features.inbox, setOpen]);
  const layoutState = resolveLayoutState(
    blocked || !config.features.inbox,
    session.isSuccess,
    open,
  );

  useWidgetEffects({
    layoutState,
    position: config.position,
    host,
    sessionSucceeded: session.isSuccess,
    open,
    catchUp,
    launcherRef,
    wasOpenRef: wasOpen,
    setMobile,
  });

  // Replies already there when the widget loads, or seen while it's open,
  // don't count as new.
  const replies = thread.data ? countReplies(thread.data.messages) : null;
  const nextSeen = nextSeenReplies(replies, seenReplies, open);
  if (nextSeen !== seenReplies) setSeenReplies(nextSeen);

  const { send, requestHuman, submitLead } = createWidgetActions({
    queryClient,
    asVisitor,
    setNotice,
    setPending,
    pendingId,
    onVisitorMessageSaved: () => {
      if (lead.offered) lead.dismiss();
    },
    t,
  });

  const bookingApi = createBookingApi(asVisitor);

  function retryThread() {
    void thread.refetch();
  }
  function closeWidget() {
    setOpen(false);
  }
  function selectQuestion(question: string) {
    void send(question);
  }
  function talkToHuman() {
    void requestHuman();
  }
  function toggleLauncher() {
    setOpen(!open);
  }

  if (layoutHidden(layoutState)) return null;

  const newConversation = threadLoaded && startsNewConversation(conversation);
  const messages = buildWidgetMessages({
    serverMessages,
    partial: visiblePartial(
      room.agentPartial,
      conversation?.state,
      serverMessages,
    ),
    greeting: config.greeting,
    newConversation,
    pending,
  });
  const loadFailed = hasLoadFailed(thread);

  const contactConfirmation =
    contactMode && conversation !== null && conversation.contactName !== null
      ? t("contact.confirmation")
      : null;

  const appearance: WidgetAppearance = {
    agentEnabled: config.agentEnabled,
    agentName: config.agentName,
    agentAvatarUrl,
    color: config.color,
    position: config.position,
    greeting: config.greeting,
    suggestedQuestions: config.suggestedQuestions,
  };
  const fullScreen = open && mobile;
  const leadCard = lead.submitted ? (
    <WidgetLeadSubmitted />
  ) : lead.offered ? (
    <WidgetLeadCard
      prompt={lead.prompt}
      onAccept={lead.accept}
      onDecline={lead.decline}
      triggerRef={lead.triggerRef}
    />
  ) : null;
  const leadForm = lead.formOpen ? (
    <WidgetLeadForm
      labels={config.leadCapture.labels}
      onSubmit={async (payload) => {
        const saved = await submitLead(payload);
        if (saved) lead.complete();
        return saved;
      }}
      onCancel={lead.closeForm}
      autoFocus
    />
  ) : null;

  return (
    <WidgetView
      appearance={appearance}
      messages={messages}
      conversation={conversation}
      threadLoaded={threadLoaded}
      newConversation={newConversation}
      pendingCount={pending.length}
      member={lastMember(serverMessages)}
      ownerTyping={room.ownerTyping}
      agentWorking={agentWorking}
      onContactSubmit={
        contactMode
          ? (input: ContactSubmit) => send(input.body, undefined, input.contact)
          : undefined
      }
      contactConfirmation={contactConfirmation}
      notice={notice}
      connection={connectionCopy(room.status, t)}
      loadFailed={loadFailed}
      onRetry={retryThread}
      handoffEnabled={config.features.agentHandoff}
      booking={{
        offered: booking.offered,
        confirmation: booking.confirmation,
        triggerRef: booking.triggerRef,
        panelOpen: booking.panelOpen,
        api: bookingApi,
        onOpen: booking.openPanel,
        onClose: booking.closePanel,
        onBooked: booking.complete,
      }}
      lead={{ card: leadCard, formOpen: lead.formOpen, form: leadForm }}
      onClose={closeWidget}
      onSelectQuestion={selectQuestion}
      onTalkToHuman={talkToHuman}
      onSend={send}
      onTyping={room.setTyping}
      launcherRef={launcherRef}
      unread={unreadCount(open, replies, seenReplies)}
      onToggleLauncher={toggleLauncher}
      open={open}
      fullScreen={fullScreen}
    />
  );
}
