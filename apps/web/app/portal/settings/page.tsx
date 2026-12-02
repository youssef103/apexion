"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";

export default function PortalSettingsPage() {
  const { data } = useSuspenseQuery(orpc.portal.me.queryOptions());
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        Account settings
      </h1>
      <Card className="p-5">
        <div className="grid max-w-xl gap-4">
          <Field>
            <FieldLabel>Email</FieldLabel>
            <Input value={data.email} readOnly />
          </Field>
          <Field>
            <FieldLabel>Language</FieldLabel>
            <Input value={data.language} readOnly />
          </Field>
          <Field>
            <FieldLabel>Invite</FieldLabel>
            <Input value={data.inviteLabel} readOnly />
          </Field>
        </div>
        <p className="mt-5 text-sm text-muted-foreground">
          To end this session, close this tab or ask the workspace owner to
          revoke your invite.
        </p>
        <Button
          variant="outline"
          className="mt-3"
          render={<a href="/portal/signout" />}
          nativeButton={false}
        >
          Sign out
        </Button>
      </Card>
    </div>
  );
}
