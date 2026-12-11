"use client";

import { EMAIL_RECIPIENT_LIMIT } from "@systemcraft/shared";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { addRecipients } from "@/features/inbox/components/email-composer-logic";

/**
 * Cc and Bcc: addresses become removable chips as they are typed or pasted.
 * An address that isn't valid stays in the box with a message, so nothing the
 * person typed is lost.
 */
export function EmailRecipientField({
  label,
  values,
  onChange,
  disabled = false,
  limit = EMAIL_RECIPIENT_LIMIT,
}: {
  label: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
  limit?: number;
}) {
  const t = useTranslations("inbox");
  const errorId = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function commit(raw: string): boolean {
    if (raw.trim() === "") return true;
    const result = addRecipients(values, raw, limit);
    onChange(result.list);
    setText(result.invalid.join(" "));
    if (result.invalid.length > 0) {
      setError(t("emailComposer.invalidAddress", { value: result.invalid[0]! }));
    } else if (result.full) {
      setError(t("emailComposer.recipientLimit", { limit }));
    } else {
      setError(null);
    }
    return result.invalid.length === 0 && !result.full;
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === "," || event.key === ";") {
      // Enter must never reach the form: it would send the email.
      event.preventDefault();
      commit(text);
    } else if (event.key === "Backspace" && text === "" && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text");
    if (!/[\s,;]/.test(pasted.trim())) return;
    event.preventDefault();
    commit(`${text} ${pasted}`);
  }

  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
      <span className="w-14 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      <ul className="contents" aria-label={label}>
        {values.map((address) => (
          <li key={address} className="max-w-full">
            <span
              dir="auto"
              className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/50 ps-2 pe-1 py-0.5 text-xs"
            >
              <span className="truncate">{address}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(values.filter((item) => item !== address))}
                className="inline-flex size-4 items-center justify-center rounded-full hover:bg-muted"
              >
                <XIcon className="size-3" aria-hidden />
                <span className="sr-only">
                  {t("emailComposer.removeRecipient", { address })}
                </span>
              </button>
            </span>
          </li>
        ))}
      </ul>
      <input
        type="text"
        dir="ltr"
        inputMode="email"
        autoComplete="off"
        value={text}
        disabled={disabled}
        aria-label={label}
        aria-invalid={error !== null || undefined}
        aria-describedby={error !== null ? errorId : undefined}
        placeholder={
          values.length === 0 ? t("emailComposer.recipientPlaceholder") : ""
        }
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onBlur={() => commit(text)}
        className="min-w-32 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
      />
      {error !== null ? (
        <p
          id={errorId}
          role="alert"
          className="basis-full ps-16 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
