import { Temporal } from "temporal-polyfill";
import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  createPortalFile,
  createPortalInvite,
  createPortalSession,
  deletePortalFile,
  findPortalInviteById,
  findPortalInviteByTokenHash,
  getPortalFileById,
  getSiteObject,
  listPortalAppointments,
  listPortalFiles,
  listPortalInvites,
  revokePortalInvite,
  revokePortalSessionsForInvite,
  updateSiteObject,
  type SiteObjectRecord,
} from "@systemcraft/db";
import {
  PortalTokenInvalidError,
  SiteNotFoundError,
  type PortalFileMime,
  siteDocumentSchema,
} from "@systemcraft/shared";
import { ownerProcedure, base, portalProcedure } from "../procedures";
import { assertFeature } from "../feature-guard";
import {
  deletePortalUploadQuietly,
  isPortalFileKey,
  portalFileKey,
  presignPortalDownload,
  presignPortalUpload,
} from "@/platform/storage/portal-files";
import {
  hashPortalSessionValue,
  portalSessionCookieValue,
} from "@/lib/sites/portal-session";

const PORTAL_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function loadPortalObject(
  workspaceId: string,
  features: Parameters<typeof assertFeature>[0],
  objectId: string,
): Promise<SiteObjectRecord> {
  const object = await getSiteObject(workspaceId, objectId);
  if (!object || object.kind !== "clientPortal") throw new SiteNotFoundError();
  assertFeature(features, "clientPortal");
  return object;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function toPortalFile(record: {
  id: string;
  name: string;
  size: number;
  mime: string;
  storageKey: string;
  createdAt: string;
}) {
  return {
    id: record.id,
    name: record.name,
    size: record.size,
    mime: record.mime as PortalFileMime,
    createdAt: record.createdAt,
    downloadUrl: await presignPortalDownload(record.storageKey),
  };
}

// ---------------------------------------------------------------------------
// Owner procedures

export const invites = ownerProcedure.portal.invites.handler(
  async ({ context, input }) => {
    await loadPortalObject(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    const rows = await listPortalInvites(context.workspaceId, input.id);
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      email: row.email,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt,
      lastUsedAt: row.lastUsedAt,
    }));
  },
);

export const createInvite = ownerProcedure.portal.createInvite.handler(
  async ({ context, input }) => {
    const object = await loadPortalObject(
      context.workspaceId,
      context.workspaceFeatures,
      input.objectId,
    );
    const token = randomBytes(32).toString("base64url");
    const invite = await createPortalInvite({
      workspaceId: context.workspaceId,
      objectId: object.id,
      label: input.label,
      email: input.email,
      tokenHash: hash(token),
    });
    return {
      id: invite.id,
      label: invite.label,
      email: invite.email,
      createdAt: invite.createdAt,
      revokedAt: invite.revokedAt,
      lastUsedAt: invite.lastUsedAt,
      url: `/portal/claim?token=${encodeURIComponent(token)}`,
    };
  },
);

export const revokeInvite = ownerProcedure.portal.revokeInvite.handler(
  async ({ context, input }) => {
    const invite = await findPortalInviteById(context.workspaceId, input.id);
    if (!invite) {
      throw new SiteNotFoundError();
    }
    assertFeature(context.workspaceFeatures, "clientPortal");
    await revokePortalInvite(context.workspaceId, invite.id);
    await revokePortalSessionsForInvite(context.workspaceId, invite.id);
    return { ok: true as const };
  },
);

export const files = ownerProcedure.portal.files.handler(
  async ({ context, input }) => {
    await loadPortalObject(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    const rows = await listPortalFiles(context.workspaceId, input.id);
    return Promise.all(rows.map(toPortalFile));
  },
);

export const createFileUpload = ownerProcedure.portal.createFileUpload.handler(
  async ({ context, input }) => {
    await loadPortalObject(
      context.workspaceId,
      context.workspaceFeatures,
      input.objectId,
    );
    const key = portalFileKey(context.workspaceId, input.name);
    const upload = await presignPortalUpload(key, input.mime, input.size);
    return { key, uploadUrl: upload.uploadUrl, headers: upload.headers };
  },
);

export const confirmFileUpload =
  ownerProcedure.portal.confirmFileUpload.handler(
    async ({ context, input }) => {
      await loadPortalObject(
        context.workspaceId,
        context.workspaceFeatures,
        input.objectId,
      );
      if (!isPortalFileKey(context.workspaceId, input.key)) {
        throw new SiteNotFoundError();
      }
      const record = await createPortalFile({
        workspaceId: context.workspaceId,
        objectId: input.objectId,
        name: input.name,
        storageKey: input.key,
        mime: input.mime,
        size: input.size,
      });
      return toPortalFile(record);
    },
  );

export const deleteFile = ownerProcedure.portal.deleteFile.handler(
  async ({ context, input }) => {
    const record = await getPortalFileById(context.workspaceId, input.id);
    if (!record) throw new SiteNotFoundError();
    await loadPortalObject(
      context.workspaceId,
      context.workspaceFeatures,
      record.objectId,
    );
    await deletePortalFile(context.workspaceId, record.id);
    await deletePortalUploadQuietly(record.storageKey);
    return { ok: true as const };
  },
);

export const updateSettings = ownerProcedure.portal.updateSettings.handler(
  async ({ context, input }) => {
    const object = await loadPortalObject(
      context.workspaceId,
      context.workspaceFeatures,
      input.objectId,
    );
    const parsed = siteDocumentSchema.safeParse(object.document);
    if (!parsed.success || parsed.data.kind !== "clientPortal") {
      throw new SiteNotFoundError();
    }
    const updated = await updateSiteObject(
      context.workspaceId,
      object.id,
      object.revision,
      {
        bumpVersion: true,
        document: {
          ...parsed.data,
          branding: input.branding,
          language: input.language,
          chatWidget: input.showChatWidget,
        },
      },
    );
    if (!updated) throw new SiteNotFoundError();
    return { ok: true as const };
  },
);

// ---------------------------------------------------------------------------
// Public claim

export const claim = base.portal.claim.handler(async ({ input }) => {
  const invite = await findPortalInviteByTokenHash(hash(input.token));
  if (!invite || invite.revokedAt) throw new PortalTokenInvalidError();
  const secret = randomBytes(32).toString("base64url");
  const sessionId = randomUUID();
  await createPortalSession({
    id: sessionId,
    workspaceId: invite.workspaceId,
    inviteId: invite.id,
    tokenHash: hashPortalSessionValue(
      portalSessionCookieValue(sessionId, secret),
    ),
    expiresAt: Temporal.Instant.fromEpochMilliseconds(
      Date.now() + PORTAL_SESSION_TTL_MS,
    ),
  });
  return {
    sessionToken: portalSessionCookieValue(sessionId, secret),
    workspaceId: invite.workspaceId,
    objectId: invite.objectId,
  };
});

// ---------------------------------------------------------------------------
// Client session procedures

function sessionContext(context: {
  portalSession: {
    session: { workspaceId: string; inviteId: string };
    invite: {
      objectId: string;
      label: string;
      email: string;
      branding?: unknown;
    };
  };
}) {
  const { session, invite } = context.portalSession;
  return {
    workspaceId: session.workspaceId,
    objectId: invite.objectId,
    invite,
  };
}

async function currentSession(
  workspaceId: string,
  objectId: string,
  invite: {
    label: string;
    email: string;
  },
) {
  const object = await getSiteObject(workspaceId, objectId);
  const parsed = object ? siteDocumentSchema.safeParse(object.document) : null;
  const doc =
    parsed?.success && parsed.data.kind === "clientPortal" ? parsed.data : null;
  return {
    workspaceId,
    objectId,
    inviteLabel: invite.label,
    email: invite.email,
    branding: (doc?.branding ?? {}) as Record<string, string>,
    language: doc?.language ?? "en",
    showChatWidget: doc?.chatWidget ?? true,
  };
}

export const me = portalProcedure.portal.me.handler(async ({ context }) => {
  const { workspaceId, objectId, invite } = sessionContext(context);
  return currentSession(workspaceId, objectId, invite);
});

export const overview = portalProcedure.portal.overview.handler(
  async ({ context }) => {
    const { workspaceId, objectId, invite } = sessionContext(context);
    const [session, rows, appointments, invites] = await Promise.all([
      currentSession(workspaceId, objectId, invite),
      listPortalFiles(workspaceId, objectId),
      listPortalAppointments(workspaceId, invite.email),
      listPortalInvites(workspaceId, objectId),
    ]);
    return {
      session,
      files: await Promise.all(rows.map(toPortalFile)),
      appointments: appointments.map((appointment) => ({
        id: appointment.id,
        title: appointment.title,
        startAt: appointment.startAt,
        endAt: appointment.endAt,
        status: appointment.status,
        meetLink: appointment.meetLink,
      })),
      inviteCount: invites.length,
    };
  },
);

export const clientFiles = portalProcedure.portal.clientFiles.handler(
  async ({ context }) => {
    const { workspaceId, objectId } = sessionContext(context);
    const rows = await listPortalFiles(workspaceId, objectId);
    return Promise.all(rows.map(toPortalFile));
  },
);

export const clientAppointments =
  portalProcedure.portal.clientAppointments.handler(async ({ context }) => {
    const { workspaceId, invite } = sessionContext(context);
    const rows = await listPortalAppointments(workspaceId, invite.email);
    return rows;
  });
