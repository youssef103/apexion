"use client";

import {
  ownerCreateAppointmentSchema,
  type AppointmentType,
} from "@systemcraft/shared";
import { toast } from "sonner";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

function TypeOptions({ types }: { types: AppointmentType[] }) {
  return types
    .filter((type) => type.status === "active")
    .map((type) => (
      <option key={type.id} value={type.id}>
        {type.title} · {type.durationMinutes} min
      </option>
    ));
}

/** The booking form for a visitor, created from the dashboard. */
export function NewAppointmentForm({ onCreated }: { onCreated?: () => void }) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const {
    data: { types },
  } = useSuspenseQuery(orpc.appointments.listTypes.queryOptions());
  const [typeId, setTypeId] = useState(
    types.find((type) => type.status === "active")?.id ?? "",
  );
  const [start, setStart] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [contactId, setContactId] = useState("");
  const [opportunityId, setOpportunityId] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = ownerCreateAppointmentSchema.safeParse({
      typeId,
      start: start ? new Date(start).toISOString() : "",
      name,
      email,
      notes: notes.trim() || undefined,
      internalNotes: internalNotes.trim() || undefined,
      contactId: contactId.trim() || undefined,
      opportunityId: opportunityId.trim() || undefined,
    });
    if (!parsed.success) {
      setMessage(
        parsed.error.issues[0]?.message ?? t("newAppointment.invalid"),
      );
      return;
    }
    try {
      await client.appointments.createAppointment(parsed.data);
      void queryClient.invalidateQueries({
        queryKey: orpc.appointments.listAppointments.key(),
      });
      setMessage(t("newAppointment.created"));
      setName("");
      setEmail("");
      setNotes("");
      setInternalNotes("");
      setContactId("");
      setOpportunityId("");
      onCreated?.();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("newAppointment.failed"),
      );
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.type")}
        <select
          className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
          value={typeId}
          onChange={(event) => setTypeId(event.target.value)}
        >
          <TypeOptions types={types} />
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.start")}
        <input
          type="datetime-local"
          className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.name")}
        <input
          className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.email")}
        <input
          type="email"
          className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.visitorNotes")}
        <textarea
          className="min-h-20 rounded-lg border bg-background px-3 py-2 text-sm font-normal"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.internalNotes")}
        <textarea
          className="min-h-20 rounded-lg border bg-background px-3 py-2 text-sm font-normal"
          value={internalNotes}
          onChange={(event) => setInternalNotes(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.contactId")}
        <input
          className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
          placeholder={t("newAppointment.uuidPlaceholder")}
          value={contactId}
          onChange={(event) => setContactId(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">
        {t("newAppointment.opportunityId")}
        <input
          className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
          placeholder={t("newAppointment.uuidPlaceholder")}
          value={opportunityId}
          onChange={(event) => setOpportunityId(event.target.value)}
        />
      </label>
      <div className="flex items-center gap-3 md:col-span-2">
        <Button type="submit">{t("newAppointment.create")}</Button>
        {message ? (
          <p className="text-sm text-muted-foreground">{message}</p>
        ) : null}
      </div>
    </form>
  );
}

export function NewAppointmentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("appointments");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("newAppointment.title")}</DialogTitle>
          <DialogDescription>
            {t("newAppointment.description")}
          </DialogDescription>
        </DialogHeader>
        <NewAppointmentForm
          onCreated={() => {
            toast.success(t("newAppointment.created"));
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
