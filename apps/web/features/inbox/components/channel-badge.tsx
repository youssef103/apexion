import type { Channel } from "@systemcraft/shared";
import { Badge } from "@systemcraft/design-system/components";
import { GlobeIcon, MailIcon, MessageSquareIcon } from "lucide-react";
import { ProviderLogo } from "@/components/ui/provider-logo";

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

function ChannelMark({ channel }: { channel: Channel }) {
  switch (channel) {
    case "telegram":
    case "whatsapp":
    case "messenger":
      return <ProviderLogo provider={channel} size={12} />;
    case "sms":
      return <MessageSquareIcon aria-hidden className="size-3" />;
    case "email":
      return <MailIcon aria-hidden className="size-3" />;
    case "widget":
      return <GlobeIcon aria-hidden className="size-3" />;
    default: {
      const unhandled: never = channel;
      return unhandled;
    }
  }
}

/** Every conversation shows where it came from; the widget is a channel too. */
export function ChannelBadge({ channel }: { channel: Channel }) {
  return (
    <Badge variant="outline" className="gap-1">
      <ChannelMark channel={channel} />
      {LABELS[channel]}
    </Badge>
  );
}
