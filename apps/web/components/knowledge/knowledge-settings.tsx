"use client";

import {
  KNOWLEDGE_FILE_TYPES,
  KNOWLEDGE_MAX_FILE_BYTES_MAX,
  type KnowledgeBase,
  type KnowledgeSettings,
  knowledgeFileTypeSchema,
  type KnowledgeFileType,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Button,
  FieldError,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Switch,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

const SETTINGS_FAILED = "Couldn't save these settings. Try again.";

const MIB = 1024 * 1024;

/** The control reads megabytes; the API stores bytes. */
const settingsFormSchema = z.object({
  maxFileMb: z.coerce
    .number({ error: "Use a whole number of megabytes." })
    .int({ error: "Use a whole number of megabytes." })
    .min(1, { error: "The file size limit is at least 1 MB." })
    .max(KNOWLEDGE_MAX_FILE_BYTES_MAX / MIB, {
      error: "The file size limit can be at most 20 MB.",
    }),
  enabledTypes: z.array(knowledgeFileTypeSchema),
});

type SettingsFormValues = z.output<typeof settingsFormSchema>;
type SettingsFormInput = z.input<typeof settingsFormSchema>;

function formValuesFromSettings(
  settings: KnowledgeSettings,
): SettingsFormInput {
  return {
    maxFileMb: settings.maxFileBytes / MIB,
    enabledTypes: settings.enabledTypes,
  };
}

/** UI labels for the document types the knowledge base accepts. */
export const FORMAT_LABELS: Record<KnowledgeFileType, string> = {
  ".pdf": "PDF",
  ".docx": "Word",
  ".md": "Markdown",
  ".txt": "Plain text",
};

function FormatSwitch({
  type,
  checked,
  disabled,
  onChange,
}: {
  type: KnowledgeFileType;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = `knowledge-format-${type.slice(1)}`;
  return (
    <label
      htmlFor={id}
      className="flex min-h-14 items-center justify-between gap-4 rounded-lg px-3 py-2 transition-colors duration-150 hover:bg-muted/50"
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{FORMAT_LABELS[type]}</span>
        <span className="text-[13px]/snug text-muted-foreground">{type}</span>
      </span>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
    </label>
  );
}

function IntakeSaveFooter({
  isSubmitting,
  isSuccess,
  isError,
  isDirty,
}: {
  isSubmitting: boolean;
  isSuccess: boolean;
  isError: boolean;
  isDirty: boolean;
}) {
  return (
    <div className="flex items-center gap-3 p-4 md:p-5">
      <Button type="submit" disabled={isSubmitting || (!isDirty && !isError)}>
        {isSubmitting ? (
          <Loader2Icon
            className="animate-spin"
            data-icon="inline-start"
            aria-hidden
          />
        ) : isSuccess ? (
          <CheckIcon data-icon="inline-start" aria-hidden />
        ) : null}
        Save
      </Button>
      {isError ? (
        <FieldError className="break-words">{SETTINGS_FAILED}</FieldError>
      ) : null}
      <p
        className={cn(
          "ml-auto text-xs text-muted-foreground",
          isSuccess && !isDirty ? "text-emerald-700 dark:text-emerald-300" : "",
        )}
        aria-live="polite"
      >
        {isSuccess && !isDirty
          ? "Saved."
          : "Applies to new uploads and links only."}
      </p>
    </div>
  );
}

/**
 * What new uploads and link generations may bring in. It reads the settings
 * from the knowledge base query — the same one the sources list uses — and
 * never deletes or deactivates sources that are already ingested.
 */
export function IntakeSettingsSection() {
  const queryClient = useQueryClient();
  const {
    data: { settings },
  } = useSuspenseQuery(orpc.knowledge.get.queryOptions());

  const form = useForm<SettingsFormInput, unknown, SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: formValuesFromSettings(settings),
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const maxFileMb = useWatch({ control: form.control, name: "maxFileMb" });
  const enabledTypes =
    useWatch({ control: form.control, name: "enabledTypes" }) ?? [];

  const save = useMutation({
    mutationFn: async (values: SettingsFormValues) => {
      const [, saved] = await safe(
        client.knowledge.updateSettings({
          maxFileBytes: values.maxFileMb * MIB,
          enabledTypes: values.enabledTypes,
        }),
      );
      if (!saved) throw new Error(SETTINGS_FAILED);
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(
        orpc.knowledge.get.queryKey(),
        (current: KnowledgeBase | undefined) =>
          current ? { ...current, settings: saved } : current,
      );
      form.reset(formValuesFromSettings(saved));
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    save.reset();
    await save.mutateAsync(values).catch(() => undefined);
  });

  return (
    <SettingsSection
      id="knowledge-settings"
      title="Intake settings"
      description="What new uploads and links can bring in. Existing sources keep working unchanged."
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col">
        <SettingsRow
          label="File size limit"
          htmlFor="knowledge-max-file-mb"
          description="Maximum size for each new upload or linked document. The default is 10 MB."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Select
              value={String(maxFileMb)}
              onValueChange={(value) =>
                void form.setValue("maxFileMb", Number(value), {
                  shouldDirty: true,
                })
              }
            >
              <SelectTrigger id="knowledge-max-file-mb" className="h-11 w-36">
                <span className="flex items-center gap-1.5">
                  <span className="font-semibold tabular-nums">
                    {String(maxFileMb)}
                  </span>
                  <span className="text-muted-foreground">MB</span>
                </span>
              </SelectTrigger>
              <SelectContent>
                {Array.from(
                  { length: KNOWLEDGE_MAX_FILE_BYTES_MAX / MIB },
                  (_, i) => (
                    <SelectItem key={i + 1} value={String(i + 1)}>
                      {i + 1} MB
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground">per file</span>
          </div>
          <FieldError errors={[errors.maxFileMb]} />
        </SettingsRow>
        <SettingsRow
          label="File formats"
          description="Choose which formats new uploads and linked documents can use."
        >
          <div className="flex flex-col">
            <p
              className="pb-1 text-xs text-muted-foreground"
              aria-live="polite"
            >
              {enabledTypes.length} of {KNOWLEDGE_FILE_TYPES.length} formats
              enabled
            </p>
            <div className="flex flex-col divide-y divide-foreground/5">
              {KNOWLEDGE_FILE_TYPES.map((type) => (
                <FormatSwitch
                  key={type}
                  type={type}
                  checked={enabledTypes.includes(type)}
                  disabled={isSubmitting}
                  onChange={(checked) => {
                    const next = checked
                      ? [...enabledTypes, type]
                      : enabledTypes.filter((item) => item !== type);
                    void form.setValue("enabledTypes", next, {
                      shouldDirty: true,
                    });
                  }}
                />
              ))}
            </div>
          </div>
        </SettingsRow>
        <IntakeSaveFooter
          isSubmitting={isSubmitting}
          isSuccess={save.isSuccess}
          isError={save.isError}
          isDirty={isDirty}
        />
      </form>
    </SettingsSection>
  );
}
