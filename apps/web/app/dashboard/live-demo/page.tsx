import type { Metadata } from "next";

import { LiveDemoEvents } from "@/components/dashboard/live-demo";

export const metadata: Metadata = {
  title: "Live query demo · systemcraft",
};

export default function LiveDemoPage() {
  return <LiveDemoEvents />;
}
