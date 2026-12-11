"use client";

import { MailIcon, MessageSquareIcon } from "lucide-react";
import { PhoneFrame } from "@/components/phone-frame";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function SnippetPhonePreview({
  type,
  body,
  subject,
  t,
}: {
  type: "text" | "email";
  body: string;
  subject: string;
  t: (key: string) => string;
}) {
  const label = type === "email" ? t("preview.email") : t("preview.message");

  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        {type === "email" ? (
          <MailIcon className="size-4 text-muted-foreground" />
        ) : (
          <MessageSquareIcon className="size-4 text-muted-foreground" />
        )}
        {label}
      </p>
      <PhoneFrame height={460}>
        {type === "email" ? (
          <iframe
            title={t("preview.iframeTitle")}
            sandbox=""
            srcDoc={`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:16px;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:12px;line-height:1.55;color:#18181b;overflow-wrap:anywhere}h1{font-size:14px;margin:0 0 12px;line-height:1.35}img{max-width:100%;height:auto}a{color:#2563eb}</style></head><body><h1>${escapeHtml(subject || t("preview.noSubject"))}</h1>${body || `<p style="color:#71717a">${t("preview.emailPlaceholder")}</p>`}</body></html>`}
            className="block h-full w-full border-0 bg-white"
          />
        ) : (
          <div className="flex h-full flex-col justify-end gap-2 bg-[#e9e9eb] p-3">
            {body.trim() ? (
              <div className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-[#0b84ff] px-3 py-2 text-[12px] leading-snug break-words whitespace-pre-wrap text-white">
                {body}
              </div>
            ) : (
              <p className="text-center text-xs text-muted-foreground">
                {t("preview.messagePlaceholder")}
              </p>
            )}
          </div>
        )}
      </PhoneFrame>
    </div>
  );
}
