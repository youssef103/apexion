import {
  decodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
  resolveMergeTokens,
  resolveMergeTokensInHtml,
  type MergeContext,
} from "@systemcraft/shared";
import {
  buildEmailPreviewDocument,
  EMAIL_PREVIEW_HEADER_CSP,
} from "./email-preview-document";

/** The slice of a stored email template the preview reads. */
export type EmailPreviewTemplate = {
  id: string;
  workspaceId: string;
  name: string;
  subject: string;
  html: string;
};

export type EmailPreviewChrome = {
  title: string;
  label: string;
  note: string;
  dir: "ltr" | "rtl";
};

export type EmailPreviewDeps = {
  /** The signed-in, email-verified user, or null. */
  getSessionUser(): Promise<{ id: string } | null>;
  /** The workspace the caller acts in: tenant session first, else membership. */
  resolveWorkspaceId(headers: Headers, userId: string): Promise<string | null>;
  /** Feature flags of the workspace, keyed by flag name. */
  getFeatures(workspaceId: string): Promise<Readonly<Record<string, unknown>>>;
  rateLimitedMessage(): Promise<string>;
  checkRateLimit(input: { workspaceId: string }): Promise<{
    allowed: boolean;
    retryAfterMs: number;
  }>;
  /** Must filter by workspace: another workspace's id yields null. */
  getTemplate(
    workspaceId: string,
    id: string,
  ): Promise<EmailPreviewTemplate | null>;
  /**
   * Merge data for the workspace. A contact id outside the workspace must fall
   * back to the generic sample contact.
   */
  loadMergeContext(input: {
    workspaceId: string;
    sampleContactId?: string;
  }): Promise<MergeContext>;
  chrome(input: { sampleName: string | null }): Promise<EmailPreviewChrome>;
};

const FLAG = "marketingEmails";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const PRIVATE_HEADERS = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
} as const;

function plain(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      "content-type": "text/plain; charset=utf-8",
    },
  });
}

/** One body for a missing template, another workspace's, and a disabled area. */
const notFound = () => plain(404, "Not found");

/** `generic`, absent, or a contact id; anything else is rejected. */
export function parseSample(
  value: string | null,
): { ok: true; contactId?: string } | { ok: false } {
  if (value === null || value === "" || value === "generic") {
    return { ok: true };
  }
  return UUID.test(value) ? { ok: true, contactId: value } : { ok: false };
}

/**
 * Authenticated preview of one saved email template. The workspace always
 * comes from the session; the template is looked up inside it. The template
 * is rendered by the shared renderer, merge fields are filled from a sample
 * contact, and the result goes through the preview sanitizer before it is
 * served under a CSP that allows no scripts.
 */
export async function handleEmailPreviewRequest(
  request: Request,
  templateId: string,
  deps: EmailPreviewDeps,
): Promise<Response> {
  if (!UUID.test(templateId)) return notFound();
  const user = await deps.getSessionUser();
  if (!user) return plain(401, "Sign in to preview this email.");
  const workspaceId = await deps.resolveWorkspaceId(request.headers, user.id);
  if (!workspaceId) return notFound();
  const features = await deps.getFeatures(workspaceId);
  if (!features[FLAG]) return notFound();
  const template = await deps.getTemplate(workspaceId, templateId);
  if (!template || template.workspaceId !== workspaceId) return notFound();

  const sample = parseSample(new URL(request.url).searchParams.get("sample"));
  if (!sample.ok) return plain(400, "Invalid sample.");

  const limit = await deps.checkRateLimit({ workspaceId });
  if (!limit.allowed) {
    return new Response(await deps.rateLimitedMessage(), {
      status: 429,
      headers: {
        ...PRIVATE_HEADERS,
        "content-type": "text/plain; charset=utf-8",
        "retry-after": String(Math.ceil(limit.retryAfterMs / 1000)),
      },
    });
  }

  const merge = await deps.loadMergeContext({
    workspaceId,
    sampleContactId: sample.contactId,
  });
  const document = decodeEmailTemplateDocument(template.html);
  const rendered = document
    ? renderEmailTemplateBlocks(document)
    : template.html;
  const html = resolveMergeTokensInHtml(rendered, merge);
  const subject = resolveMergeTokens(template.subject, {
    ...merge,
    singleLine: true,
  });
  const chrome = await deps.chrome({ sampleName: merge.contact?.name ?? null });

  const page = buildEmailPreviewDocument({
    html,
    dir: chrome.dir,
    title: subject.trim() || chrome.title,
    banner: { label: chrome.label, note: chrome.note },
  });
  return new Response(page, {
    status: 200,
    headers: {
      ...PRIVATE_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": EMAIL_PREVIEW_HEADER_CSP,
    },
  });
}
