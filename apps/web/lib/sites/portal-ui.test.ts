import assert from "node:assert/strict";
import test from "node:test";
import {
  PORTAL_MAX_UPLOAD_BYTES,
  checkPortalUpload,
  formatFileSize,
  isPortalSessionError,
  parsePortalExpiredReason,
  portalInviteStatus,
  portalLanguage,
  safeBrandColor,
  splitAppointments,
} from "./portal-ui";

test("checkPortalUpload accepts supported files and infers a missing type", () => {
  assert.deepEqual(
    checkPortalUpload({ name: "brief.PDF", type: "application/pdf", size: 10 }),
    { ok: true, mime: "application/pdf" },
  );
  assert.deepEqual(
    checkPortalUpload({ name: "notes.md", type: "", size: 10 }),
    {
      ok: true,
      mime: "text/markdown",
    },
  );
});

test("checkPortalUpload rejects what the API would refuse", () => {
  assert.deepEqual(
    checkPortalUpload({ name: "a.zip", type: "application/zip", size: 10 }),
    { ok: false, reason: "type" },
  );
  // A mismatched extension and type must not be relabelled as a PDF.
  assert.deepEqual(
    checkPortalUpload({ name: "a.exe", type: "application/pdf", size: 10 }),
    { ok: false, reason: "type" },
  );
  assert.deepEqual(
    checkPortalUpload({ name: "a.pdf", type: "application/pdf", size: 0 }),
    { ok: false, reason: "empty" },
  );
  assert.deepEqual(
    checkPortalUpload({
      name: "a.pdf",
      type: "application/pdf",
      size: PORTAL_MAX_UPLOAD_BYTES + 1,
    }),
    { ok: false, reason: "size" },
  );
});

test("formatFileSize uses readable units", () => {
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(1500), "2 KB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5.0 MB");
});

test("portalInviteStatus tells revoked, opened and never-opened apart", () => {
  assert.equal(
    portalInviteStatus({ revokedAt: "x", lastUsedAt: "y" }),
    "revoked",
  );
  assert.equal(
    portalInviteStatus({ revokedAt: null, lastUsedAt: "y" }),
    "active",
  );
  assert.equal(
    portalInviteStatus({ revokedAt: null, lastUsedAt: null }),
    "pending",
  );
});

test("safeBrandColor only lets hex colours through", () => {
  assert.equal(safeBrandColor("#1a2B3c"), "#1a2B3c");
  assert.equal(safeBrandColor("#fff"), "#fff");
  assert.equal(safeBrandColor("red; background:url(//evil)"), null);
  assert.equal(safeBrandColor("var(--x)"), null);
  assert.equal(safeBrandColor(undefined), null);
});

test("portalLanguage maps stored values onto shipped locales", () => {
  assert.equal(portalLanguage("ar"), "ar");
  assert.equal(portalLanguage("EN-us"), "en");
  assert.equal(portalLanguage("fr"), null);
  assert.equal(portalLanguage(""), null);
});

test("parsePortalExpiredReason whitelists the query value", () => {
  assert.equal(parsePortalExpiredReason("signedOut"), "signedOut");
  assert.equal(parsePortalExpiredReason(["unavailable"]), "unavailable");
  assert.equal(parsePortalExpiredReason("claimFailed"), "claimFailed");
  assert.equal(parsePortalExpiredReason("<script>"), "expired");
  assert.equal(parsePortalExpiredReason(undefined), "expired");
});

test("isPortalSessionError separates auth failures from outages", () => {
  assert.equal(isPortalSessionError({ code: "PORTAL_SESSION_INVALID" }), true);
  assert.equal(isPortalSessionError({ status: 401 }), true);
  assert.equal(isPortalSessionError({ code: "INTERNAL_SERVER_ERROR" }), false);
  assert.equal(isPortalSessionError(new Error("fetch failed")), false);
  assert.equal(isPortalSessionError(null), false);
});

test("splitAppointments separates upcoming from past and cancelled", () => {
  const now = Date.parse("2026-03-10T12:00:00Z");
  const make = (
    id: string,
    start: string,
    end: string,
    status = "confirmed",
  ) => ({
    id,
    startAt: start,
    endAt: end,
    status,
  });
  const { upcoming, past } = splitAppointments(
    [
      make("later", "2026-03-20T10:00:00Z", "2026-03-20T11:00:00Z"),
      make("old", "2026-03-01T10:00:00Z", "2026-03-01T11:00:00Z"),
      make("soon", "2026-03-11T10:00:00Z", "2026-03-11T11:00:00Z"),
      make(
        "cancelled",
        "2026-03-12T10:00:00Z",
        "2026-03-12T11:00:00Z",
        "cancelled",
      ),
      make("running", "2026-03-10T11:30:00Z", "2026-03-10T12:30:00Z"),
    ],
    now,
  );
  assert.deepEqual(
    upcoming.map((item) => item.id),
    ["running", "soon", "later"],
  );
  assert.deepEqual(
    past.map((item) => item.id),
    ["cancelled", "old"],
  );
});
