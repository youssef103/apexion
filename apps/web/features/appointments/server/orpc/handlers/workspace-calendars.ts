import "server-only";
import { createHash } from "node:crypto";
import {
  addWorkspaceCalendar,
  countUpcomingAppointmentsOnCalendars,
  deleteProviderConnection,
  ensureDefaultWorkspaceCalendar,
  getCalendarConnectionMeta,
  listProviderConnections,
  listWorkspaceCalendars,
  removeWorkspaceCalendar,
  upsertProviderConnection,
  setDefaultWorkspaceCalendar,
  updateWorkspaceCalendar,
  type WorkspaceCalendarRecord,
  getMailbox,
} from "@systemcraft/db";
import {
  CalendarCannotBookError,
  CalendarHasAppointmentsError,
  CalendarConnectionFailedError,
  parseCalendarBookingSettings,
  CalendarNotConnectedError,
  WORKSPACE_CALENDAR_COLORS,
  WORKSPACE_CALENDAR_MAX,
  WorkspaceCalendarNotFoundError,
  calendarProviderFeatures,
  type AvailableCalendar,
  type WorkspaceCalendar,
} from "@systemcraft/shared";
import {
  GOOGLE_CALENDAR_ID,
  GoogleCalendarConnectionInvalidError,
  googleCalendarAccessTokenForWorkspace,
} from "@/lib/google-calendar/connection";
import {
  GoogleCalendarApiError,
  listGoogleCalendars,
} from "@/lib/google-calendar/client";
import { requireConnection } from "@/lib/calendar-providers/access";
import {
  ProviderCredentialsInvalidError,
  icloudCredentialsSchema,
  openCredentials,
  sealCredentials,
} from "@/lib/calendar-providers/credentials";
import {
  IcloudAuthError,
  discoverIcloudHome,
  listIcloudCalendars,
} from "@/lib/calendar-providers/icloud";
import {
  IcsFeedError,
  inspectIcsFeed,
} from "@/lib/calendar-providers/ics-feed";
import {
  normalizeFeedUrl,
  PublicFetchError,
} from "@/lib/net/public-text-fetch";
import {
  GraphAuthError,
  listGraphCalendars,
} from "@/lib/microsoft-calendar/graph";
import { microsoftAccessToken } from "@/lib/calendar-providers/access";
import { microsoftCalendarOAuthConfigured } from "@/lib/microsoft-calendar/oauth";
import { CalendarProviderError } from "@/platform/calendar/provider";
import { assertFeature, assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

function toCalendar(record: WorkspaceCalendarRecord): WorkspaceCalendar {
  return {
    id: record.id,
    provider: record.provider,
    externalId: record.externalId,
    name: record.name,
    color: record.color,
    timezone: record.timezone,
    readOnly: record.readOnly,
    showInSchedule: record.showInSchedule,
    blocksBusy: record.blocksBusy,
    bookingSettings: parseCalendarBookingSettings(record.bookingSettings),
    connectionId: record.connectionId,
    mailboxId: record.mailboxId,
    isDefault: record.isDefault,
  };
}

function colorFor(index: number): string {
  return WORKSPACE_CALENDAR_COLORS[index % WORKSPACE_CALENDAR_COLORS.length]!;
}

/**
 * Workspaces that connected Google before several calendars were supported
 * have no rows yet: the connected calendar becomes the first row and the
 * default, which is where their bookings already go.
 */
async function calendarsWithSeed(
  workspaceId: string,
): Promise<WorkspaceCalendarRecord[]> {
  const existing = await listWorkspaceCalendars(workspaceId);
  if (existing.length > 0) return existing;
  const connection = await getCalendarConnectionMeta(workspaceId);
  if (!connection) return existing;
  await addWorkspaceCalendar(workspaceId, {
    provider: "google",
    externalId: connection.calendarId || GOOGLE_CALENDAR_ID,
    name: connection.calendarSummary ?? "Primary calendar",
    color: colorFor(0),
    timezone: connection.calendarTimezone,
    readOnly: false,
    showInSchedule: true,
    blocksBusy: true,
  });
  return listWorkspaceCalendars(workspaceId);
}

async function accessToken(workspaceId: string): Promise<string> {
  try {
    return await googleCalendarAccessTokenForWorkspace(workspaceId);
  } catch (error) {
    if (error instanceof GoogleCalendarConnectionInvalidError) {
      throw new CalendarNotConnectedError();
    }
    throw error;
  }
}

export const list = ownerProcedure.workspaceCalendars.list.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return (await calendarsWithSeed(context.workspaceId)).map(toCalendar);
  },
);

type Offered = {
  externalId: string;
  name: string;
  timezone: string | null;
  readOnly: boolean;
};

/**
 * What an account offers. Ids from the client are never trusted on their
 * own: the account is asked every time, and a connection that is no longer
 * valid reads as "not connected".
 */
async function offeredCalendars(
  workspaceId: string,
  provider: WorkspaceCalendar["provider"],
  connectionId: string | undefined,
): Promise<Offered[]> {
  if (provider === "google") {
    const token = await accessToken(workspaceId);
    try {
      return (await listGoogleCalendars({ accessToken: token })).map(
        (entry) => ({
          externalId: entry.id,
          name: entry.name,
          timezone: entry.timeZone,
          readOnly: entry.readOnly,
        }),
      );
    } catch (error) {
      // A connection made before the calendar-list scope was requested.
      if (error instanceof GoogleCalendarApiError && error.status === 403) {
        throw new CalendarNotConnectedError();
      }
      throw error;
    }
  }
  if (!connectionId) throw new CalendarNotConnectedError();
  try {
    const record = await requireConnection(workspaceId, connectionId);
    if (record.provider !== provider)
      throw new WorkspaceCalendarNotFoundError();
    if (provider === "microsoft") {
      const token = await microsoftAccessToken(workspaceId, connectionId);
      return (await listGraphCalendars(token)).map((entry) => ({
        externalId: entry.id,
        name: entry.name,
        timezone: null,
        readOnly: entry.readOnly,
      }));
    }
    if (provider === "icloud") {
      const account = openCredentials(record, icloudCredentialsSchema);
      return (await listIcloudCalendars(account, account.homeUrl)).map(
        (entry) => ({
          externalId: entry.url,
          name: entry.name,
          timezone: null,
          readOnly: entry.readOnly,
        }),
      );
    }
    // A calendar link is one calendar, added when it is connected.
    return [];
  } catch (error) {
    if (
      error instanceof ProviderCredentialsInvalidError ||
      error instanceof GraphAuthError ||
      error instanceof IcloudAuthError
    ) {
      throw new CalendarNotConnectedError();
    }
    throw error;
  }
}

export const discover = ownerProcedure.workspaceCalendars.discover.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const provider = input.provider ?? "google";
    assertLocationFeature(
      context.workspaceFeatures,
      calendarProviderFeatures[provider],
    );
    const added = new Set(
      (await calendarsWithSeed(context.workspaceId)).map(
        (calendar) => calendar.externalId,
      ),
    );
    const entries = await offeredCalendars(
      context.workspaceId,
      provider,
      input.connectionId,
    );
    return entries.map((entry): AvailableCalendar => ({
      provider,
      connectionId: provider === "google" ? null : (input.connectionId ?? null),
      ...entry,
      added: added.has(entry.externalId),
    }));
  },
);

export const add = ownerProcedure.workspaceCalendars.add.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    assertLocationFeature(
      context.workspaceFeatures,
      calendarProviderFeatures[input.provider],
    );
    const { workspaceId } = context;
    const existing = await calendarsWithSeed(workspaceId);
    const offered = new Map(
      (
        await offeredCalendars(workspaceId, input.provider, input.connectionId)
      ).map((entry) => [entry.externalId, entry]),
    );
    let count = existing.length;
    let defaultId: string | null = null;
    for (const { externalId } of input.calendars) {
      const entry = offered.get(externalId);
      if (!entry || count >= WORKSPACE_CALENDAR_MAX) continue;
      const created = await addWorkspaceCalendar(workspaceId, {
        provider: input.provider,
        connectionId:
          input.provider === "google" ? null : (input.connectionId ?? null),
        externalId,
        name: entry.name,
        color: colorFor(count),
        timezone: entry.timezone,
        readOnly: entry.readOnly,
        showInSchedule: input.showInSchedule,
        blocksBusy: input.blocksBusy,
      });
      if (!created) continue;
      count += 1;
      // Read-only calendars can't hold events, so they can't take bookings.
      if (input.makeDefault && !entry.readOnly) defaultId = created.id;
    }
    if (defaultId) await setDefaultWorkspaceCalendar(workspaceId, defaultId);
    return (await listWorkspaceCalendars(workspaceId)).map(toCalendar);
  },
);

function toConnection(record: {
  id: string;
  provider: "microsoft" | "icloud" | "ics";
  label: string;
  needsReconnect: boolean;
  connectedAt: string;
}) {
  return {
    id: record.id,
    provider: record.provider,
    label: record.label,
    needsReconnect: record.needsReconnect,
    connectedAt: record.connectedAt,
  };
}

export const connections =
  ownerProcedure.workspaceCalendars.connections.handler(async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return {
      microsoftConfigured: microsoftCalendarOAuthConfigured(),
      items: (await listProviderConnections(context.workspaceId)).map(
        toConnection,
      ),
    };
  });

export const connectIcs = ownerProcedure.workspaceCalendars.connectIcs.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    assertLocationFeature(context.workspaceFeatures, "calendarIcs");
    const { workspaceId } = context;
    let url: string;
    let feedName: string | null;
    try {
      url = normalizeFeedUrl(input.url).toString();
      feedName = (await inspectIcsFeed(url)).name;
    } catch (error) {
      if (error instanceof PublicFetchError || error instanceof IcsFeedError) {
        throw new CalendarConnectionFailedError({
          data: {
            reason:
              error instanceof PublicFetchError &&
              error.reason === "unreachable"
                ? "link_unreachable"
                : error instanceof IcsFeedError
                  ? "link_unreachable"
                  : "link_invalid",
          },
        });
      }
      throw error;
    }
    const name = input.name ?? feedName ?? new URL(url).hostname;
    const existing = await calendarsWithSeed(workspaceId);
    if (existing.length >= WORKSPACE_CALENDAR_MAX) {
      throw new CalendarConnectionFailedError({
        data: { reason: "link_invalid" },
      });
    }
    // The link is the account: the same address connects only once.
    const record = await upsertProviderConnection(workspaceId, {
      provider: "ics",
      // The link can be a bearer secret, so only its hash is stored in the clear.
      accountKey: createHash("sha256").update(url).digest("hex"),
      label: name,
      ...sealCredentials({ url }),
    });
    const already = existing.find(
      (calendar) => calendar.connectionId === record.id,
    );
    if (!already && existing.length < WORKSPACE_CALENDAR_MAX) {
      await addWorkspaceCalendar(workspaceId, {
        provider: "ics",
        connectionId: record.id,
        externalId: record.id,
        name,
        color: colorFor(existing.length),
        timezone: null,
        readOnly: true,
        showInSchedule: false,
        blocksBusy: true,
      });
    }
    return toConnection(record as Parameters<typeof toConnection>[0]);
  },
);

export const connectIcloud =
  ownerProcedure.workspaceCalendars.connectIcloud.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      assertLocationFeature(context.workspaceFeatures, "calendarIcloud");
      const account = {
        appleId: input.appleId.trim().toLowerCase(),
        appPassword: input.appPassword.replace(/\s/g, ""),
      };
      let homeUrl: string;
      try {
        homeUrl = await discoverIcloudHome(account);
      } catch (error) {
        if (error instanceof IcloudAuthError) {
          throw new CalendarConnectionFailedError({
            data: { reason: "apple_rejected" },
          });
        }
        if (error instanceof CalendarProviderError) {
          throw new CalendarConnectionFailedError({
            data: { reason: "apple_unreachable" },
          });
        }
        throw error;
      }
      const record = await upsertProviderConnection(context.workspaceId, {
        provider: "icloud",
        accountKey: account.appleId,
        label: account.appleId,
        ...sealCredentials({ ...account, homeUrl }),
      });
      return toConnection(record as Parameters<typeof toConnection>[0]);
    },
  );

export const disconnectConnection =
  ownerProcedure.workspaceCalendars.disconnectConnection.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      await assertNoUpcomingAppointments(
        context.workspaceId,
        (await listWorkspaceCalendars(context.workspaceId))
          .filter((calendar) => calendar.connectionId === input.connectionId)
          .map((calendar) => calendar.externalId),
      );
      // The connection's calendars go with it (the rows cascade).
      if (
        !(await deleteProviderConnection(
          context.workspaceId,
          input.connectionId,
        ))
      ) {
        throw new WorkspaceCalendarNotFoundError();
      }
      await ensureDefaultWorkspaceCalendar(context.workspaceId);
      return { ok: true as const };
    },
  );

export const update = ownerProcedure.workspaceCalendars.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const { workspaceId } = context;
    const { calendarId, isDefault, ...patch } = input;
    if (patch.mailboxId && !(await getMailbox(workspaceId, patch.mailboxId))) {
      throw new WorkspaceCalendarNotFoundError({
        message: "This mailbox isn't in your workspace.",
      });
    }
    if (isDefault) {
      const target = (await listWorkspaceCalendars(workspaceId)).find(
        (calendar) => calendar.id === calendarId,
      );
      if (!target) throw new WorkspaceCalendarNotFoundError();
      if (target.readOnly) throw new CalendarCannotBookError();
    }
    const changed =
      Object.keys(patch).length > 0
        ? await updateWorkspaceCalendar(workspaceId, calendarId, patch)
        : ((await listWorkspaceCalendars(workspaceId)).find(
            (calendar) => calendar.id === calendarId,
          ) ?? null);
    if (!changed) throw new WorkspaceCalendarNotFoundError();
    if (isDefault && changed.readOnly) throw new CalendarCannotBookError();
    if (
      isDefault &&
      !(await setDefaultWorkspaceCalendar(workspaceId, calendarId))
    ) {
      throw new WorkspaceCalendarNotFoundError();
    }
    const fresh = (await listWorkspaceCalendars(workspaceId)).find(
      (calendar) => calendar.id === calendarId,
    );
    if (!fresh) throw new WorkspaceCalendarNotFoundError();
    return toCalendar(fresh);
  },
);

/** Their events live on the provider calendar, so it can't be dropped first. */
async function assertNoUpcomingAppointments(
  workspaceId: string,
  externalIds: string[],
): Promise<void> {
  const count = await countUpcomingAppointmentsOnCalendars(
    workspaceId,
    externalIds,
  );
  if (count > 0) throw new CalendarHasAppointmentsError({ data: { count } });
}

export const remove = ownerProcedure.workspaceCalendars.remove.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    await assertNoUpcomingAppointments(
      context.workspaceId,
      (await listWorkspaceCalendars(context.workspaceId))
        .filter((calendar) => calendar.id === input.calendarId)
        .map((calendar) => calendar.externalId),
    );
    if (
      !(await removeWorkspaceCalendar(context.workspaceId, input.calendarId))
    ) {
      throw new WorkspaceCalendarNotFoundError();
    }
    return { ok: true as const };
  },
);
