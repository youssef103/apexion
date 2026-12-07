"use client";

import {
  Button,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { useQuery } from "@tanstack/react-query";
import { SendIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { isPlausibleEmailAddress } from "./email-checks";
import { testSendRecipient } from "./email-test-send-result";

/**
 * Single-address test send. The send itself is injected: the editor only
 * renders this when the screen passes `onSendTest`. The server only accepts the
 * signed-in user's own account email, so that address (from the already-cached
 * `owner.getCurrent` query that the dashboard shell loads) is prefilled and
 * locked; if it is not available the field stays editable with a clear hint.
 */
export function EmailTestSend({
  onSendTest,
  disabled,
}: {
  onSendTest: (address: string) => Promise<void>;
  /** Block sending while the document has blocking errors. */
  disabled?: boolean;
}) {
  const t = useTranslations("marketing");
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();
  const { data: current } = useQuery(orpc.owner.getCurrent.queryOptions());
  const [typed, setTyped] = useState("");
  const recipient = testSendRecipient(current?.owner.email, typed);
  const address = recipient.address;
  const locked = recipient.locked;
  const [touched, setTouched] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">(
    "idle",
  );
  const valid = isPlausibleEmailAddress(address);

  async function submit() {
    setTouched(true);
    if (!valid || state === "sending") return;
    setState("sending");
    try {
      await onSendTest(address);
      setState("sent");
    } catch {
      setState("failed");
    }
  }

  return (
    <form
      className="flex flex-col gap-2 rounded-xl border bg-card p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field>
        <FieldLabel htmlFor={inputId}>
          {t("emails.builder.testSendLabel")}
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id={inputId}
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            placeholder="you@example.com"
            value={address}
            readOnly={locked}
            aria-invalid={touched && !valid}
            aria-describedby={
              touched && !valid ? `${hintId} ${errorId}` : hintId
            }
            onChange={(event) => {
              setTyped(event.target.value);
              setState("idle");
            }}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={disabled || state === "sending"}
          >
            <SendIcon className="size-4" />
            {t("emails.builder.testSendButton")}
          </Button>
        </div>
        <p id={hintId} className="text-xs text-muted-foreground">
          {locked
            ? t("emails.builder.testSendAccountHint")
            : t("emails.builder.testSendOnlyOwnHint")}
        </p>
      </Field>
      {touched && !valid ? (
        <p id={errorId} className="text-xs text-destructive">
          {t("emails.builder.testSendInvalid")}
        </p>
      ) : null}
      <p role="status" className="text-xs text-muted-foreground">
        {state === "sent"
          ? t("emails.builder.testSendSent", { address })
          : state === "failed"
            ? t("emails.builder.testSendFailed")
            : ""}
      </p>
    </form>
  );
}
