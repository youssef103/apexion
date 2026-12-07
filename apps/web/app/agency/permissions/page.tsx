import type { Metadata } from "next";
import { RolesScreen } from "@/components/agency/roles-screen";
import { PermissionDenied } from "@/components/agency/permission-denied";
import { requireViewer } from "@/platform/auth/viewer";

export const metadata: Metadata = {
  title: "Roles and permissions · systemcraft",
};

export default async function AgencyPermissionsPage() {
  const viewer = await requireViewer(["ready"]);
  if (!viewer.current.agency) {
    return (
      <PermissionDenied description="Roles belong to an agency. Ask your agency owner to add you first." />
    );
  }
  return <RolesScreen />;
}
