"use client";

import { safe } from "@orpc/client";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { LinkIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import {
  createPortalInviteSchema,
  type CreatePortalInviteInput,
  type CreatePortalFileUploadInput,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";

/** Owner-side management for the native Client Portal. */
export function PortalOwnerPanel({ objectId }: { objectId: string }) {
  const t = useTranslations("sites");
  const [tab, setTab] = useState("invites");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { data: invites } = useSuspenseQuery(
    orpc.portal.invites.queryOptions({ input: { id: objectId } }),
  );
  const { data: files } = useSuspenseQuery(
    orpc.portal.files.queryOptions({ input: { id: objectId } }),
  );
  const { data: object } = useSuspenseQuery(
    orpc.sites.get.queryOptions({ input: { id: objectId } }),
  );
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.portal.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.sites.key() }),
    ]);
  const inviteForm = useForm<CreatePortalInviteInput>({
    resolver: zodResolver(createPortalInviteSchema),
    defaultValues: { objectId, label: "", email: "" },
  });
  const settings =
    object.document.kind === "clientPortal" ? object.document : null;
  const [brandColor, setBrandColor] = useState(() => {
    if (settings?.branding?.color) return settings.branding.color;
    if (typeof window === "undefined") return "";
    return getComputedStyle(document.documentElement)
      .getPropertyValue("--brand")
      .trim();
  });
  const [brandName, setBrandName] = useState(settings?.branding?.name ?? "");
  const [language, setLanguage] = useState(settings?.language ?? "en");
  const [showChat, setShowChat] = useState(settings?.chatWidget ?? true);

  const createInvite = useMutation({
    mutationFn: async (values: CreatePortalInviteInput) => {
      const [err, created] = await safe(client.portal.createInvite(values));
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      inviteForm.reset({ objectId, label: "", email: "" });
      await navigator.clipboard?.writeText(
        `${window.location.origin}${created.url}`,
      );
      setCopied(true);
      await refresh();
    },
    onError: (err: Error) => setError(err.message),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => client.portal.revokeInvite({ id }),
    onSuccess: refresh,
    onError: (err: Error) => setError(err.message),
  });
  const deleteFile = useMutation({
    mutationFn: (id: string) => client.portal.deleteFile({ id }),
    onSuccess: refresh,
    onError: (err: Error) => setError(err.message),
  });
  const saveSettings = useMutation({
    mutationFn: () =>
      client.portal.updateSettings({
        objectId,
        branding: { color: brandColor, name: brandName },
        language,
        showChatWidget: showChat,
      }),
    onSuccess: refresh,
    onError: (err: Error) => setError(err.message),
  });

  const upload = async (file: File) => {
    setError(null);
    const [err, prepared] = await safe(
      client.portal.createFileUpload({
        objectId,
        name: file.name,
        mime: (file.type ||
          "application/pdf") as CreatePortalFileUploadInput["mime"],
        size: file.size,
      }),
    );
    if (err) return setError(err.message);
    const put = await fetch(prepared.uploadUrl, {
      method: "PUT",
      headers: prepared.headers,
      body: file,
    });
    if (!put.ok) return setError(t("portal.uploadFailed"));
    const [confirmError] = await safe(
      client.portal.confirmFileUpload({
        objectId,
        key: prepared.key,
        name: file.name,
        mime: (file.type ||
          "application/pdf") as CreatePortalFileUploadInput["mime"],
        size: file.size,
      }),
    );
    if (confirmError) setError(confirmError.message);
    else await refresh();
  };

  return (
    <Card className="p-5">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="invites">{t("portal.invites")}</TabsTrigger>
          <TabsTrigger value="files">{t("portal.files")}</TabsTrigger>
          <TabsTrigger value="settings">{t("common.settings")}</TabsTrigger>
        </TabsList>
        {error ? (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <TabsContent value="invites">
          <form
            className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-[1fr_1.4fr_auto]"
            onSubmit={inviteForm.handleSubmit((values) =>
              createInvite.mutate(values),
            )}
          >
            <Field>
              <FieldLabel htmlFor="portalownerpanel-invitename">
                {t("portal.inviteName")}
              </FieldLabel>
              <Input
                id="portalownerpanel-invitename"
                placeholder="Acme team"
                {...inviteForm.register("label")}
              />
              <FieldError>
                {inviteForm.formState.errors.label?.message}
              </FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="portalownerpanel-clientemail">
                {t("portal.clientEmail")}
              </FieldLabel>
              <Input
                id="portalownerpanel-clientemail"
                type="email"
                placeholder="client@example.com"
                {...inviteForm.register("email")}
              />
              <FieldError>
                {inviteForm.formState.errors.email?.message}
              </FieldError>
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={createInvite.isPending}>
                <LinkIcon className="size-4" />{" "}
                {createInvite.isPending
                  ? t("common.creating")
                  : t("portal.createLink")}
              </Button>
            </div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            {copied ? t("portal.linkCopied") : t("portal.linkNote")}
          </p>
          <div className="mt-4 divide-y rounded-md border">
            {invites.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {t("portal.noInvites")}
              </p>
            ) : null}
            {invites.map((invite) => (
              <div
                key={invite.id}
                className="flex flex-wrap items-center gap-3 p-3 text-sm"
              >
                <div className="mr-auto">
                  <p className="font-medium">{invite.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {invite.email}
                  </p>
                </div>
                {invite.revokedAt ? (
                  <Badge variant="outline">{t("portal.revoked")}</Badge>
                ) : (
                  <Badge variant="secondary">{t("portal.active")}</Badge>
                )}
                <Badge variant="outline">{t("portal.linkOnce")}</Badge>
                {!invite.revokedAt ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => revoke.mutate(invite.id)}
                  >
                    {t("portal.revoke")}
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="files">
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
              event.target.value = "";
            }}
          />
          <Button className="mt-4" onClick={() => fileInput.current?.click()}>
            <UploadIcon className="size-4" /> {t("portal.uploadFile")}
          </Button>
          <div className="mt-4 divide-y rounded-md border">
            {files.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {t("portal.noFiles")}
              </p>
            ) : null}
            {files.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-3 p-3 text-sm"
              >
                <span className="mr-auto truncate">{file.name}</span>
                <a
                  className="text-brand hover:underline"
                  href={file.downloadUrl}
                >
                  {t("portal.download")}
                </a>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => deleteFile.mutate(file.id)}
                  aria-label={t("portal.deleteFile")}
                >
                  <Trash2Icon className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="settings">
          <div className="mt-4 grid max-w-xl gap-4">
            <Field>
              <FieldLabel htmlFor="portalownerpanel-portalname">
                {t("portal.portalName")}
              </FieldLabel>
              <Input
                id="portalownerpanel-portalname"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="portalownerpanel-brandcolor">
                {t("portal.brandColor")}
              </FieldLabel>
              <Input
                id="portalownerpanel-brandcolor"
                type="color"
                value={brandColor || undefined}
                onChange={(e) => setBrandColor(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="portalownerpanel-language">
                {t("portal.language")}
              </FieldLabel>
              <Input
                id="portalownerpanel-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              />
            </Field>
            <label className="flex items-center justify-between text-sm">
              <span>{t("portal.showChat")}</span>
              <Switch checked={showChat} onCheckedChange={setShowChat} />
            </label>
            <Button
              className="w-fit"
              onClick={() => saveSettings.mutate()}
              disabled={saveSettings.isPending}
            >
              {t("portal.saveSettings")}
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            {t("portal.mobilePlanned")}
          </p>
        </TabsContent>
      </Tabs>
    </Card>
  );
}
