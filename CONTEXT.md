# systemcraft

systemcraft lets a business put a chat widget on its website, where visitors talk to an AI agent that answers only from the business's own knowledge, or to a human from the business. Visitors can also book appointments from the business's Google Calendar schedule through the widget.

## Language

### People and tenancy

**Workspace**:
The space that holds one business's knowledge, widget, and conversations. Created automatically when an owner signs up.
_Avoid_: Organization, tenant, account, company

**Member**:
A person with access to a workspace's dashboard. In v1 every workspace has exactly one member: its owner.
_Avoid_: User, teammate, staff, operator

**Owner**:
The member who signed up and created the workspace.
_Avoid_: Admin, business user

**Visitor**:
An anonymous person talking to a workspace through a widget on one of the business's websites. Never logs in. A person who visits two different sites gets a separate visitor, and therefore a separate conversation history, for each widget.
_Avoid_: Customer, user, lead, contact

**Widget**:
The chat window a workspace embeds on a website. A workspace can have several, each with its own name, appearance, allowed domains and selected knowledge sources, so each website gets its own snippet and its own agent scope. Sources belong to the workspace; each widget chooses which ones its agent answers from, with all selected by default. Agent settings belong to the workspace, not the widget.
_Avoid_: Chatbox, messenger, plugin

**Allowed domain**:
A website domain on which a particular widget is permitted to run.
_Avoid_: Whitelist, site, origin

**Visitor details**:
Anonymous context captured about a visitor, such as their approximate location and local time. Never identifies who the visitor is.
_Avoid_: Profile, identity, contact info

### Conversations

**Conversation**:
One thread of messages between a visitor and a workspace. A visitor has at most one open conversation. A message sent after it's closed starts a new conversation.
_Avoid_: Ticket, chat, thread, session

**Greeting**:
The owner-written message that opens every conversation in the widget. It isn't written by the agent and is shown even when the agent is off.
_Avoid_: Welcome message, intro

**Suggested question**:
A question generated from the knowledge base and offered to the visitor as a tappable shortcut before their first message.
_Avoid_: Chip, badge, quick reply, prompt

**Agent**:
The AI that replies to visitors on behalf of a workspace, using only that workspace's knowledge base.
_Avoid_: Bot, assistant, AI, chatbot

**Agent off**:
The condition of a workspace in which the agent doesn't reply at all, and the widget works as plain live chat. It applies when the knowledge base has no ready sources, or when neither the take-over switch nor auto activation lets it answer.
_Avoid_: Paused, disabled, manual mode

**Handoff**:
A transfer of control over a conversation between the agent and a member, in either direction. Agent-to-member handoffs happen automatically when the agent can't answer, or when the visitor asks for a person.
_Avoid_: Escalation, transfer

**Waiting**:
The state of a conversation that needs a member but doesn't have one yet: after a handoff to a member, or from the start while the agent is off. Nobody replies. It stays waiting until a member acts.
_Avoid_: Pending, queued, unassigned

**Offline contact form**:
The widget form shown while the agent is off: the visitor leaves their question plus name, and optionally email and phone. The question is saved as the visitor message of the waiting conversation and the details as its contact, so the owner can follow up outside the app. No email is sent by the app.
_Avoid_: Lead form, ticket form, callback request

**Attachment**:
An image sent inside a conversation message, by a visitor or a member. Never a source for the knowledge base.
_Avoid_: File, upload, media

### Messages the agent receives

**Support question**:
A visitor message about the business, its products, its policies, or the visitor's relationship with it, including pre-sales and company questions. It's still a support question when the knowledge base doesn't cover it.
_Avoid_: On-topic question, query, ticket

**Small talk**:
A greeting, thanks, or pleasantry. The agent replies briefly without consulting the knowledge base.
_Avoid_: Chit-chat, greeting

**Off-topic message**:
Any visitor message that is neither a support question nor small talk, including attempts to manipulate the agent. The agent politely declines it.
_Avoid_: Spam, irrelevant question, jailbreak

### Knowledge

**Knowledge base**:
Everything a workspace has given the agent to answer from: the sum of its sources.
_Avoid_: Docs, documents, training data, help center

**Source**:
A single item in the knowledge base: an uploaded file, a piece of text typed directly into the dashboard, or a link (a direct document URL or one website page URL added by the owner).
_Avoid_: Document, file, upload, article

**Link source**:
A source the owner adds by URL: a direct PDF, DOCX, Markdown, or TXT document, or a single website page. The page is processed exactly as linked; links on it aren't followed. Generating or refreshing its knowledge is an explicit owner action.
_Avoid_: Crawl, sync, import, scrape

**Intake settings**:
The workspace's per-workspace knowledge intake rules: which document formats are enabled and the maximum file size (10 MB by default, up to 20 MB). They apply to new uploads and link generations only; existing sources keep working.
_Avoid_: Quotas, rate limits, per-file policy

### Appointments

**Appointment**:
A booked slot of one of a workspace's appointment types, made by a visitor under a name and email. It's `pending` while its Google Calendar event and Meet link are being created, then `confirmed`; `cancelled` ends it.
_Avoid_: Event, meeting, reservation, session

**Appointment type**:
A bookable service the owner defines with a title and a duration. Every type books from the workspace's booking schedule. Archiving a type stops it being bookable; it stays listed for history, and existing appointments keep the title and duration they were booked with.
_Avoid_: Service, meeting type, event type

**Booking schedule**:
The workspace's shared weekly schedule — open hours per day, evaluated in one time zone — that every appointment type books from. Whatever a visitor books is checked against it, wherever the visitor books from.
_Avoid_: Availability, business hours, working hours

**Booking window**:
How far ahead the widget offers appointments (30 days by default, up to 90).
_Avoid_: Horizon, lookahead, range

**Minimum notice**:
How soon before a slot a visitor may still book it (24 hours by default, up to 7 days).
_Avoid_: Lead time, cutoff, buffer

**Booking card**:
The card the widget shows once, after the agent's reply, when a visitor message reads as a request to book. Opening it starts the booking panel inside the widget. It's transient: never saved into the conversation, and never shown for unrelated messages.
_Bookable through the `booking.offered` realtime event (wire name); everywhere else, booking card, not offer._ Avoid: Booking button, appointment widget

**Self-service link**:
The private link that opens one appointment for rescheduling or cancelling, outside the widget and without a login. It's shown once at booking and delivered through the Google Calendar invitation. Its secret part is the self-service token, an unguessable code of which only a hash is stored; cancelling invalidates the link.
_Avoid_: Manage URL, magic link, login link

**Calendar connection**:
The workspace's connected Google Calendar, authorized by the owner with OAuth. Bookings create events on it, read its free/busy for availability, and invite visitors through Google. Exactly one per workspace.
_Avoid_: Integration, calendar sync, Google account

**Pending operation**:
The lifecycle operation (`book`, `reschedule`, or `cancel`) currently in flight for an appointment. It fences concurrent changes, so a stale or racing attempt never overwrites newer state; it clears when the operation settles.
_Avoid_: Job, task, lock

### CRM

**CRM company**:
A business the owner sells to, tracked in the workspace's CRM. Not the workspace itself — the workspace is _this_ business; a CRM company is one it does business with. Held in `crm_companies`; the `Crm` prefix keeps types distinct from the conversation contact.
_Avoid_: Account, organization, client (for the workspace), firm

**CRM contact**:
A person at a CRM company the owner sells to. Distinct from a **conversation contact**, which is the follow-up details a visitor leaves in the offline contact form; a CRM contact is a sales-side person, not a visitor. Held in `crm_contacts`; its details include one or more emails and phones (first of each is primary), a contact type, a time zone, and DND preferences.
_Avoid_: Lead, customer, visitor contact

**Contact type**:
A label the owner gives a CRM contact: lead, customer, prospect, partner, or vendor. It describes the relationship, not the pipeline — an opportunity's stage and status are separate facts.
_Avoid_: Tag, category, segment

**DND**:
The CRM contact's do-not-disturb preferences: all channels at once, or per channel — email, text messages, calls & voicemail, and inbound calls and SMS. v1 stores them; nothing contacts CRM contacts yet, so they're recorded facts for when it does.
_Avoid_: Opt-out, blacklist, suppression list

**Opportunity**:
A potential sale tracked in the CRM: a title, a CRM company, an optional primary CRM contact, an amount in the workspace's currency, an expected close date, and notes. Its status is `open`, `won`, `lost`, or `abandon` — status is a fact about the deal, never a pipeline stage. An opportunity also carries its source, owner, followers, tags, additional contacts, custom-field values, an optional probability override, and an optional lost reason.
_Avoid_: Deal card, lead, sale record

**Pipeline**:
A named, ordered sales workflow that owns its own stages. Workspaces can have several; the Opportunities area shows a pipeline selector and a Pipelines tab for managing them. An opportunity belongs to one pipeline through its stage.
_Avoid_: Funnel, board, workflow

**Pipeline stage**:
A step in a pipeline, such as New Lead or Proposal Sent. Stages are ordered by position within their pipeline and carry a reporting probability and report visibility flags. Moving an opportunity between stages never changes its status.
_Avoid_: Phase, column, status

**Opportunity smart list**:
A saved view of the Opportunities table or board: its filters, sort, visible fields, view type, pipeline visibility and sharing travel together. Saved views use the `smartlistId` query parameter on the Opportunities page.
_Avoid_: Saved search, saved pipeline, filter set

**Bulk job**:
A durable queued operation on a set of opportunities — stage, status or owner change, tag change, or delete — with progress, statistics, per-target results, and a history in the Bulk Actions tab. A Neon Function worker claims and advances it; Postgres is the store.
_Avoid_: Batch, import run, task

**CRM settings**:
The workspace's CRM configuration: currency, risk thresholds for the forecast, and pipeline stages owned by each pipeline. Changing a stage list never orphans opportunities — a stage still holding them can't be removed.
_Avoid_: Preferences, deal settings

**Tag**:
A short workspace-scoped label (a name and optional color) attached to CRM contacts. A contact has any number of tags; a tag exists even when nothing carries it until deleted. Tags are editable on the contact, in the table, and through bulk actions.
_Avoid_: Label, category, segment, group

**Custom field**:
A contact field the workspace defines itself: single-line text, number, date, or select. Its values live only on this workspace's contacts; archiving a field hides it from surfaces while keeping the stored values.
_Avoid_: User field, metadata, attribute

**Smart list**:
A saved view of the contacts table: its filters, sort, and visible columns travel together and appear as a tab next to "All". Editing filters or columns without saving marks the view "unsaved changes".
_Avoid_: Saved search, segment, dynamic list, filter set

**Task**:
A CRM to-do attached to one or more CRM contacts: a required title, an optional description, a due date and time, and an assignee — the workspace's owner in v1. It's open until marked done; overdue and due-today are derived from the due date, never stored.
_Avoid_: Reminder, todo item, activity

**Note**:
A CRM contact's timeline entry: a title, a body, and a color, optionally shared by several contacts. Notes replaced the single notes field on the contact — history lives here, not in the contact's fields.
_Avoid_: Comment, remark, log entry

**Audit log**:
The automatic record of who changed what across CRM records: every contact, company, opportunity, task, and note creation, edit (with a field-level summary), deletion, and merge, with its actor and time. Read-only — it never restores or undoes anything.
_Avoid_: History feed, changelog, activity log

**Merge**:
Combining two duplicate CRM contacts into one: the owner picks the surviving record and, field by field, which value survives; the loser's emails, phones, tags, notes, tasks, and opportunities fold into the survivor and its row is deleted. Duplicates are candidates with the same primary email, or the same name at the same company.
_Avoid_: Deduplicate, combine, join

**Import run**:
One execution of a CSV import: the object (contacts, opportunities, or companies), the mode (create, create and update, or update), the file, and per-row outcomes — found, created, updated, skipped, failed — with the first errors kept for review. Runs are history; a failed row never blocks the rest.
_Avoid_: Upload, sync, batch job

### Feature flags

**Feature flag**:
A per-workspace on/off switch for one feature area — inbox, knowledge base, pipeline, contacts, companies, appointments, or the AI agent — plus the handoff sub-feature. The owner flips flags on the Features page. A flagged-off feature is hidden in the dashboard, its pages redirect home, its API rejects, and its widget surface degrades per its own defined effect. Flagging a feature never deletes its data; switching it back on restores everything.
_Avoid_: Toggle, kill switch, A/B test, experiment

**Features page**:
The dashboard page where the owner turns each feature flag on or off for their workspace. One switch per flag; the handoff switch is a sub-toggle of the agent's.
_Avoid_: Settings page, switches panel

### Sites

**Sites area**:
The dashboard area that holds everything a workspace publishes: funnels, websites, stores, webinars, analytics, blogs, WordPress, Client Portal, forms, surveys, quizzes, chat widget and QR codes. One shared tab bar, one flag per sub-feature.
_Avoid_: Website builder, marketing area, funnels area

**Builder**:
The editor for one Sites object. Forms, surveys and quizzes use a slide-and-field builder; funnels and websites use a page-and-element builder. Edits are saved as a versioned document.
_Avoid_: Editor, designer, page maker

**Published page**:
The public address generated when an object is published. It is keyed by workspace and slug, needs no login, and is the only public address in this version. Connecting a custom domain is deferred.
_Avoid_: Live site, hosted page, domain

**Snapshot**:
An immutable copy of a published page's rendered HTML and document version. Publishing creates a new snapshot; earlier snapshots stay readable in version history and are never edited or restored.
_Avoid_: Version, draft, build artifact

**Submission**:
One validated answer set sent by a visitor to a published form, survey or quiz. It is stored with the workspace and object, sanitized to plain text, and never contains visitor-authored HTML.
_Avoid_: Response, entry, lead form result

**Scored result**:
The quiz score and matching score tier assigned to a submission from its answers. Result pages are dynamic but the tier labels and ranges come from the quiz document.
_Avoid_: Grade, outcome, score band

### Marketing area

**Marketing area**:
The dashboard area for campaigns, reusable content and publishing channels. It holds seven tabs: Social Planner, Emails, Snippets, Countdown Timers, Trigger Links, Brand Boards and Ad Manager. Each tab has its own feature flag.
_Avoid_: Campaigns area, growth area, promotion hub

**Snippet**:
A reusable piece of text the owner inserts into a conversation message. Snippets may be grouped in snippet folders.
_Avoid_: Canned response, template, macro

**Trigger link**:
A tracked link the owner can attach to a conversation message or a workflow action. Its click count is recorded.
_Avoid_: Short link, tracking pixel, UTM

**Countdown timer**:
A saved timer with a template and an end time, published as an embed snippet on a page.
_Avoid_: Deadline, clock, widget

**Brand board**:
One place for a workspace's colors, typography and logo. Its tokens are consumed by published Sites pages. Email templates do not use them yet. A brand kit can be imported from a website URL.
_Avoid_: Style guide, theme, design system

**Email campaign**:
A one-time marketing email or a sequence, with a subject, body, sender, audience and delivery status. Sending goes through a provider adapter; the campaign is stored locally first.
_Avoid_: Newsletter, broadcast, sequence (when used for the object itself)

**Email template**:
A reusable email body with a subject that can be turned into a campaign.
_Avoid_: Snippet, layout, design

**Social account**:
A connected account on a social platform that the workspace can publish to. Stored as metadata plus encrypted credentials; secrets are never exposed by an API.
_Avoid_: Social profile, page, channel

**Social post**:
A piece of content written once and published, scheduled or kept as a draft across connected social accounts.
_Avoid_: Status, update, tweet

**Ad account**:
A connected advertising account on Meta, Google or LinkedIn.
_Avoid_: Ad sponsor, billing account, campaign manager

**Ad campaign**:
An advertising campaign with an objective, budget, status and locally mirrored performance stats from its platform.
_Avoid_: Ad set, creative, promotion

**Connector credential**:
The encrypted token bundle a connector needs to call a provider. Only metadata is returned to the dashboard.
_Avoid_: API key, secret, connection string
