import { permanentRedirect } from "next/navigation";
import { crmSmartListRoute } from "@/lib/routes";

export default async function LegacyCrmSmartListPage({
  params,
}: PageProps<"/dashboard/crm/smart_list/[id]">) {
  const { id } = await params;
  permanentRedirect(crmSmartListRoute(id));
}
