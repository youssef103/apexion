import { redirect } from "next/navigation";
import { reportsTabRoute } from "@/lib/routes";

export default function ReportsIndexPage() {
  redirect(reportsTabRoute("custom-reports"));
}
