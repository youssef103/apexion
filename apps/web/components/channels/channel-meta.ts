import {
  MailIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  SendIcon,
  SmartphoneIcon,
  type LucideIcon,
} from "lucide-react";

export type Channel = "telegram" | "whatsapp" | "messenger" | "sms" | "email";

export const CHANNELS: readonly Channel[] = [
  "telegram",
  "whatsapp",
  "messenger",
  "sms",
  "email",
];

export const CHANNEL_ICONS: Record<Channel, LucideIcon> = {
  telegram: SendIcon,
  whatsapp: MessageCircleIcon,
  messenger: MessagesSquareIcon,
  sms: SmartphoneIcon,
  email: MailIcon,
};

/** Field names per channel, in the order the connect form shows them. */
export const CHANNEL_FIELDS: Record<Channel, readonly string[]> = {
  telegram: ["botToken"],
  whatsapp: ["phoneNumberId", "accessToken", "appSecret", "verifyToken"],
  messenger: ["pageId", "pageAccessToken", "appSecret", "verifyToken"],
  sms: ["accountSid", "authToken", "fromNumber"],
  email: ["apiKey", "fromEmail", "webhookSecret"],
};

/** Values the browser must not offer to save, autocomplete or spell-check. */
export const SECRET_FIELDS = new Set([
  "botToken",
  "accessToken",
  "appSecret",
  "verifyToken",
  "pageAccessToken",
  "authToken",
  "apiKey",
  "webhookSecret",
]);
