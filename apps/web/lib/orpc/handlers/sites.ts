import "server-only";
import { createHash } from "node:crypto";
import {
  createSiteEvent,
  createSiteFolder,
  createSiteObject,
  createSiteSubmission,
  deleteSiteFolder,
  deleteSiteObject,
  getSiteAnalytics,
  getWorkspaceFeatures,
  getSiteObject,
  getSiteObjectForToken,
  getPublishedSiteDocument,
  getSiteSubmission,
  isUniqueViolation,
  listSiteFolders,
  listSiteObjects,
  listSiteSnapshots,
  listCustomFields,
  listCustomValues,
  listSiteSubmissions,
  publishSiteObject,
  updateSiteObject,
  rotateSiteSubmitToken,
  type SiteObjectRecord,
} from "@systemcraft/db";
import {
  SITE_AREAS,
  canPublishVersion,
  publishedSitePath,
  ForbiddenError,
  SiteFeatureOffError,
  SiteFolderNotFoundError,
  SiteKindMismatchError,
  SiteNotFoundError,
  SiteRateLimitedError,
  SiteSlugExistsError,
  SiteSubmissionInvalidError,
  SiteSubmitTokenInvalidError,
  SiteVersionConflictError,
  siteDocumentSchema,
  siteFlagForKind,
  siteSubmitDataSchema,
  slugifySiteName,
  scoreQuiz,
  isSiteDocument,
  parseMergeTokens,
  type SiteDocument,
} from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/lib/workflows/dispatch";
import { base, ownerProcedure } from "../procedures";
import { assertAnyFeature, assertFeature } from "../feature-guard";
import {
  issueSubmitToken,
  newSubmitSecret,
  verifySubmitToken,
} from "@/lib/sites/capability";
import {
  captureMappedValues,
  captureResolvedSubmitMessage,
  captureSubmitMessage,
  captureUsesCustomValues,
  injectCaptureDocumentCustomValues,
  validateCaptureJourney,
} from "@systemcraft/shared";
import { renderSnapshots } from "@/lib/sites/snapshot";
import { SITE_PUBLIC_LIMITS } from "@/lib/sites/rate-limit";
import { checkSharedLimit } from "@/lib/security/shared-rate-limit";
import { captureWorkflowPayload } from "@/lib/sites/capture-workflow-data";

function clientKey(headers: Headers, endpoint: string): string {
  const value =
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown";
  return `${endpoint}:${hashOf(value)}`;
}

async function enforceLimit(
  headers: Headers,
  endpoint: keyof typeof SITE_PUBLIC_LIMITS,
): Promise<void> {
  const limit = SITE_PUBLIC_LIMITS[endpoint];
  const result = await checkSharedLimit({
    key: clientKey(headers, endpoint),
    limit: limit.limit,
    windowMs: limit.windowMs,
  });
  if (!result.allowed) {
    throw new SiteRateLimitedError({
      data: {
        retryAfterSeconds: Math.max(1, Math.ceil(result.retryAfterMs / 1000)),
      },
    });
  }
}

const ALL_SITE_FLAGS = SITE_AREAS.map((area) => area.flag);

function toSummary(record: SiteObjectRecord) {
  return {
    id: record.id,
    kind: record.kind,
    name: record.name,
    slug: record.slug,
    folderId: record.folderId,
    status: record.status,
    version: record.version,
    publishedVersion: record.publishedVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    stepCount: record.stepCount,
  } as const;
}

function toDetail(record: SiteObjectRecord) {
  const parsed = siteDocumentSchema.safeParse(record.document);
  if (!parsed.success) {
    throw new Error("A stored Sites document failed validation.");
  }
  return {
    ...toSummary(record),
    workspaceId: record.workspaceId,
    document: parsed.data,
    submitToken: issueSubmitToken(record.id, record.submitTokenHash),
  } as const;
}

async function loadOwned(
  workspaceId: string,
  features: Parameters<typeof assertFeature>[0],
  id: string,
): Promise<SiteObjectRecord> {
  const record = await getSiteObject(workspaceId, id);
  if (!record) throw new SiteNotFoundError();
  assertFeature(features, siteFlagForKind(record.kind));
  return record;
}

async function assertFolderOwnership(
  workspaceId: string,
  folderId: string | null | undefined,
): Promise<void> {
  if (folderId === undefined || folderId === null) return;
  const folders = await listSiteFolders(workspaceId);
  if (!folders.some((folder) => folder.id === folderId)) {
    throw new SiteFolderNotFoundError();
  }
}

function toSubmission(record: {
  id: string;
  objectId: string;
  kind: SiteObjectRecord["kind"];
  data: unknown;
  score: number | null;
  resultLabel: string | null;
  createdAt: string;
}) {
  return {
    id: record.id,
    objectId: record.objectId,
    kind: record.kind,
    data:
      record.data && typeof record.data === "object"
        ? (record.data as Record<string, unknown>)
        : {},
    score: record.score,
    resultLabel: record.resultLabel,
    createdAt: record.createdAt,
  } as const;
}

function hashOf(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function assertUniqueSlug(error: unknown): never {
  if (isUniqueViolation(error, "site_objects_workspace_id_kind_slug_key")) {
    throw new SiteSlugExistsError();
  }
  throw error;
}

function uniqueSlug(baseName: string): string {
  return slugifySiteName(baseName);
}

// ---------------------------------------------------------------------------
// Owner procedures

export const list = ownerProcedure.sites.list.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, siteFlagForKind(input.kind));
    const result = await listSiteObjects(context.workspaceId, input);
    return {
      items: result.items.map(toSummary),
      total: result.total,
      page: input.page,
      pageSize: input.pageSize,
    };
  },
);

export const get = ownerProcedure.sites.get.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const record = await loadOwned(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    return toDetail(record);
  },
);

export const create = ownerProcedure.sites.create.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const kind = input.document.kind;
    assertFeature(context.workspaceFeatures, siteFlagForKind(kind));
    await assertFolderOwnership(context.workspaceId, input.folderId);
    const secret = newSubmitSecret();
    const slug = input.slug ?? uniqueSlug(input.name);
    try {
      const record = await createSiteObject(context.workspaceId, {
        kind,
        name: input.name,
        slug,
        folderId: input.folderId,
        document: input.document,
        submitTokenHash: hashOf(secret),
      });
      return toDetail(record);
    } catch (error) {
      assertUniqueSlug(error);
    }
  },
);

export const update = ownerProcedure.sites.update.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const record = await loadOwned(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    if (
      input.expectedVersion !== undefined &&
      input.expectedVersion !== record.version
    ) {
      throw new SiteVersionConflictError();
    }
    if (input.document && input.document.kind !== record.kind) {
      throw new SiteKindMismatchError();
    }
    await assertFolderOwnership(context.workspaceId, input.folderId);
    const updated = await updateRecord(context.workspaceId, record, {
      name: input.name,
      folderId: input.folderId,
      document: input.document,
    });
    return toDetail(updated);
  },
);

async function updateRecord(
  workspaceId: string,
  record: SiteObjectRecord,
  input: { name?: string; folderId?: string | null; document?: SiteDocument },
): Promise<SiteObjectRecord> {
  const updated = await updateSiteObject(
    workspaceId,
    record.id,
    record.revision,
    {
      name: input.name,
      folderId: input.folderId,
      document: input.document,
      bumpVersion: input.document !== undefined,
    },
  );
  if (!updated) throw new SiteVersionConflictError();
  return updated;
}

export const remove = ownerProcedure.sites.remove.handler(
  async ({ context, input }) => {
    await loadOwned(context.workspaceId, context.workspaceFeatures, input.id);
    await deleteSiteObject(context.workspaceId, input.id);
    return { ok: true as const };
  },
);

export const duplicate = ownerProcedure.sites.duplicate.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const record = await loadOwned(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    const parsed = siteDocumentSchema.parse(record.document);
    const name = `Copy of ${record.name}`.slice(0, 200);
    const secret = newSubmitSecret();
    try {
      const copy = await createSiteObject(context.workspaceId, {
        kind: record.kind,
        name,
        slug: uniqueSlug(name),
        folderId: record.folderId,
        document: parsed,
        submitTokenHash: hashOf(secret),
      });
      return toDetail(copy);
    } catch (error) {
      assertUniqueSlug(error);
    }
  },
);

export const move = ownerProcedure.sites.move.handler(
  async ({ context, input }) => {
    const record = await loadOwned(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    await assertFolderOwnership(context.workspaceId, input.folderId);
    const updated = await updateSiteObject(
      context.workspaceId,
      record.id,
      record.revision,
      {
        folderId: input.folderId,
      },
    );
    if (!updated) throw new SiteVersionConflictError();
    return toSummary(updated);
  },
);

export const publish = ownerProcedure.sites.publish.handler(
  async ({ context, input }) => {
    const record = await loadOwned(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    if (!canPublishVersion(record.version, input.expectedVersion)) {
      throw new SiteVersionConflictError();
    }
    const parsed = siteDocumentSchema.parse(record.document);
    // Forms, surveys and quizzes bake workspace custom values into the page
    // (contact tokens stay for the submitter's own answers). The stored
    // document keeps the tokens, so a republish picks up new values.
    const rendered =
      (parsed.kind === "forms" ||
        parsed.kind === "surveys" ||
        parsed.kind === "quizzes") &&
      captureUsesCustomValues(parsed)
        ? injectCaptureDocumentCustomValues(
            parsed,
            Object.fromEntries(
              (await listCustomValues(context.workspaceId)).map((value) => [
                value.key,
                value.value,
              ]),
            ),
          )
        : parsed;
    const snapshots = await renderSnapshots(
      context.workspaceId,
      record,
      rendered,
    );
    if (new Set(snapshots.map(({ path }) => path)).size !== snapshots.length) {
      throw new SiteSlugExistsError();
    }
    const result = await publishSiteObject(
      context.workspaceId,
      record.id,
      input.expectedVersion,
      record.revision,
      parsed,
      snapshots,
    );
    if (result.conflict) throw new SiteVersionConflictError();
    if (!result.record) throw new SiteNotFoundError();
    return toSummary(result.record);
  },
);

export const versions = ownerProcedure.sites.versions.handler(
  async ({ context, input }) => {
    await loadOwned(context.workspaceId, context.workspaceFeatures, input.id);
    return listSiteSnapshots(context.workspaceId, input.id);
  },
);

export const rotateSubmitToken = ownerProcedure.sites.rotateSubmitToken.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const record = await loadOwned(
      context.workspaceId,
      context.workspaceFeatures,
      input.id,
    );
    const hash = hashOf(newSubmitSecret());
    const submitToken = issueSubmitToken(record.id, hash);
    const rotated = await rotateSiteSubmitToken(
      context.workspaceId,
      record.id,
      record.revision,
      hash,
      issueSubmitToken(record.id, record.submitTokenHash),
      submitToken,
    );
    if (!rotated) throw new SiteVersionConflictError();
    return { submitToken };
  },
);

export const listFolders = ownerProcedure.sites.listFolders.handler(
  async ({ context }) => {
    assertAnyFeature(context.workspaceFeatures, ALL_SITE_FLAGS);
    return listSiteFolders(context.workspaceId);
  },
);

export const createFolder = ownerProcedure.sites.createFolder.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, ALL_SITE_FLAGS);
    try {
      return await createSiteFolder(context.workspaceId, input.name);
    } catch (error) {
      if (isUniqueViolation(error, "site_folders_workspace_id_name_key")) {
        throw new SiteSlugExistsError();
      }
      throw error;
    }
  },
);

export const deleteFolder = ownerProcedure.sites.deleteFolder.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, ALL_SITE_FLAGS);
    const result = await deleteSiteFolder(context.workspaceId, input.id);
    if (result === "not_found") throw new SiteFolderNotFoundError();
    if (result === "in_use") throw new SiteSlugExistsError();
    return { ok: true as const };
  },
);

export const listSubmissions = ownerProcedure.sites.listSubmissions.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, ALL_SITE_FLAGS);
    const features = context.workspaceFeatures;
    if (input.kind) assertFeature(features, siteFlagForKind(input.kind));
    if (input.objectId)
      await loadOwned(context.workspaceId, features, input.objectId);
    const allowedKinds = SITE_AREAS.filter((area) => features[area.flag]).map(
      (area) => area.kind,
    );
    const result = await listSiteSubmissions(context.workspaceId, {
      ...input,
      allowedKinds,
    });
    return {
      items: result.items.map(toSubmission),
      total: result.total,
      page: input.page,
      pageSize: input.pageSize,
    };
  },
);

export const getSubmission = ownerProcedure.sites.getSubmission.handler(
  async ({ context, input }) => {
    const record = await getSiteSubmission(context.workspaceId, input.id);
    if (!record) throw new SiteNotFoundError();
    assertFeature(context.workspaceFeatures, siteFlagForKind(record.kind));
    return toSubmission(record);
  },
);

export const analytics = ownerProcedure.sites.analytics.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "analytics");
    assertFeature(context.workspaceFeatures, siteFlagForKind(input.entity));
    const result = await getSiteAnalytics(
      context.workspaceId,
      input.entity,
      input.itemId,
      Number(input.days),
    );
    const rate = result.pageViews === 0 ? 0 : result.optIns / result.pageViews;
    return { ...result, optInRate: Math.round(rate * 1000) / 1000 };
  },
);

// ---------------------------------------------------------------------------
// Public procedures (no session; authorized by capability token alone)

async function resolvePublicObject(token: string) {
  const split = token.lastIndexOf(".");
  if (split < 1) throw new SiteSubmitTokenInvalidError();
  const objectId = token.slice(0, split);
  const object = await getSiteObjectForToken(objectId);
  if (!object) throw new SiteSubmitTokenInvalidError();
  verifySubmitToken(token, object);
  const features = await getWorkspaceFeatures(object.workspaceId);
  const flag = siteFlagForKind(object.kind);
  if (!features[flag]) throw new SiteFeatureOffError({ data: { flag } });
  if (object.status !== "published" || object.publishedVersion === null) {
    throw new SiteSubmitTokenInvalidError();
  }
  return { ...object, publishedVersion: object.publishedVersion };
}

export const submit = base.sites.submit.handler(async ({ context, input }) => {
  await enforceLimit(context.headers, "submit");
  const object = await resolvePublicObject(input.token);
  const parsed = siteSubmitDataSchema.safeParse(input.data);
  if (!parsed.success) throw new SiteSubmissionInvalidError();
  const publishedDocument = await getPublishedSiteDocument(
    object.workspaceId,
    object.id,
    object.publishedVersion,
  );
  const parsedDoc = siteDocumentSchema.safeParse(publishedDocument);
  if (!parsedDoc.success) throw new SiteSubmissionInvalidError();

  const document = parsedDoc.data;
  if (
    document.kind !== "forms" &&
    document.kind !== "surveys" &&
    document.kind !== "quizzes"
  ) {
    throw new SiteSubmissionInvalidError();
  }
  // Only fields on the visitor's path are validated: a required field on a
  // slide a jump skips must not fail the submission.
  const answers = validateCaptureJourney(document, parsed.data);
  if (!answers) throw new SiteSubmissionInvalidError();
  const { data, email } = answers;

  let score: number | null = null;
  let resultLabel: string | null = null;
  if (isSiteDocument(document, "quizzes") && document.tiers.length > 0) {
    const scoredAnswers: typeof data = {};
    for (const field of document.fields) {
      const answer = data[field.id];
      if (
        answer !== undefined &&
        (field.type === "number" || field.type === "select")
      ) {
        scoredAnswers[field.id] = answer;
      }
    }
    const scored = scoreQuiz(scoredAnswers, document.tiers);
    score = scored.score;
    resultLabel = scored.label;
  }

  const kind = object.kind;
  await createSiteSubmission({
    workspaceId: object.workspaceId,
    objectId: object.id,
    kind,
    data,
    score,
    resultLabel,
  });
  await createSiteEvent({
    workspaceId: object.workspaceId,
    objectId: object.id,
    kind,
    type: "opt_in",
    path: publishedSitePath(object.workspaceId, kind, object.slug),
  });
  let customFields: Awaited<ReturnType<typeof listCustomFields>> = [];
  if (document.fields.some((field) => field.crmField)) {
    try {
      customFields = await listCustomFields(object.workspaceId);
    } catch (error) {
      console.error("capture mapping lookup failed", error);
    }
  }
  const mappedContactValues = captureMappedValues(document, data, customFields);
  const submitTrigger =
    kind === "forms"
      ? "formSubmitted"
      : kind === "surveys"
        ? "surveySubmitted"
        : kind === "quizzes"
          ? "quizSubmitted"
          : null;
  if (submitTrigger) {
    await dispatchWorkflowTriggers({
      workspaceId: object.workspaceId,
      triggerKind: submitTrigger,
      contactKey: email ?? object.id,
      contact: email ? { email } : {},
      data: captureWorkflowPayload(
        object.id,
        data,
        mappedContactValues,
        email,
      ),
    });
  }

  // Tokens in the message come from the workspace's custom values and from
  // the submitter's own answers only, through the field mapping, checked
  // against the real CRM targets. The client shows the result as text.
  const rawMessage = captureSubmitMessage(document);
  let message = rawMessage;
  if (parseMergeTokens(rawMessage).length > 0) {
    try {
      const customValues = await listCustomValues(object.workspaceId);
      message = captureResolvedSubmitMessage(
        document,
        Object.fromEntries(
          customValues.map((value) => [value.key, value.value]),
        ),
        mappedContactValues,
      );
    } catch (error) {
      // The answers are already stored: never fail the visitor over a
      // message. Tokens fall back to their fallback text.
      console.error("capture message merge failed", error);
      message = captureResolvedSubmitMessage(document, {}, {});
    }
  }
  return { ok: true as const, message, score, resultLabel };
});

export const recordPageView = base.sites.recordPageView.handler(
  async ({ context, input }) => {
    await enforceLimit(context.headers, "pageView");
    const object = await resolvePublicObject(input.token);
    const forwarded = context.headers.get("x-forwarded-for") ?? "";
    const ip = forwarded.split(",")[0]?.trim() ?? "unknown";
    const agent = context.headers.get("user-agent") ?? "";
    const country = context.headers.get("x-vercel-ip-country") ?? null;
    const device = /mobile/i.test(agent)
      ? "mobile"
      : /tablet|ipad/i.test(agent)
        ? "tablet"
        : "desktop";
    const browser = /firefox/i.test(agent)
      ? "Firefox"
      : /edg/i.test(agent)
        ? "Edge"
        : /chrome/i.test(agent)
          ? "Chrome"
          : /safari/i.test(agent)
            ? "Safari"
            : "Other";
    await createSiteEvent({
      workspaceId: object.workspaceId,
      objectId: object.id,
      kind: object.kind,
      type: "page_view",
      path: input.path ?? null,
      ipHash: hashOf(ip),
      browser,
      device,
      country,
    });
    return { ok: true as const };
  },
);
