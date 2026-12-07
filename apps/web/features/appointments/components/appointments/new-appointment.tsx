"use client";

import {
  ownerCreateAppointmentSchema,
  type AppointmentType,
} from "@systemcraft/shared";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@systemcraft/design-system/components";
import { SettingsSection } from "@/components/dashboard/settings-section";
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

export function NewAppointmentSection() {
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
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("newAppointment.failed"),
      );
    }
  }

  return (
    <SettingsSection
      id="new-appointment"
      title={t("newAppointment.title")}
      description={t("newAppointment.description")}
    >
      <form onSubmit={submit} className="grid gap-3 p-4 md:grid-cols-2 md:p-5">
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
    </SettingsSection>
  );
}
