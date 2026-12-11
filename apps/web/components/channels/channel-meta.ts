export type Channel = "telegram" | "whatsapp" | "messenger" | "sms" | "email";

export const CHANNELS: readonly Channel[] = [
  "telegram",
  "whatsapp",
  "messenger",
  "sms",
  "email",
];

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
