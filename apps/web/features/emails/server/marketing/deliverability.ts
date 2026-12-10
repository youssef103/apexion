import "server-only";
import { Resolver } from "node:dns/promises";
import {
  analyzeDkim,
  analyzeDmarc,
  analyzeSpf,
  DEFAULT_DKIM_SELECTORS,
  type DeliverabilityReport,
  type MarketingEmailProvider,
} from "@systemcraft/shared";
import type { ConnectorAuth } from "@/lib/marketing/connectors/types";
import { asRecord, asString } from "@/lib/marketing/connectors/types";
import { mailchimpBaseUrl } from "./provider-capabilities";

type ProviderEntry = DeliverabilityReport["providers"][number];
type DnsRecords = string[][];

const NO_RECORD = new Set(["ENODATA", "ENOTFOUND", "NXDOMAIN"]);

function resolver(): Resolver {
  return new Resolver({ timeout: 3000, tries: 2 });
}

/** TXT records, `[]` when the name has none, null when DNS failed. */
async function txt(r: Resolver, name: string): Promise<DnsRecords | null> {
  try {
    return await r.resolveTxt(name);
  } catch (error) {
    const code = (error as { code?: string }).code;
    return code && NO_RECORD.has(code) ? [] : null;
  }
}

async function mx(r: Resolver, name: string): Promise<string[] | null> {
  try {
    const records = await r.resolveMx(name);
    return records
      .sort((a, b) => a.priority - b.priority)
      .map((record) => record.exchange);
  } catch (error) {
    const code = (error as { code?: string }).code;
    return code && NO_RECORD.has(code) ? [] : null;
  }
}

/** Brevo: GET /v3/senders/domains/{domain} returns verification + DNS records. */
async function brevoDomain(
  auth: ConnectorAuth,
  domain: string,
): Promise<ProviderEntry> {
  const response = await fetch(
    `https://api.brevo.com/v3/senders/domains/${encodeURIComponent(domain)}`,
    { headers: { "api-key": auth.accessToken, Accept: "application/json" } },
  );
  if (response.status === 404) {
    return { provider: "brevo", status: "not_found", detail: null, records: [] };
  }
  if (!response.ok) {
    return {
      provider: "brevo",
      status: "error",
      detail: `Brevo returned HTTP ${response.status}.`,
      records: [],
    };
  }
  const raw = asRecord(await response.json().catch(() => ({})));
  const dns = asRecord(raw["dns_records"]);
  const records = (
    [
      ["verification", dns["brevo_code"]],
      ["dkim", dns["dkim_record"]],
      ["dmarc", dns["dmarc_record"]],
    ] as const
  ).flatMap(([purpose, value]) => {
    const record = asRecord(value);
    const host = asString(record["host_name"]);
    const content = asString(record["value"]);
    if (!host || !content) return [];
    return [
      {
        purpose,
        type: asString(record["type"]) ?? "TXT",
        host,
        value: content,
        ok: typeof record["status"] === "boolean" ? record["status"] : null,
      },
    ];
  });
  const verified = raw["verified"] === true && raw["authenticated"] === true;
  return {
    provider: "brevo",
    status: verified ? "verified" : "pending",
    detail: null,
    records,
  };
}

/** Mailchimp: GET /3.0/verified-domains/{domain} returns status + flags. */
async function mailchimpDomain(
  auth: ConnectorAuth,
  domain: string,
): Promise<ProviderEntry> {
  let base: string;
  try {
    base = mailchimpBaseUrl(auth);
  } catch (error) {
    return {
      provider: "mailchimp",
      status: "error",
      detail: error instanceof Error ? error.message : null,
      records: [],
    };
  }
  const response = await fetch(
    `${base}/verified-domains/${encodeURIComponent(domain)}`,
    { headers: { Authorization: `Bearer ${auth.accessToken}` } },
  );
  if (response.status === 404) {
    return { provider: "mailchimp", status: "not_found", detail: null, records: [] };
  }
  if (!response.ok) {
    return {
      provider: "mailchimp",
      status: "error",
      detail: `Mailchimp returned HTTP ${response.status}.`,
      records: [],
    };
  }
  const raw = asRecord(await response.json().catch(() => ({})));
  const status = asString(raw["status"]);
  return {
    provider: "mailchimp",
    status:
      raw["verified"] === true && raw["authenticated"] === true
        ? "verified"
        : "pending",
    detail: status,
    records: [],
  };
}

export type DeliverabilityDeps = {
  /** Connected email providers and their credentials. */
  providers: { provider: MarketingEmailProvider; auth: ConnectorAuth }[];
  resolver?: () => Pick<Resolver, "resolveTxt" | "resolveMx">;
  now?: () => Date;
};

/**
 * Reads the domain's public DNS (SPF, DKIM selectors, DMARC, MX) and asks each
 * connected provider that has a domain API for its verification status. Only
 * DNS queries and the providers' own APIs are contacted.
 */
export async function buildDeliverabilityReport(
  domain: string,
  selectors: readonly string[],
  deps: DeliverabilityDeps,
): Promise<DeliverabilityReport> {
  const r = (deps.resolver ?? resolver)() as Resolver;
  const checked = [...new Set([...selectors, ...DEFAULT_DKIM_SELECTORS])].slice(0, 15);
  const [spfTxt, dmarcTxt, mxHosts, ...dkimTxt] = await Promise.all([
    txt(r, domain),
    txt(r, `_dmarc.${domain}`),
    mx(r, domain),
    ...checked.map((selector) => txt(r, `${selector}._domainkey.${domain}`)),
  ]);

  const spf = spfTxt === null
    ? { status: "error" as const, record: null, issue: "dns_error" }
    : analyzeSpf(spfTxt);
  const dmarc = dmarcTxt === null
    ? { status: "error" as const, record: null, policy: null, issue: "dns_error" }
    : analyzeDmarc(dmarcTxt);
  const dkimInput = checked.flatMap((selector, index) => {
    const records = dkimTxt[index];
    return records ? [{ selector, records }] : [];
  });
  const dkim = analyzeDkim(dkimInput);
  const dkimFailed = dkimInput.length === 0 && checked.length > 0;

  const providers = await Promise.all(
    deps.providers.map(async ({ provider, auth }): Promise<ProviderEntry> => {
      try {
        if (provider === "brevo") return await brevoDomain(auth, domain);
        if (provider === "mailchimp") return await mailchimpDomain(auth, domain);
      } catch (error) {
        return {
          provider,
          status: "error",
          detail: error instanceof Error ? error.message.slice(0, 200) : null,
          records: [],
        };
      }
      return { provider, status: "unsupported", detail: null, records: [] };
    }),
  );

  return {
    domain,
    checkedAt: (deps.now?.() ?? new Date()).toISOString(),
    spf,
    dkim: {
      status: dkimFailed ? "error" : dkim.status,
      found: dkim.found,
      checked,
    },
    dmarc,
    mx: {
      status: mxHosts === null ? "error" : mxHosts.length > 0 ? "pass" : "warn",
      hosts: mxHosts ?? [],
    },
    providers,
  };
}
