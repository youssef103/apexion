/**
 * Pure client-portal helpers shared by the owner panel and the visitor pages.
 * No server-only imports: this runs in the browser too.
 */

export const PORTAL_MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
};

const ALLOWED_MIMES = new Set(Object.values(MIME_BY_EXTENSION));

/** Value for the file input's `accept` attribute. */
export const PORTAL_UPLOAD_ACCEPT = Object.keys(MIME_BY_EXTENSION)
  .map((extension) => `.${extension}`)
  .join(",");

export type PortalUploadCheck =
  { ok: true; mime: string } | { ok: false; reason: "type" | "size" | "empty" };

/**
 * Check a picked file against what the upload API accepts. Browsers often
 * report an empty type for `.md`, so fall back to the extension. An
 * unsupported type used to be sent as a PDF, which the API then accepted.
 */
export function checkPortalUpload(file: {
  name: string;
  type: string;
  size: number;
}): PortalUploadCheck {
  if (file.size <= 0) return { ok: false, reason: "empty" };
  if (file.size > PORTAL_MAX_UPLOAD_BYTES) return { ok: false, reason: "size" };
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const byExtension = MIME_BY_EXTENSION[extension];
  const declared = file.type.toLowerCase();
  if (ALLOWED_MIMES.has(declared) && declared === byExtension) {
    return { ok: true, mime: declared };
  }
  if (
    byExtension &&
    (declared === "" || declared === "application/octet-stream")
  ) {
    return { ok: true, mime: byExtension };
  }
  return { ok: false, reason: "type" };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type PortalInviteStatus = "revoked" | "active" | "pending";

/** `pending` links were created but never opened by the client. */
export function portalInviteStatus(invite: {
  revokedAt: string | null;
  lastUsedAt: string | null;
}): PortalInviteStatus {
  if (invite.revokedAt) return "revoked";
  return invite.lastUsedAt ? "active" : "pending";
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Only a hex colour may reach a style attribute; the API stores any string. */
export function safeBrandColor(
  value: string | undefined | null,
): string | null {
  const trimmed = value?.trim() ?? "";
  return HEX_COLOR.test(trimmed) ? trimmed : null;
}

export const PORTAL_LANGUAGES = ["en", "ar"] as const;
export type PortalLanguage = (typeof PORTAL_LANGUAGES)[number];

/** The portal's stored language when it is one we ship, else null. */
export function portalLanguage(
  value: string | undefined | null,
): PortalLanguage | null {
  const normalized = value?.trim().toLowerCase().split("-")[0] ?? "";
  return (PORTAL_LANGUAGES as readonly string[]).includes(normalized)
    ? (normalized as PortalLanguage)
    : null;
}

export type PortalExpiredReason =
  | "expired"
  | "signedOut"
  | "unavailable"
  | "claimFailed";

/** Whitelist the `reason` query value shown on the expired page. */
export function parsePortalExpiredReason(
  value: string | string[] | undefined,
): PortalExpiredReason {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "signedOut" ||
    first === "unavailable" ||
    first === "claimFailed"
    ? first
    : "expired";
}

/** Whether an oRPC error means the portal session or invite is no longer valid. */
export function isPortalSessionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, status } = error as { code?: unknown; status?: unknown };
  return (
    code === "UNAUTHORIZED" ||
    code === "FORBIDDEN" ||
    code === "PORTAL_SESSION_INVALID" ||
    code === "PORTAL_TOKEN_INVALID" ||
    code === "FEATURE_DISABLED" ||
    status === 401 ||
    status === 403
  );
}

type AppointmentLike = { startAt: string; endAt: string; status: string };

/**
 * Upcoming appointments soonest first, then everything else (past or
 * cancelled) most recent first. The API returns newest first, mixing both.
 */
export function splitAppointments<T extends AppointmentLike>(
  items: readonly T[],
  now: number,
): { upcoming: T[]; past: T[] } {
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const item of items) {
    const end = Date.parse(item.endAt);
    const live =
      item.status !== "cancelled" && Number.isFinite(end) && end >= now;
    (live ? upcoming : past).push(item);
  }
  const start = (item: T) => Date.parse(item.startAt) || 0;
  upcoming.sort((a, b) => start(a) - start(b));
  past.sort((a, b) => start(b) - start(a));
  return { upcoming, past };
}
