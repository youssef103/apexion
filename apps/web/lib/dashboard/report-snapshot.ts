import "server-only";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { z } from "zod";
import {
  dashboardReportSchema,
  dashboardReportTokenSchema,
  type DashboardReport,
} from "@systemcraft/shared";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";

const envelope = z.object({
  kind: z.literal("dashboard-report"),
  workspaceId: z.string(),
  report: dashboardReportSchema,
});

export function sealDashboardReport(
  workspaceId: string,
  report: DashboardReport,
): string {
  const packed = deflateRawSync(
    JSON.stringify({ kind: "dashboard-report", workspaceId, report }),
  ).toString("base64");
  const { ciphertext, iv, tag } = encryptSecret(packed);
  return dashboardReportTokenSchema.parse({
    token: [iv, tag, ciphertext]
      .map((part) => Buffer.from(part, "base64").toString("base64url"))
      .join("."),
  }).token;
}

export function openDashboardReport(
  workspaceId: string,
  token: string,
): DashboardReport | null {
  const [iv, tag, ciphertext, extra] = token.split(".");
  if (!iv || !tag || !ciphertext || extra !== undefined) return null;
  try {
    const packed = decryptSecret(ciphertext, iv, tag);
    const payload: unknown = JSON.parse(
      inflateRawSync(Buffer.from(packed, "base64"), {
        maxOutputLength: 64_000,
      }).toString("utf8"),
    );
    const parsed = envelope.safeParse(payload);
    return parsed.success && parsed.data.workspaceId === workspaceId
      ? parsed.data.report
      : null;
  } catch {
    return null;
  }
}
