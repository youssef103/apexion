"use client";

import { safe } from "@orpc/client";
import { useTranslations } from "next-intl";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  builtInCapabilities,
  capabilitySchema,
  createCustomRoleSchema,
  featureFlagSchema,
  type Capability,
  type CustomRole,
} from "@systemcraft/shared";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

const capabilityLabels: Record<Capability, string> = {
  "agency.manage": "Agency management",
  "billing.manage": "Billing",
  "integrations.manage": "Integrations",
  "users.manage": "Users",
  "settings.manage": "Settings",
  "features.manage": "Features",
  "workspaces.create": "Create locations",
  "workspaces.access": "Open locations",
  "conversations.manage": "Conversations",
  "reports.view": "Reports",
  "platform.manage": "Platform administration",
};

const capabilities: readonly Capability[] = capabilitySchema.options.filter(
  (capability) => capability !== "platform.manage",
);

function Capabilities({ items }: { items: readonly Capability[] }) {
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">No capabilities</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((capability) => (
        <Badge key={capability} variant="secondary">
          {capabilityLabels[capability]}
        </Badge>
      ))}
    </div>
  );
}

function RoleCard({
  name,
  description,
  items,
  actions,
}: {
  name: string;
  description: string;
  items: readonly Capability[];
  actions?: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">{name}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {actions}
      </div>
      <Capabilities items={items} />
    </Card>
  );
}

/** Built-in roles, custom agency roles and the feature-default summary. */
export function RolesScreen() {
  const t = useTranslations("common");
  const queryClient = useQueryClient();
  const { data: current } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const canManage =
    current.isSuperadmin || current.capabilities.includes("agency.manage");
  const { data: roles, isError: rolesError } = useQuery({
    ...orpc.roles.list.queryOptions(),
    enabled: canManage,
  });

  const [editing, setEditing] = useState<CustomRole | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<readonly Capability[]>([]);
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setCreating(true);
    setEditing(null);
    setName("");
    setSelected([]);
    setError(null);
  }

  function openEdit(role: CustomRole) {
    setCreating(false);
    setEditing(role);
    setName(role.name);
    setSelected(role.capabilities);
    setError(null);
  }

  function closeDialog() {
    setCreating(false);
    setEditing(null);
    setError(null);
  }

  function toggle(capability: Capability, checked: boolean) {
    setSelected((currentSelected) =>
      checked
        ? [...currentSelected, capability]
        : currentSelected.filter((item) => item !== capability),
    );
  }

  async function refresh() {
    await queryClient.invalidateQueries({
      queryKey: orpc.roles.list.queryKey(),
    });
  }

  const save = useMutation({
    mutationFn: async () => {
      const parsed = createCustomRoleSchema.safeParse({
        name,
        capabilities: [...selected],
      });
      if (!parsed.success) throw new Error("Check the role details.");
      if (editing) {
        const [failure] = await safe(
          client.roles.update({
            roleId: editing.id,
            name: parsed.data.name,
            capabilities: parsed.data.capabilities,
          }),
        );
        if (failure) throw failure;
        return;
      }
      const [failure] = await safe(client.roles.create(parsed.data));
      if (failure) throw failure;
    },
    onSuccess: async () => {
      closeDialog();
      await refresh();
    },
    onError: () => setError("Couldn't save that role. Try again."),
  });

  const remove = useMutation({
    mutationFn: async (roleId: string) => {
      const [failure] = await safe(client.roles.delete({ roleId }));
      if (failure) throw failure;
    },
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: () => setError("Couldn't delete that role. Try again."),
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          Roles and permissions
        </h1>
        <p className="text-sm text-muted-foreground">
          Built-in roles are fixed. Custom roles grant a chosen set of
          capabilities to agency members.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Built-in roles</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {(["owner", "admin", "member"] as const).map((role) => (
            <RoleCard
              key={role}
              name={
                role === "owner"
                  ? "Owner"
                  : role === "admin"
                    ? "Admin"
                    : "Member"
              }
              description={
                role === "owner"
                  ? "Runs the agency. This role can't be changed."
                  : role === "admin"
                    ? "Helps manage locations and people."
                    : "Works in assigned locations."
              }
              items={builtInCapabilities[role]}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">Custom roles</h2>
            <p className="text-xs text-muted-foreground">
              Only an agency owner can create, change or remove these.
            </p>
          </div>
          {canManage ? (
            <Button size="sm" onClick={openCreate}>
              Add role
            </Button>
          ) : null}
        </div>
        {!canManage ? (
          <Card className="p-4 text-sm text-muted-foreground">
            Custom roles are visible to agency owners.
          </Card>
        ) : rolesError ? (
          <Card className="p-4 text-sm text-muted-foreground" role="alert">
            We couldn&apos;t load roles. Try again in a moment.
          </Card>
        ) : (roles ?? []).length === 0 ? (
          <Card className="p-4 text-sm text-muted-foreground">
            No custom roles yet.
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {(roles ?? []).map((role) => (
              <RoleCard
                key={role.id}
                name={role.name}
                description="Custom agency role"
                items={role.capabilities}
                actions={
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openEdit(role)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`Delete the ${role.name} role?`)) {
                          remove.mutate(role.id);
                        }
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                }
              />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Feature defaults</h2>
        <Card className="p-4 text-sm text-muted-foreground">
          New locations start with all {featureFlagSchema.options.length}{" "}
          features on. Owners switch features off for their own location in
          Features settings. There is no agency-wide override yet.
        </Card>
      </section>

      <Dialog
        open={creating || editing !== null}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit role" : "Add a role"}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="rolesscreen-rolename">Role name</FieldLabel>
              <Input
                id="rolesscreen-rolename"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Support lead"
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Capabilities</legend>
              {capabilities.map((capability) => (
                <label
                  key={capability}
                  className="flex items-center gap-2 text-sm"
                >
                  <Checkbox
                    checked={selected.includes(capability)}
                    onCheckedChange={(checked) =>
                      toggle(capability, checked === true)
                    }
                    aria-label={capabilityLabels[capability]}
                  />
                  {capabilityLabels[capability]}
                </label>
              ))}
            </fieldset>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("cancel")}
            </DialogClose>
            <Button
              disabled={!name.trim() || save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? "Saving…" : "Save role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
