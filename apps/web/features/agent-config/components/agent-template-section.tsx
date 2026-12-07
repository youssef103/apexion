"use client";

import type {
  UpdateVoiceAiConfigInput,
  VoiceAiConfig,
} from "@systemcraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import {
  AGENT_TEMPLATES,
  mergeVoiceTemplate,
  parseImportedAgentTemplate,
  type AgentTemplate,
} from "@/features/agent-config/lib/agent-templates";

function toVoiceInput(config: VoiceAiConfig): UpdateVoiceAiConfigInput {
  return {
    agentName: config.agentName,
    voiceProvider: config.voiceProvider,
    voiceId: config.voiceId,
    voiceModel: config.voiceModel,
    model: config.model,
    languages: config.languages,
    timezone: config.timezone,
    prompt: config.prompt,
    welcomeMessage: config.welcomeMessage,
    whoSpeaksFirst: config.whoSpeaksFirst,
    pauseBeforeSpeakingSeconds: config.pauseBeforeSpeakingSeconds,
    knowledgeBaseId: config.knowledgeBaseId,
    actions: config.actions,
    postCall: config.postCall,
    reporting: config.reporting,
    outbound: config.outbound,
    advanced: config.advanced,
  };
}

export function AgentTemplateSection() {
  const t = useTranslations("agentConfig");
  const queryClient = useQueryClient();
  const [applied, setApplied] = useState<string | null>(null);
  const [importedTemplates, setImportedTemplates] = useState<AgentTemplate[]>(
    [],
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const voice = useQuery(orpc.voiceAi.get.queryOptions());
  const apply = useMutation({
    mutationFn: (template: AgentTemplate) => {
      if (!voice.data) throw new Error("Voice settings are not ready.");
      return client.voiceAi.update(
        mergeVoiceTemplate(toVoiceInput(voice.data), template),
      );
    },
    onSuccess: (saved, template) => {
      queryClient.setQueryData(orpc.voiceAi.get.queryKey(), saved);
      setApplied(template.id);
    },
  });
  const templates = [...AGENT_TEMPLATES, ...importedTemplates];

  async function importTemplate(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = parseImportedAgentTemplate(JSON.parse(await file.text()));
      if (parsed) setImportedTemplates((current) => [...current, parsed]);
    } catch {
      // The visible list remains unchanged for malformed imports.
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15">
          <SparklesIcon className="size-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-semibold">{t("templates.title")}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {t("templates.description")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => void importTemplate(event.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInput.current?.click()}
        >
          {t("templates.import")}
        </Button>
        <span className="self-center text-xs text-muted-foreground">
          {t("templates.importHint")}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/dashboard/reports/agent-report" />}
        >
          {t("templates.agentReport")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/dashboard/reports/call-report" />}
        >
          {t("templates.callReport")}
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {templates.map((template) => {
          const isApplying =
            apply.isPending && apply.variables?.id === template.id;
          const isApplied = applied === template.id;
          const label = template.id.startsWith("imported-")
            ? template.name
            : t(`templates.${template.id}.name`);
          const description = template.id.startsWith("imported-")
            ? template.description
            : t(`templates.${template.id}.description`);
          return (
            <div
              key={template.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-foreground/10 p-4"
            >
              <div>
                <h3 className="font-medium">{label}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {description}
                </p>
              </div>
              <Button
                type="button"
                variant={isApplied ? "secondary" : "outline"}
                size="sm"
                disabled={!voice.data || apply.isPending}
                onClick={() => apply.mutate(template)}
              >
                {isApplying ? (
                  <Loader2Icon
                    className="animate-spin"
                    data-icon="inline-start"
                    aria-hidden
                  />
                ) : isApplied ? (
                  <CheckIcon data-icon="inline-start" aria-hidden />
                ) : null}
                {isApplied ? t("templates.applied") : t("templates.apply")}
              </Button>
            </div>
          );
        })}
      </div>
      {apply.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("templates.failed")}
        </p>
      ) : null}
    </section>
  );
}
