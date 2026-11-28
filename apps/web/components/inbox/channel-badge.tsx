import type { Channel } from "@systemcraft/shared";
import { Badge } from "@systemcraft/design-system/components";

const LABELS: Record<Channel, string> = {
  widget: "Website chat",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  sms: "SMS",
  email: "Email",
};

/** Shown only for channel conversations; the widget is the default surface. */
export function ChannelBadge({ channel }: { channel: Channel }) {
  if (channel === "widget") return null;
  return <Badge variant="outline">{LABELS[channel]}</Badge>;
}
