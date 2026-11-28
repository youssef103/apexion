"use client";

import { BellIcon, BellOffIcon, BellRingIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@systemcraft/design-system/components";
import {
  turnOffNotifications,
  turnOnNotifications,
  useNotificationSetting,
} from "@/lib/realtime/notifications";

/** Browser notifications are opt-in: the permission prompt only follows a click here. */
export function NotificationsToggle() {
  const t = useTranslations("dashboard");
  const setting = useNotificationSetting();

  switch (setting) {
    case "unsupported":
      return null;
    case "off":
      return (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => void turnOnNotifications()}
        >
          <BellIcon data-icon="inline-start" />
          {t("notifications.turnOn")}
        </Button>
      );
    case "on":
      return (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-foreground"
          onClick={turnOffNotifications}
          title={t("notifications.onHint")}
        >
          <BellRingIcon data-icon="inline-start" />
          {t("notifications.on")}
        </Button>
      );
    case "blocked":
      return (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          disabled
          title={t("notifications.blockedHint")}
        >
          <BellOffIcon data-icon="inline-start" />
          {t("notifications.blocked")}
        </Button>
      );
    default: {
      const unhandled: never = setting;
      throw new Error(`Unhandled setting: ${String(unhandled)}`);
    }
  }
}
