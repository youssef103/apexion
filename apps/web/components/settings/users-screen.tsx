"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

export function UsersScreen() {
  const { data } = useSuspenseQuery(orpc.users.list.queryOptions());
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-users", [
    { id: "name", label: t("users.name"), locked: true },
    { id: "role", label: t("users.role") },
    { id: "actions", label: t("users.actions"), locked: true },
  ]);
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.users.list.queryKey() });

  const invite = useMutation({
    mutationFn: async () => {
      const [mutationError, result] = await safe(
        client.users.invite({ email, role }),
      );
      if (mutationError) throw mutationError;
      return result;
    },
    onSuccess: () => {
      setInviteOpen(false);
      setEmail("");
      setError(null);
      void refresh();
    },
    onError: () => setError(t("users.inviteFailed")),
  });

  const changeRole = useMutation({
    mutationFn: async (input: {
      memberId: string;
      role: "admin" | "member";
    }) => {
      const [mutationError, result] = await safe(
        client.users.updateRole(input),
      );
      if (mutationError) throw mutationError;
      return result;
    },
    onSuccess: () => refresh(),
  });

  const remove = useMutation({
    mutationFn: async (memberId: string) => {
      const [mutationError, result] = await safe(
        client.users.remove({ memberId }),
      );
      if (mutationError) throw mutationError;
      return result;
    },
    onSuccess: () => refresh(),
  });

  const visibleMembers = data.members.filter((member) => {
    const matchesRole = roleFilter === "all" || member.role === roleFilter;
    const haystack =
      `${member.name} ${member.email ?? ""} ${member.userId}`.toLowerCase();
    return matchesRole && haystack.includes(search.toLowerCase());
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("users.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("users.description")}
          </p>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          {t("users.addUser")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("users.searchPlaceholder")}
          aria-label={t("users.searchLabel")}
          className="max-w-sm"
        />
        <Select
          value={roleFilter}
          onValueChange={(value) => setRoleFilter(value ?? "all")}
        >
          <SelectTrigger
            className="w-40"
            aria-label={t("users.roleFilterLabel")}
          >
            <span>
              {roleFilter === "all"
                ? t("users.roleFilterAll")
                : t(`users.roles.${roleFilter}`)}
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("common.all")}</SelectItem>
            <SelectItem value="owner">{t("users.owner")}</SelectItem>
            <SelectItem value="admin">{t("users.admin")}</SelectItem>
            <SelectItem value="member">{t("users.member")}</SelectItem>
          </SelectContent>
        </Select>
        <ManageFieldsButton manager={cols.managerProps} className="ml-auto" />
      </div>

      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">{t("users.name")}</th>
              {cols.isVisible("role") && (
                <th className="px-4 py-3 font-medium">{t("users.role")}</th>
              )}
              <th className="px-4 py-3 font-medium">{t("users.actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visibleMembers.map((member) => (
              <tr key={member.id}>
                <td className="px-4 py-3">
                  <div className="font-medium">{member.name}</div>
                  {member.email ? (
                    <div className="text-xs text-muted-foreground">
                      {member.email}
                    </div>
                  ) : null}
                </td>
                {cols.isVisible("role") && (
                  <td className="px-4 py-3">
                    {member.role === "owner" ? (
                      <span className="text-muted-foreground">
                        {t("users.owner")}
                      </span>
                    ) : (
                      <Select
                        value={member.role}
                        onValueChange={(value) => {
                          if (value !== "admin" && value !== "member") return;
                          changeRole.mutate({
                            memberId: member.id,
                            role: value,
                          });
                        }}
                      >
                        <SelectTrigger
                          className="w-32"
                          aria-label={t("users.role")}
                        >
                          <span>{t(`users.roles.${member.role}`)}</span>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">
                            {t("users.admin")}
                          </SelectItem>
                          <SelectItem value="member">
                            {t("users.member")}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </td>
                )}
                <td className="px-4 py-3">
                  {member.role === "owner" ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (
                          window.confirm(
                            t("users.removeConfirm", { name: member.name }),
                          )
                        ) {
                          remove.mutate(member.id);
                        }
                      }}
                    >
                      {t("common.remove")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {visibleMembers.length === 0 ? (
              <tr>
                <td
                  colSpan={cols.visibleIds.length}
                  className="px-4 py-8 text-center text-muted-foreground"
                >
                  {t("users.empty")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Card>

      {data.invitations.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="border-b px-4 py-3 text-sm font-medium">
            {t("users.pendingInvitations")}
          </div>
          <div className="divide-y">
            {data.invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex items-center justify-between px-4 py-3 text-sm"
              >
                <span>{invitation.email}</span>
                <span className="text-muted-foreground">{invitation.role}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("users.addUser")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="usersscreen-email">
                {t("users.email")}
              </FieldLabel>
              <Input
                id="usersscreen-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="teammate@example.com"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="usersscreen-role">
                {t("users.role")}
              </FieldLabel>
              <Select
                value={role}
                onValueChange={(value) => {
                  if (value === "admin" || value === "member") setRole(value);
                }}
              >
                <SelectTrigger id="usersscreen-role" className="w-full">
                  <span>{t(`users.roles.${role}`)}</span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">{t("users.admin")}</SelectItem>
                  <SelectItem value="member">{t("users.member")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button
              disabled={!email || invite.isPending}
              onClick={() => invite.mutate()}
            >
              {invite.isPending
                ? t("users.sending")
                : t("users.sendInvitation")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
