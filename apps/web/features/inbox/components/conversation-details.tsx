"use client";

import type { ConversationSummary } from "@systemcraft/shared";
import type { ReactNode } from "react";
import { ConversationContactLink } from "@/features/inbox/components/conversation-contact-link";
import { useNow } from "@/features/inbox/components/inbox-clock";
import { VisitorAvatar } from "@/features/inbox/components/participant-avatar";
import { RelativeTime } from "@/features/inbox/components/relative-time";
import { StateBadge } from "@/features/inbox/components/state-badge";
import {
  conversationLabel,
  deviceLabel,
  displayUrl,
  handoffReasonLabel,
  languageName,
  locationLabel,
  stateDescription,
  visitorLocalTime,
} from "@/features/inbox/lib/format";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2 text-[13px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

function Unknown() {
  return <span className="text-muted-foreground">Unknown</span>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-0.5 text-sm font-semibold tracking-[-0.01em]">
        {title}
      </h3>
      <dl className="divide-y">{children}</dl>
    </section>
  );
}

export function ConversationDetails({
  conversation,
}: {
  conversation: ConversationSummary;
}) {
  const now = useNow();
  const { visitor } = conversation;
  const { details } = visitor;
  const localTime = visitorLocalTime(details.timezone, now);
  const description = stateDescription(conversation.state);

  return (
    <div className="flex flex-col gap-6 p-4">
      <div className="flex items-center gap-3 px-0.5">
        <VisitorAvatar
          visitorId={visitor.id}
          className="size-14 ring-1 ring-foreground/10"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="truncate text-sm font-semibold tracking-[-0.01em]">
            {conversationLabel(conversation)}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {locationLabel(details)}
          </p>
        </div>
      </div>
      <Section title="Visitor">
        <Row label="Location">{locationLabel(details)}</Row>
        <Row label="Local time">
          {localTime && details.timezone ? (
            <>
              {localTime}
              <span className="block text-xs text-muted-foreground">
                {details.timezone.replaceAll("_", " ")}
              </span>
            </>
          ) : (
            <Unknown />
          )}
        </Row>
        <Row label="Language">
          {details.language ? languageName(details.language) : <Unknown />}
        </Row>
        <Row label="Current page">
          {details.page ? (
            <a
              href={details.page}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {displayUrl(details.page)}
            </a>
          ) : (
            <Unknown />
          )}
        </Row>
      </Section>
      <details className="group -mt-2">
        <summary className="cursor-pointer list-none px-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          Technical details
        </summary>
        <dl className="mt-2 divide-y">
          <Row label="Device">{deviceLabel(details.device)}</Row>
          <Row label="Browser">{details.browser ?? <Unknown />}</Row>
          <Row label="System">{details.os ?? <Unknown />}</Row>
          <Row label="Came from">
            {details.referrer ? (
              displayUrl(details.referrer)
            ) : (
              <span className="text-muted-foreground">Direct visit</span>
            )}
          </Row>
          <Row label="First seen">
            <RelativeTime iso={visitor.firstSeenAt} />
          </Row>
          <Row label="Last seen">
            <RelativeTime iso={visitor.lastSeenAt} />
          </Row>
          <Row label="Visits">
            <span className="tabular-nums">{details.visitCount}</span>
          </Row>
        </dl>
      </details>
      {conversation.contactName ? (
        <Section title="Contact">
          <Row label="Name">{conversation.contactName}</Row>
          <Row label="Email">
            {conversation.contactEmail ? (
              <a
                href={`mailto:${conversation.contactEmail}`}
                className="underline-offset-4 hover:underline"
              >
                {conversation.contactEmail}
              </a>
            ) : (
              <span className="text-muted-foreground">Not given</span>
            )}
          </Row>
          <Row label="Phone">
            {conversation.contactPhone ? (
              <a
                href={`tel:${conversation.contactPhone}`}
                className="underline-offset-4 hover:underline"
              >
                {conversation.contactPhone}
              </a>
            ) : (
              <span className="text-muted-foreground">Not given</span>
            )}
          </Row>
        </Section>
      ) : null}
      <ConversationContactLink
        key={conversation.id}
        conversationId={conversation.id}
        contactId={conversation.crmContactId ?? null}
        contactName={conversation.contactName}
      />
      <Section title="Conversation">
        <Row label="State">
          <span className="flex flex-col items-start gap-1">
            <StateBadge state={conversation.state} />
            {description ? (
              <span className="text-xs text-muted-foreground">
                {description}
              </span>
            ) : null}
          </span>
        </Row>
        <Row label="Handoff reason">
          {conversation.handoffReason ? (
            handoffReasonLabel(conversation.handoffReason)
          ) : (
            <span className="text-muted-foreground">No handoff</span>
          )}
        </Row>
        <Row label="Started">
          <RelativeTime iso={conversation.createdAt} />
        </Row>
        <Row label="Last message">
          <RelativeTime iso={conversation.lastMessageAt} />
        </Row>
        {conversation.closedAt ? (
          <Row label="Closed">
            <RelativeTime iso={conversation.closedAt} />
          </Row>
        ) : null}
      </Section>
    </div>
  );
}
