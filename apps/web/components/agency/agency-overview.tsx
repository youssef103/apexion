"use client";

import { safe } from "@orpc/client";
import { useTranslations } from "next-intl";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import * as z from "zod";
import {
  createWorkspaceSchema,
  type AgencyMember,
  type CustomRole,
} from "@systemcraft/shared";
import {
  Badge,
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
import { routes } from "@/lib/routes";

type AssignableRole = { builtInRole: "admin" | "member" } | { roleId: string };
type RoleOption = { value: string; label: string; role: AssignableRole };

const builtInRoleOptions: readonly RoleOption[] = [
  { value: "admin", label: "Admin", role: { builtInRole: "admin" } },
  { value: "member", label: "Member", role: { builtInRole: "member" } },
];

const inviteSchema = z.object({
  userId: z.string().trim().min(1, { error: "Enter the user id." }),
  name: z.string().trim().min(1, { error: "Enter their name." }),
  roleKey: z.string().min(1),
});

function roleLabel(member: AgencyMember, roles: readonly CustomRole[]): string {
  if (member.builtInRole === "owner") return "Owner";
  if (member.roleId) {
    return (
      roles.find((role) => role.id === member.roleId)?.name ?? "Custom role"
    );
  }
  return member.builtInRole === "admin" ? "Admin" : "Member";
}

/** Agency home: locations, their operator accounts and audited entry. */
export function AgencyOverview() {
  const t = useTranslations("common");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: current } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const { data: workspaces } = useSuspenseQuery(
    orpc.agency.listWorkspaces.queryOptions(),
  );

  const canCreate =
    current.isSuperadmin || current.capabilities.includes("workspaces.create");
  const canManageUsers =
    current.isSuperadmin || current.capabilities.includes("users.manage");
  const canManageRoles =
    current.isSuperadmin || current.capabilities.includes("agency.manage");

  const { data: members } = useQuery({
    ...orpc.agency.listMembers.queryOptions(),
    enabled: canManageUsers,
  });
  const { data: customRoles } = useQuery({
    ...orpc.roles.list.queryOptions(),
    enabled: canManageRoles,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteUserId, setInviteUserId] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [error, setError] = useState<string | null>(null);

  const roleOptions: readonly RoleOption[] = [
    ...builtInRoleOptions,
    ...(customRoles ?? []).map((role) => ({
      value: `custom:${role.id}`,
      label: role.name,
      role: { roleId: role.id },
    })),
  ];

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: orpc.agency.listWorkspaces.queryKey(),
      }),
      queryClient.invalidateQueries({
        queryKey: orpc.agency.listMembers.queryKey(),
      }),
      queryClient.invalidateQueries({ queryKey: orpc.roles.list.queryKey() }),
    ]);
  }

  const enterWorkspace = useMutation({
    mutationFn: async (workspaceId: string) => {
      const [failure] = await safe(
        client.tenant.enterWorkspace({ workspaceId }),
      );
      if (failure) throw failure;
    },
    onSuccess: () => {
      router.push(routes.dashboard);
      router.refresh();
    },
    onError: () => setError("Couldn't open that location. Try again."),
  });

  const createWorkspace = useMutation({
    mutationFn: async () => {
      const parsed = createWorkspaceSchema.safeParse({ name: workspaceName });
      if (!parsed.success) {
        throw new Error("Enter a name for the location.");
      }
      const [failure, created] = await safe(
        client.agency.createWorkspace(parsed.data),
      );
      if (failure) throw failure;
      return created;
    },
    onSuccess: async () => {
      setCreateOpen(false);
      setWorkspaceName("");
      setError(null);
      await refresh();
    },
    onError: () => setError("Couldn't create that location. Try again."),
  });

  const inviteMember = useMutation({
    mutationFn: async () => {
      const parsed = inviteSchema.safeParse({
        userId: inviteUserId,
        name: inviteName,
        roleKey: inviteRole,
      });
      if (!parsed.success) throw new Error("Check the member details.");
      const option =
        roleOptions.find((item) => item.value === parsed.data.roleKey) ??
        builtInRoleOptions[1];
      const [failure] = await safe(
        client.agency.inviteMember({
          userId: parsed.data.userId,
          name: parsed.data.name,
          role: option.role,
        }),
      );
      if (failure) throw failure;
    },
    onSuccess: async () => {
      setInviteOpen(false);
      setInviteUserId("");
      setInviteName("");
      setInviteRole("member");
      setError(null);
      await refresh();
    },
    onError: () => setError("Couldn't add that member. Try again."),
  });

  const changeRole = useMutation({
    mutationFn: async (input: { memberId: string; role: AssignableRole }) => {
      const [failure] = await safe(client.agency.updateMemberRole(input));
      if (failure) throw failure;
    },
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: () => setError("Couldn't change that role. Try again."),
  });

  const removeMember = useMutation({
    mutationFn: async (memberId: string) => {
      const [failure] = await safe(client.agency.removeMember({ memberId }));
      if (failure) throw failure;
    },
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: () => setError("Couldn't remove that member. Try again."),
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {current.agency?.name ?? "Agency"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Locations, people and access for this agency. Opening a location is
          recorded in the audit log.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-medium">Locations</h2>
            <p className="text-xs text-muted-foreground">
              {workspaces.length}{" "}
              {workspaces.length === 1 ? "location" : "locations"}
            </p>
          </div>
          {canCreate ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              Add location
            </Button>
          ) : null}
        </div>
        {workspaces.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No locations yet.
          </p>
        ) : (
          <ul className="divide-y">
            {workspaces.map((workspace) => (
              <li
                key={workspace.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {workspace.name}
                </span>
                <Badge variant="outline">Location</Badge>
                {(current.isSuperadmin ||
                  current.capabilities.includes("workspaces.access")) && (
                  <Button
                    size="sm"
                    disabled={enterWorkspace.isPending}
                    aria-label={`Open location ${workspace.name}`}
                    onClick={() => enterWorkspace.mutate(workspace.id)}
                  >
                    Open location
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canManageUsers ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <div>
              <h2 className="text-sm font-medium">People</h2>
              <p className="text-xs text-muted-foreground">
                Agency members and their roles.
              </p>
            </div>
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              Add member
            </Button>
          </div>
          <ul className="divide-y">
            {members?.owner ? (
              <li className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {members.owner.name}
                </span>
                <span className="text-xs text-muted-foreground">Owner</span>
              </li>
            ) : null}
            {(members?.members ?? []).map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <span className="min-w-0 flex-1 truncate text-sm">
                  {member.name}
                </span>
                {member.builtInRole === "owner" ? (
                  <span className="text-xs text-muted-foreground">Owner</span>
                ) : (
                  <Select
                    value={
                      member.roleId
                        ? `custom:${member.roleId}`
                        : member.builtInRole
                    }
                    onValueChange={(value) => {
                      const option = roleOptions.find(
                        (item) => item.value === value,
                      );
                      if (option) {
                        changeRole.mutate({
                          memberId: member.id,
                          role: option.role,
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      className="w-32"
                      aria-label={`Role for ${member.name}`}
                    >
                      <span>{roleLabel(member, customRoles ?? [])}</span>
                    </SelectTrigger>
                    <SelectContent>
                      {roleOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {member.builtInRole === "owner" ? null : (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${member.name} from the agency`}
                    onClick={() => {
                      if (
                        window.confirm(`Remove ${member.name} from the agency?`)
                      ) {
                        removeMember.mutate(member.id);
                      }
                    }}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a location</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="agencyoverview-locationname">
              Location name
            </FieldLabel>
            <Input
              id="agencyoverview-locationname"
              value={workspaceName}
              onChange={(event) => setWorkspaceName(event.target.value)}
              placeholder="West coast office"
            />
          </Field>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("cancel")}
            </DialogClose>
            <Button
              disabled={!workspaceName.trim() || createWorkspace.isPending}
              onClick={() => createWorkspace.mutate()}
            >
              {createWorkspace.isPending ? "Adding…" : "Add location"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a member</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="agencyoverview-userid">User id</FieldLabel>
              <Input
                id="agencyoverview-userid"
                value={inviteUserId}
                onChange={(event) => setInviteUserId(event.target.value)}
                placeholder="Neon Auth user id"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="agencyoverview-name">Name</FieldLabel>
              <Input
                id="agencyoverview-name"
                value={inviteName}
                onChange={(event) => setInviteName(event.target.value)}
                placeholder="Their name"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="agencyoverview-role">Role</FieldLabel>
              <Select
                value={inviteRole}
                onValueChange={(value) => {
                  if (value) setInviteRole(value);
                }}
              >
                <SelectTrigger id="agencyoverview-role" className="w-full">
                  <span>
                    {roleOptions.find((item) => item.value === inviteRole)
                      ?.label ?? "Member"}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {roleOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("cancel")}
            </DialogClose>
            <Button
              disabled={
                !inviteUserId.trim() ||
                !inviteName.trim() ||
                inviteMember.isPending
              }
              onClick={() => inviteMember.mutate()}
            >
              {inviteMember.isPending ? "Adding…" : "Add member"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
