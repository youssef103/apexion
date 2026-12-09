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

export function channelLabel(channel: Channel): string {
  return LABELS[channel];
}

/** Every conversation shows where it came from; the widget is a channel too. */
export function ChannelBadge({ channel }: { channel: Channel }) {
  return <Badge variant="outline">{LABELS[channel]}</Badge>;
}
