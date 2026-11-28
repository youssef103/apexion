"use client";
import { useTranslations } from "next-intl";

import { Avatar, AvatarFallback } from "@systemcraft/design-system/components";
import type { CrmContact } from "@systemcraft/shared";

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
}

/**
 * A compact contact summary used side by side in the duplicates screen: the
 * pair list and the merge comparison header both render it.
 */
export function ContactMiniCard({
  contact,
  caption,
}: {
  contact: CrmContact;
  /** A one-line role note under the name, e.g. which record stays. */
  caption?: string;
}) {
  const t = useTranslations("crm");
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl p-3 ring-1 ring-foreground/10">
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar className="size-8 shrink-0 ring-1 ring-foreground/10">
          <AvatarFallback>{initialsOf(contact.name)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{contact.name}</span>
          {caption ? (
            <span className="text-xs text-muted-foreground">{caption}</span>
          ) : null}
        </div>
      </div>
      <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {contact.companyName ? (
          <li className="truncate">{contact.companyName}</li>
        ) : null}
        <li className="truncate">{contact.emails[0]?.value ?? t("noEmail")}</li>
        <li>
          {contact.phones.length} phone
          {contact.phones.length === 1 ? "" : "s"}, {contact.tags.length} tag
          {contact.tags.length === 1 ? "" : "s"}
        </li>
      </ul>
    </div>
  );
}
