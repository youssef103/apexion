"use client";

import type { SiteKind } from "@systemcraft/shared";
import {
  AnalyticsArea,
  CaptureArea,
  PortalArea,
  QrArea,
} from "./area/area-screens";
import type { SitesAreaExtensions } from "./area/area-meta";
import { ChatWidgetArea } from "./area/chat-widgets";
import { SiteList } from "./area/site-list";

export type { CreateSource, SitesAreaExtensions } from "./area/area-meta";

/**
 * Entry for every `/dashboard/sites/[area]` page. The area modules live in
 * `./area` (list, create dialog, row actions, folders, chat widgets, extras)
 * and `./analytics`. Pass `extensions` to enable template/AI creation.
 */
export function SitesAreaScreen({
  area,
  extensions,
}: {
  area: SiteKind;
  extensions?: SitesAreaExtensions;
}) {
  if (area === "forms" || area === "surveys" || area === "quizzes") {
    return <CaptureArea kind={area} extensions={extensions} />;
  }
  if (area === "chatWidget") return <ChatWidgetArea />;
  if (area === "qrCodes") return <QrArea />;
  if (area === "clientPortal") return <PortalArea extensions={extensions} />;
  if (area === "analytics") return <AnalyticsArea />;
  return <SiteList kind={area} extensions={extensions} />;
}
