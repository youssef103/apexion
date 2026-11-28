import { redirect } from "next/navigation";
import { settingsSectionRoute } from "@/lib/routes";

export default function SettingsPage() {
  redirect(settingsSectionRoute("company"));
}
