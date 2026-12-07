"use client";

import {
  GREETING_MAX_LENGTH,
  SUGGESTED_QUESTIONS_MAX,
} from "@systemcraft/shared";
import { MessageCircleQuestionIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { FieldError, Textarea } from "@systemcraft/design-system/components";

import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { WidgetSettingsForm } from "./form";

export function MessagesSection({
  form,
  greeting,
  questions,
  hasKnowledge,
}: {
  form: WidgetSettingsForm;
  greeting: string;
  questions: readonly string[];
  hasKnowledge: boolean;
}) {
  const t = useTranslations("widget");
  const { errors } = form.formState;
  const length = greeting.trim().length;
  const overLimit = length > GREETING_MAX_LENGTH;

  return (
    <SettingsSection
      id="messages"
      title={t("settings.messages.title")}
      description={t("settings.messages.description")}
    >
      <SettingsRow
        label={t("settings.messages.greeting")}
        htmlFor="greeting"
        description={t("settings.messages.greetingHint")}
      >
        <Textarea
          id="greeting"
          rows={3}
          className="min-h-20"
          aria-invalid={!!errors.greeting}
          aria-describedby="greeting-count"
          {...form.register("greeting")}
        />
        <div className="flex items-start justify-between gap-4">
          <FieldError errors={[errors.greeting]} />
          <p
            id="greeting-count"
            className={cn(
              "ms-auto shrink-0 text-xs text-muted-foreground tabular-nums",
              overLimit && "text-destructive",
            )}
          >
            {length}/{GREETING_MAX_LENGTH}
          </p>
        </div>
      </SettingsRow>

      <SettingsRow
        label={t("settings.messages.suggested")}
        description={t("settings.messages.suggestedHint")}
      >
        {!hasKnowledge || questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("settings.messages.emptyBefore")}{" "}
            <Link
              href={routes.knowledge}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {t("settings.messages.emptyLink")}
            </Link>{" "}
            {t("settings.messages.emptyAfter")}
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg ring-1 ring-foreground/10">
            {questions.slice(0, SUGGESTED_QUESTIONS_MAX).map((question) => (
              <li
                key={question}
                className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
              >
                <MessageCircleQuestionIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                {question}
              </li>
            ))}
          </ul>
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
