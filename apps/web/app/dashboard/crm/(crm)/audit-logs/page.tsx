import { redirect } from "next/navigation";
import { agencySettingsSectionRoute } from "@/lib/routes";

/** CRM changes now sit with every other feature's on the one audit log page. */
export default function AuditLogsPage() {
  redirect(agencySettingsSectionRoute("audit-logs"));
}
