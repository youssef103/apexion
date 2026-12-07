"use client";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Loader2Icon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import {
  CRM_STAGE_NAME_MAX_LENGTH,
  crmCurrencySchema,
  saveCrmStageSchema,
  type CrmSettings,
  type SaveCrmSettingsInput,
} from "@systemcraft/shared";
import { crmErrorMessage } from "@/features/crm/shared";

const currencies = (t: (key: string) => string) =>
  [
    ["USD", t("usDollar")],
    ["EUR", t("euro")],
    ["GBP", t("britishPound")],
    ["CHF", t("swissFranc")],
    ["CAD", t("canadianDollar")],
    ["AUD", t("australianDollar")],
    ["JPY", t("japaneseYen")],
    ["CNY", t("chineseYuan")],
    ["INR", t("indianRupee")],
    ["BRL", t("brazilianReal")],
    ["SEK", t("swedishKrona")],
    ["NOK", t("norwegianKrone")],
    ["DKK", t("danishKrone")],
    ["PLN", t("polishZloty")],
    ["AED", t("uaeDirham")],
  ] as const;

/** Choices plus whatever a workspace already saved, so nothing goes missing. */
function choicesWith(choices: readonly string[], current: string): string[] {
  return choices.includes(current) ? [...choices] : [...choices, current];
}

/** Rows carry the stage's id (absent for new stages); array order is the position. */
const settingsFormSchema = z.object({
  currency: crmCurrencySchema,
  stages: z.array(
    z.object({
      id: saveCrmStageSchema.shape.id,
      name: saveCrmStageSchema.shape.name,
    }),
  ),
});

type SettingsFormInput = z.input<typeof settingsFormSchema>;
type SettingsFormValues = z.output<typeof settingsFormSchema>;

function formValuesFromSettings(settings: CrmSettings): SettingsFormInput {
  return {
    currency: settings.currency,
    stages: settings.stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
    })),
  };
}

export function CrmSettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("crm");
  const { data: settings } = useSuspenseQuery(
    orpc.crm.getSettings.queryOptions(),
  );
  const queryClient = useQueryClient();
  const form = useForm<SettingsFormInput, unknown, SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: formValuesFromSettings(settings),
  });
  const { fields, append, move, remove } = useFieldArray({
    control: form.control,
    name: "stages",
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const currency = useWatch({ control: form.control, name: "currency" });

  useEffect(() => {
    if (open) {
      form.reset(formValuesFromSettings(settings));
    }
  }, [form, open, settings]);

  const onSubmit = form.handleSubmit(async (values) => {
    // The list is the complete ordered set; the server applies it atomically.
    const input: SaveCrmSettingsInput = {
      currency: values.currency,
      stages: values.stages.map((stage, position) => ({
        id: stage.id,
        name: stage.name,
        position,
      })),
    };
    const [error, saved] = await safe(client.crm.updateSettings(input));
    if (!saved) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSaveTheseSettingsTryAgain")),
      });
      return;
    }
    queryClient.setQueryData(orpc.crm.getSettings.queryKey(), saved);
    // The save is a full stage-list rewrite, so the opportunities' joined
    // stageName/stagePosition may have changed; refresh them too.
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    onOpenChange(false);
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>{t("crmSettings")}</SheetTitle>
          <SheetDescription>
            {t("thePipelineStagesAndTheCurrencyOpportunityAmountsAreShow")}
          </SheetDescription>
        </SheetHeader>
        <form
          onSubmit={onSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col gap-5 p-4">
              <Field data-invalid={!!errors.currency}>
                <FieldLabel htmlFor="crm-currency">{t("currency")}</FieldLabel>
                <Select
                  value={currency}
                  onValueChange={(value) => {
                    if (value === null) return;
                    void form.setValue("currency", value, {
                      shouldDirty: true,
                    });
                  }}
                >
                  <SelectTrigger id="crm-currency" className="w-full">
                    <span>{currency}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {choicesWith(
                      currencies(t).map(([code]) => code),
                      currency,
                    ).map((code) => {
                      const label = currencies(t).find(
                        ([entry]) => entry === code,
                      )?.[1];
                      return (
                        <SelectItem key={code} value={code}>
                          {label ? `${code} · ${label}` : code}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                <FieldError errors={[errors.currency]} />
              </Field>
              <div className="flex flex-col gap-2">
                <FieldLabel>{t("stages")}</FieldLabel>
                <p className="text-[13px] text-muted-foreground">
                  {t(
                    "theColumnsOfYourPipelineFromFirstToLastAStageStillHoldin",
                  )}
                </p>
                <ul className="flex flex-col gap-2">
                  {fields.map((field, index) => (
                    <li
                      key={field.id}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5"
                    >
                      <span className="flex items-center">
                        <IconButton
                          label={t("moveStageUp", { position: index + 1 })}
                          variant="ghost"
                          size="icon-xs"
                          disabled={isSubmitting || index === 0}
                          onClick={() => move(index, index - 1)}
                        >
                          <ArrowUpIcon aria-hidden />
                        </IconButton>
                        <IconButton
                          label={t("moveStageDown", { position: index + 1 })}
                          variant="ghost"
                          size="icon-xs"
                          disabled={isSubmitting || index === fields.length - 1}
                          onClick={() => move(index, index + 1)}
                        >
                          <ArrowDownIcon aria-hidden />
                        </IconButton>
                      </span>
                      <Input
                        maxLength={CRM_STAGE_NAME_MAX_LENGTH}
                        placeholder={t("stageName")}
                        disabled={isSubmitting}
                        aria-invalid={!!errors.stages?.[index]?.name}
                        aria-label={t("stageNameTmpl", { position: index + 1 })}
                        {...form.register(`stages.${index}.name`)}
                      />
                      <IconButton
                        label={t("removeStage", { position: index + 1 })}
                        variant="ghost"
                        size="icon-xs"
                        disabled={isSubmitting}
                        onClick={() => remove(index)}
                      >
                        <Trash2Icon aria-hidden />
                      </IconButton>
                    </li>
                  ))}
                </ul>
                <FieldError errors={[errors.stages?.root ?? errors.stages]} />
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSubmitting}
                    onClick={() => append({ name: "" })}
                  >
                    <PlusIcon data-icon="inline-start" aria-hidden />

                    {t("addStage")}
                  </Button>
                </div>
              </div>
              <FieldError errors={[errors.root]} />
            </div>
          </ScrollArea>
          <SheetFooter className="border-t">
            <div className="flex w-full items-center gap-3">
              <Button type="submit" disabled={isSubmitting || !isDirty}>
                {isSubmitting ? (
                  <Loader2Icon
                    className="animate-spin"
                    data-icon="inline-start"
                    aria-hidden
                  />
                ) : null}

                {t("save")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => onOpenChange(false)}
              >
                {t("cancel")}
              </Button>
            </div>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
