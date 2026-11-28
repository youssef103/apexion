import "server-only";
import { randomBytes } from "node:crypto";
import {
  createSiteDomain,
  deleteSiteDomain,
  getSiteDomain,
  getSiteDomainByHost,
  getSiteObject,
  listSiteDomains,
  markSiteDomainVerified,
} from "@systemcraft/db";
import {
  SiteDomainExistsError,
  SiteDomainInvalidError,
  SiteDomainNotFoundError,
  SiteDomainNotVerifiedError,
  SiteNotFoundError,
  siteFlagForKind,
} from "@systemcraft/shared";
import { ownerProcedure } from "../procedures";
import { assertFeature } from "../feature-guard";
import {
  normalizeSiteDomain,
  verifyDomainTxt,
} from "@/lib/sites/domain-verification";

function toPublic(record: {
  id: string;
  objectId: string;
  host: string;
  verificationValue?: string;
  verificationToken: string;
  verifiedAt: string | null;
  createdAt: string;
}) {
  return {
    id: record.id,
    objectId: record.objectId,
    host: record.host,
    verificationValue: `systemcraft-site-verification=${record.verificationToken}`,
    verifiedAt: record.verifiedAt,
    createdAt: record.createdAt,
  } as const;
}

export const domainList = ownerProcedure.sites.domainList.handler(
  async ({ context, input }) => {
    const domains = await listSiteDomains(context.workspaceId, input?.id);
    return domains.map(toPublic);
  },
);

export const domainCreate = ownerProcedure.sites.domainCreate.handler(
  async ({ context, input }) => {
    const object = await getSiteObject(context.workspaceId, input.objectId);
    if (!object) throw new SiteNotFoundError();
    assertFeature(context.workspaceFeatures, siteFlagForKind(object.kind));
    const host = normalizeSiteDomain(input.domain);
    if (!host) throw new SiteDomainInvalidError();
    const existing = await getSiteDomainByHost(host);
    if (existing) throw new SiteDomainExistsError();
    const verificationToken = randomBytes(24).toString("base64url");
    return toPublic(
      await createSiteDomain({
        workspaceId: context.workspaceId,
        objectId: object.id,
        host,
        verificationToken,
      }),
    );
  },
);

export const domainVerify = ownerProcedure.sites.domainVerify.handler(
  async ({ context, input }) => {
    const domain = await getSiteDomain(context.workspaceId, input.id);
    if (!domain) throw new SiteDomainNotFoundError();
    const object = await getSiteObject(context.workspaceId, domain.objectId);
    if (!object) throw new SiteNotFoundError();
    assertFeature(context.workspaceFeatures, siteFlagForKind(object.kind));
    const ok = await verifyDomainTxt({
      domain: domain.host,
      token: domain.verificationToken,
    });
    if (!ok) throw new SiteDomainNotVerifiedError();
    const verified = await markSiteDomainVerified(
      context.workspaceId,
      domain.id,
    );
    if (!verified) throw new SiteDomainNotFoundError();
    return toPublic(verified);
  },
);

export const domainRemove = ownerProcedure.sites.domainRemove.handler(
  async ({ context, input }) => {
    const domain = await getSiteDomain(context.workspaceId, input.id);
    if (!domain) throw new SiteDomainNotFoundError();
    const object = await getSiteObject(context.workspaceId, domain.objectId);
    if (!object) throw new SiteNotFoundError();
    assertFeature(context.workspaceFeatures, siteFlagForKind(object.kind));
    await deleteSiteDomain(context.workspaceId, domain.id);
    return { ok: true as const };
  },
);
